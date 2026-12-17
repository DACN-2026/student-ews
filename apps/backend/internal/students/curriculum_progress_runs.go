package students

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"sort"
	"strings"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// CurriculumProgressScope limits a run to some cohorts and classes; an empty list means every one.
type CurriculumProgressScope struct {
	CohortIDs       []int64 `json:"cohort_ids"`
	StudentClassIDs []int64 `json:"student_class_ids"`
}

type CurriculumProgressRun struct {
	ID              int64          `json:"id"`
	AcademicYearID  int64          `json:"academic_year_id"`
	AcademicTermID  int64          `json:"academic_term_id"`
	YearCode        string         `json:"year_code"`
	TermCode        string         `json:"term_code"`
	CohortIDs       []int64        `json:"cohort_ids"`
	StudentClassIDs []int64        `json:"student_class_ids"`
	CohortCodes     []string       `json:"cohort_codes"`
	ClassCodes      []string       `json:"class_codes"`
	StudentCount    int32          `json:"student_count"`
	StatusCounts    map[string]int `json:"status_counts"`
	// TotalsHidden is true when StudentCount and StatusCounts are withheld: they cover the whole faculty.
	TotalsHidden bool               `json:"totals_hidden"`
	CreatedBy    string             `json:"created_by"`
	CreatedAt    pgtype.Timestamptz `json:"created_at"`
}

// scoped withholds the faculty-wide totals from an account limited to its classes.
func (r CurriculumProgressRun) scoped(ctx context.Context) CurriculumProgressRun {
	if auth.ScopeAccountID(ctx).Valid {
		r.StudentCount, r.StatusCounts, r.TotalsHidden = 0, map[string]int{}, true
	}
	return r
}

func progressRun(r db.CurriculumProgressRun, yearCode, termCode string, cohortCodes, classCodes []string, createdBy string) CurriculumProgressRun {
	result := CurriculumProgressRun{ID: r.ID, AcademicYearID: r.AcademicYearID, AcademicTermID: r.AcademicTermID, YearCode: yearCode, TermCode: termCode, CohortIDs: r.CohortIds, StudentClassIDs: r.StudentClassIds, CohortCodes: cohortCodes, ClassCodes: classCodes, StudentCount: r.StudentCount, StatusCounts: map[string]int{}, CreatedBy: createdBy, CreatedAt: r.CreatedAt}
	_ = json.Unmarshal(r.StatusCounts, &result.StatusCounts)
	return result
}

// checkProgressScope sorts and deduplicates the scope and returns the cohort and class codes. Every
// class must belong to one of the chosen cohorts, if any.
func checkProgressScope(ctx context.Context, q *db.Queries, scope CurriculumProgressScope) (CurriculumProgressScope, []string, []string, error) {
	clean := func(ids []int64) ([]int64, bool) {
		result := []int64{}
		for _, id := range ids {
			if id < 1 {
				return nil, false
			}
			result = append(result, id)
		}
		slices.Sort(result)
		return slices.Compact(result), len(result) <= 500
	}
	cohortIDs, okCohorts := clean(scope.CohortIDs)
	classIDs, okClasses := clean(scope.StudentClassIDs)
	if !okCohorts || !okClasses {
		return scope, nil, nil, invalid("Khóa hoặc lớp không hợp lệ.")
	}
	scope = CurriculumProgressScope{cohortIDs, classIDs}
	cohorts, err := q.AcademicWarningScopeCohorts(ctx, cohortIDs)
	if err != nil {
		return scope, nil, nil, err
	}
	if len(cohorts) != len(cohortIDs) {
		return scope, nil, nil, invalid("Không tìm thấy khóa đã chọn.")
	}
	classes, err := q.AcademicWarningScopeClasses(ctx, classIDs)
	if err != nil {
		return scope, nil, nil, err
	}
	if len(classes) != len(classIDs) {
		return scope, nil, nil, invalid("Không tìm thấy lớp đã chọn.")
	}
	cohortCodes, classCodes := []string{}, []string{}
	for _, c := range cohorts {
		cohortCodes = append(cohortCodes, c.Code)
	}
	for _, c := range classes {
		if len(cohortIDs) > 0 && !slices.Contains(cohortIDs, c.CohortID) {
			return scope, nil, nil, invalid("Lớp " + c.Code + " không thuộc khóa đã chọn.")
		}
		classCodes = append(classCodes, c.Code)
	}
	return scope, cohortCodes, classCodes, nil
}

func optionalInt2(value *int) pgtype.Int2 {
	if value == nil {
		return pgtype.Int2{}
	}
	return pgtype.Int2{Int16: int16(*value), Valid: true}
}

func optionalFloat8(value *float64) pgtype.Float8 {
	if value == nil {
		return pgtype.Float8{}
	}
	return pgtype.Float8{Float64: *value, Valid: true}
}

// CreateCurriculumProgressRun compares every student of the scope with the framework at a finalized
// term and replaces each student's stored result of the term (SPEC 11 §5). Any failure rolls the
// whole run back.
func (s *Service) CreateCurriculumProgressRun(ctx context.Context, termID int64, scope CurriculumProgressScope, request string, actor int16) (CurriculumProgressRun, error) {
	if termID < 1 {
		return CurriculumProgressRun{}, invalid("Chọn học kỳ cần kiểm tra.")
	}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead})
	if err != nil {
		return CurriculumProgressRun{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	term, err := q.AcademicWarningTerm(ctx, termID)
	if errors.Is(err, pgx.ErrNoRows) {
		return CurriculumProgressRun{}, invalid("Không tìm thấy học kỳ.")
	} else if err != nil {
		return CurriculumProgressRun{}, err
	}
	if !term.ScoresFinalized {
		return CurriculumProgressRun{}, invalid("Học kỳ " + term.TermCode + " năm học " + term.YearCode + " chưa chốt điểm; chỉ chạy kiểm tra trên học kỳ đã chốt điểm.")
	}
	scope, cohortCodes, classCodes, err := checkProgressScope(ctx, q, scope)
	if err != nil {
		return CurriculumProgressRun{}, err
	}
	students, err := q.StudentsForCurriculumProgress(ctx, db.StudentsForCurriculumProgressParams{CohortIds: scope.CohortIDs, StudentClassIds: scope.StudentClassIDs})
	if err != nil {
		return CurriculumProgressRun{}, err
	}
	registrations, err := q.CourseRegistrationsForCurriculumProgress(ctx, db.CourseRegistrationsForCurriculumProgressParams{CohortIds: scope.CohortIDs, StudentClassIds: scope.StudentClassIDs})
	if err != nil {
		return CurriculumProgressRun{}, err
	}
	finalized, err := finalizedTerms(ctx, q)
	if err != nil {
		return CurriculumProgressRun{}, err
	}
	recognitions, err := q.CourseRecognitionsForCurriculumProgress(ctx, db.CourseRecognitionsForCurriculumProgressParams{ScopeAccountID: auth.ScopeAccountID(ctx), CohortIds: scope.CohortIDs, StudentClassIds: scope.StudentClassIDs})
	if err != nil {
		return CurriculumProgressRun{}, err
	}
	byStudent := recognitionAttemptsByStudent(recognitions)
	for _, row := range registrations {
		r := row.StudentCourseRegistration
		awaitOpenResult(&r, finalized)
		byStudent[r.StudentID] = append(byStudent[r.StudentID], courseRegistrationView(r, row.YearStudy, row.TermCode, row.ClassCode))
	}
	cache := &programCache{ctx, q, map[string]curriculum.ProgressProgram{}}
	items := make([]CurriculumProgressDetail, len(students))
	counts := map[string]int{}
	studentIDs := make([]int64, len(students))
	for i, student := range students {
		if items[i], err = curriculumProgressFor(cache, student, byStudent[student.ID], term.YearCode, term.TermCode); err != nil {
			return CurriculumProgressRun{}, err
		}
		items[i].AcademicTermID, items[i].YearStudy, items[i].TermCode = termID, term.YearCode, term.TermCode
		studentIDs[i] = student.ID
		counts[items[i].Status]++
	}
	statusCounts, err := json.Marshal(counts)
	if err != nil {
		return CurriculumProgressRun{}, err
	}
	row, err := q.CreateCurriculumProgressRun(ctx, db.CreateCurriculumProgressRunParams{AcademicYearID: term.AcademicYearID, AcademicTermID: termID, CohortIds: scope.CohortIDs, StudentClassIds: scope.StudentClassIDs, StudentCount: int32(len(students)), StatusCounts: statusCounts, CreatedBy: actor})
	if err != nil {
		return CurriculumProgressRun{}, err
	}
	for i, student := range students {
		item := items[i]
		detail, err := json.Marshal(item)
		if err != nil {
			return CurriculumProgressRun{}, err
		}
		if err = q.UpsertCurriculumProgressAssessment(ctx, db.UpsertCurriculumProgressAssessmentParams{
			StudentID: student.ID, AcademicYearID: term.AcademicYearID, AcademicTermID: termID, RunID: row.ID, StudentClassID: student.StudentClassID, CohortID: student.CohortID,
			IsActive: item.Active, StudyProgramCode: item.StudyProgramCode, ProgramStatus: item.ProgramStatus, Scope: pgtype.Text{String: item.Scope, Valid: item.Scope != ""}, Track: item.Track,
			FrameworkCode: item.FrameworkCode, Status: item.Status, EvaluationSemester: optionalInt2(item.EvaluationSemester), CountedCredits: item.CountedCredits,
			GraduationCredits: optionalFloat8(item.GraduationCredits), CommonCountedCredits: item.CommonCountedCredits, CommonRequiredCredits: item.CommonRequiredCredits,
			TrackCountedCredits: item.TrackCountedCredits, TrackRequiredCredits: item.TrackRequiredCredits, PassedCredits: item.PassedCredits, InProgressCredits: item.InProgressCredits,
			RemainingRequired: int32(item.RemainingRequired), RemainingGroups: int32(item.RemainingGroups), DataIssues: int32(item.DataIssues), Detail: detail,
		}); err != nil {
			return CurriculumProgressRun{}, err
		}
	}
	if err = q.DeleteStaleCurriculumProgressAssessments(ctx, db.DeleteStaleCurriculumProgressAssessmentsParams{AcademicTermID: termID, StudentIds: studentIDs, CohortIds: scope.CohortIDs, StudentClassIds: scope.StudentClassIDs}); err != nil {
		return CurriculumProgressRun{}, err
	}
	result := progressRun(row, term.YearCode, term.TermCode, cohortCodes, classCodes, "")
	after, err := json.Marshal(result)
	if err != nil {
		return CurriculumProgressRun{}, err
	}
	if err = q.RecordCurriculumProgressAudit(ctx, db.RecordCurriculumProgressAuditParams{EntityID: row.ID, AfterData: after, AdminID: actor, RequestID: pgtype.Text{String: request, Valid: request != ""}}); err != nil {
		return CurriculumProgressRun{}, err
	}
	return result, tx.Commit(ctx)
}

// ListCurriculumProgressRuns lists the runs of a term, latest first.
func (s *Service) ListCurriculumProgressRuns(ctx context.Context, termID int64) ([]CurriculumProgressRun, error) {
	if termID < 1 {
		return nil, invalid("Chọn học kỳ.")
	}
	rows, err := s.q.ListCurriculumProgressRuns(ctx, termID)
	if err != nil {
		return nil, err
	}
	result := []CurriculumProgressRun{}
	for _, r := range rows {
		result = append(result, progressRun(r.CurriculumProgressRun, r.YearCode, r.TermCode, r.CohortCodes, r.ClassCodes, r.CreatedByName).scoped(ctx))
	}
	return result, nil
}

type CurriculumProgressParams struct {
	AcademicTermID int64
	StudentClassID int64
	CohortID       int64
}

type CurriculumProgressReport struct {
	AcademicTermID     int64                       `json:"academic_term_id"`
	YearStudy          string                      `json:"year_study"`
	TermCode           string                      `json:"term_code"`
	ScoresFinalized    bool                        `json:"scores_finalized"`
	StudentClassID     int64                       `json:"student_class_id"`
	ClassCode          string                      `json:"class_code"`
	CohortID           int64                       `json:"cohort_id"`
	CohortCode         string                      `json:"cohort_code"`
	LatestRun          *CurriculumProgressRun      `json:"latest_run"`
	LatestAssessedTerm *TermRef                    `json:"latest_assessed_term"`
	Counts             map[string]int              `json:"counts"`
	Items              []CurriculumProgressSummary `json:"items"`
}

func storedSummary(row db.ListCurriculumProgressAssessmentsRow) CurriculumProgressSummary {
	item := CurriculumProgressSummary{StudentID: row.StudentCode, Name: strings.TrimSpace(strings.TrimPrefix(row.StudentName, "["+row.StudentCode+"]")), ClassCode: row.ClassCode, CohortCode: row.CohortCode, Active: row.IsActive,
		StudyProgramCode: row.StudyProgramCode, ProgramStatus: row.ProgramStatus, Scope: row.Scope, Track: row.Track, CountedCredits: row.CountedCredits,
		CommonCountedCredits: row.CommonCountedCredits, CommonRequiredCredits: row.CommonRequiredCredits, TrackCountedCredits: row.TrackCountedCredits, TrackRequiredCredits: row.TrackRequiredCredits,
		PassedCredits: row.PassedCredits, InProgressCredits: row.InProgressCredits, RemainingRequired: int(row.RemainingRequired), RemainingGroups: int(row.RemainingGroups), DataIssues: int(row.DataIssues), Status: row.Status}
	if row.EvaluationSemester.Valid {
		n := int(row.EvaluationSemester.Int16)
		item.EvaluationSemester = &n
	}
	if row.GraduationCredits.Valid {
		item.GraduationCredits = &row.GraduationCredits.Float64
	}
	return item
}

// CurriculumProgress lists the stored results of a term, optionally for one cohort or class.
func (s *Service) CurriculumProgress(ctx context.Context, params CurriculumProgressParams) (CurriculumProgressReport, error) {
	result := CurriculumProgressReport{AcademicTermID: params.AcademicTermID, StudentClassID: params.StudentClassID, CohortID: params.CohortID, Counts: map[string]int{}, Items: []CurriculumProgressSummary{}}
	if params.AcademicTermID < 1 {
		return result, invalid("Chọn học kỳ.")
	}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	term, err := q.AcademicWarningTerm(ctx, params.AcademicTermID)
	if errors.Is(err, pgx.ErrNoRows) {
		return result, invalid("Không tìm thấy học kỳ.")
	}
	if err != nil {
		return result, err
	}
	result.YearStudy, result.TermCode, result.ScoresFinalized = term.YearCode, term.TermCode, term.ScoresFinalized
	var classID, cohortID pgtype.Int8
	if params.StudentClassID > 0 {
		classID = pgtype.Int8{Int64: params.StudentClassID, Valid: true}
		if result.ClassCode, err = q.StudentClassCode(ctx, params.StudentClassID); errors.Is(err, pgx.ErrNoRows) {
			return result, invalid("Không tìm thấy lớp.")
		} else if err != nil {
			return result, err
		}
	}
	if params.CohortID > 0 {
		cohortID = pgtype.Int8{Int64: params.CohortID, Valid: true}
		if result.CohortCode, err = q.CohortCode(ctx, params.CohortID); errors.Is(err, pgx.ErrNoRows) {
			return result, invalid("Không tìm thấy khóa.")
		} else if err != nil {
			return result, err
		}
	}
	runs, err := q.ListCurriculumProgressRuns(ctx, params.AcademicTermID)
	if err != nil {
		return result, err
	}
	if len(runs) > 0 && term.ScoresFinalized {
		r := runs[0]
		latest := progressRun(r.CurriculumProgressRun, r.YearCode, r.TermCode, r.CohortCodes, r.ClassCodes, r.CreatedByName).scoped(ctx)
		result.LatestRun = &latest
	} else {
		ref, err := q.LatestCurriculumProgressTerm(ctx, db.LatestCurriculumProgressTermParams{CohortID: cohortID, StudentClassID: classID, ScopeAccountID: auth.ScopeAccountID(ctx)})
		if err == nil {
			result.LatestAssessedTerm = &TermRef{AcademicYearID: ref.AcademicYearID, AcademicTermID: ref.AcademicTermID, YearStudy: ref.YearCode, TermCode: ref.TermCode}
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return result, err
		}
	}
	rows, err := q.ListCurriculumProgressAssessments(ctx, db.ListCurriculumProgressAssessmentsParams{AcademicTermID: params.AcademicTermID, CohortID: cohortID, StudentClassID: classID, ScopeAccountID: auth.ScopeAccountID(ctx)})
	if err != nil {
		return result, err
	}
	for _, row := range rows {
		item := storedSummary(row)
		result.Counts[item.Status]++
		result.Items = append(result.Items, item)
	}
	sort.SliceStable(result.Items, func(a, b int) bool {
		return curriculumOrder[result.Items[a].Status] < curriculumOrder[result.Items[b].Status]
	})
	return result, tx.Commit(ctx)
}

// CurriculumProgressTerm is one stored result of a student, for the term history.
type CurriculumProgressTerm struct {
	AcademicTermID     int64              `json:"academic_term_id"`
	YearStudy          string             `json:"year_study"`
	TermCode           string             `json:"term_code"`
	ClassCode          string             `json:"class_code"`
	StudyProgramCode   string             `json:"study_program_code"`
	Scope              string             `json:"scope"`
	EvaluationSemester *int               `json:"evaluation_semester"`
	CountedCredits     float64            `json:"counted_credits"`
	GraduationCredits  *float64           `json:"graduation_credits"`
	CommonCounted      float64            `json:"common_counted_credits"`
	CommonRequired     float64            `json:"common_required_credits"`
	TrackCounted       float64            `json:"track_counted_credits"`
	TrackRequired      float64            `json:"track_required_credits"`
	Status             string             `json:"status"`
	UpdatedAt          pgtype.Timestamptz `json:"updated_at"`
}

// StudentCurriculumProgressResult is the stored result of a student at one term, if any, with every
// term the student has a result for.
type StudentCurriculumProgressResult struct {
	Assessed  bool                      `json:"assessed"`
	Progress  *CurriculumProgressDetail `json:"progress"`
	UpdatedAt pgtype.Timestamptz        `json:"updated_at"`
	Terms     []CurriculumProgressTerm  `json:"terms"`
}

func storedTerm(row db.StudentCurriculumProgressAssessmentsRow) CurriculumProgressTerm {
	a := row.CurriculumProgressAssessment
	term := CurriculumProgressTerm{AcademicTermID: a.AcademicTermID, YearStudy: row.YearCode, TermCode: row.TermCode, ClassCode: row.ClassCode, StudyProgramCode: a.StudyProgramCode, Scope: a.Scope.String, CountedCredits: a.CountedCredits, CommonCounted: a.CommonCountedCredits, CommonRequired: a.CommonRequiredCredits, TrackCounted: a.TrackCountedCredits, TrackRequired: a.TrackRequiredCredits, Status: a.Status, UpdatedAt: a.UpdatedAt}
	if a.EvaluationSemester.Valid {
		n := int(a.EvaluationSemester.Int16)
		term.EvaluationSemester = &n
	}
	if a.GraduationCredits.Valid {
		term.GraduationCredits = &a.GraduationCredits.Float64
	}
	return term
}

// StudentCurriculumProgress reads a student's stored result at a term; termID 0 selects the latest
// term with a result. A term without a result answers Assessed false.
func (s *Service) StudentCurriculumProgress(ctx context.Context, studentCode string, termID int64) (StudentCurriculumProgressResult, error) {
	result := StudentCurriculumProgressResult{Terms: []CurriculumProgressTerm{}}
	student, err := s.q.GetStudent(ctx, strings.TrimSpace(studentCode))
	if err != nil {
		return result, err
	}
	rows, err := s.q.StudentCurriculumProgressAssessments(ctx, student.ID)
	if err != nil {
		return result, err
	}
	var selected *db.StudentCurriculumProgressAssessmentsRow
	for i, row := range rows {
		result.Terms = append(result.Terms, storedTerm(row))
		if termID == 0 || row.CurriculumProgressAssessment.AcademicTermID == termID {
			selected = &rows[i]
		}
	}
	if selected == nil {
		return result, nil
	}
	detail := CurriculumProgressDetail{}
	if err = json.Unmarshal(selected.CurriculumProgressAssessment.Detail, &detail); err != nil {
		return result, err
	}
	detail.ClassCode = selected.ClassCode
	result.Assessed, result.Progress, result.UpdatedAt = true, &detail, selected.CurriculumProgressAssessment.UpdatedAt
	return result, nil
}

// latestCurriculumProgress reads a student's stored result of the latest term not after the given
// one; nil when there is none.
func (s *Service) latestCurriculumProgress(ctx context.Context, studentCode, year, term string) (*CurriculumProgressDetail, error) {
	student, err := s.q.GetStudent(ctx, studentCode)
	if err != nil {
		return nil, err
	}
	rows, err := s.q.StudentCurriculumProgressAssessments(ctx, student.ID)
	if err != nil {
		return nil, err
	}
	for n := len(rows) - 1; n >= 0; n-- {
		if evaluationTermIncludes(rows[n].YearCode, rows[n].TermCode, year, term) {
			detail := CurriculumProgressDetail{}
			if err = json.Unmarshal(rows[n].CurriculumProgressAssessment.Detail, &detail); err != nil {
				return nil, err
			}
			return &detail, nil
		}
	}
	return nil, nil
}

// CohortSemesterStatistics compares a cohort's active students at semester N of their program, each
// read at the earliest term reaching N (SPEC 11 §6).
type CohortSemesterStatistics struct {
	CohortCode            string         `json:"cohort_code"`
	Semester              int            `json:"semester"`
	Students              int            `json:"students"`
	AverageCountedCredits float64        `json:"average_counted_credits"`
	AverageFrameworkRatio float64        `json:"average_framework_ratio"`
	AverageCommonRatio    float64        `json:"average_common_ratio"`
	CommonRequiredCredits float64        `json:"common_required_credits"`
	CommonCompleted       int            `json:"common_completed"`
	TrackStudents         int            `json:"track_students"`
	BlocksCompleted       map[string]int `json:"blocks_completed"`
	FrameworkCompleted    int            `json:"framework_completed"`
	GraduationCredits     float64        `json:"graduation_credits"`
}

type CohortComparison struct {
	Rows []CohortSemesterStatistics `json:"rows"`
}

// CurriculumCohortComparison aggregates the stored results by cohort and semester N.
func (s *Service) CurriculumCohortComparison(ctx context.Context) (CohortComparison, error) {
	result := CohortComparison{Rows: []CohortSemesterStatistics{}}
	rows, err := s.q.CurriculumProgressBySemester(ctx, auth.ScopeAccountID(ctx))
	if err != nil {
		return result, err
	}
	type key struct {
		cohort   string
		semester int
	}
	type sums struct {
		CohortSemesterStatistics
		framework, common, counted float64
	}
	groups := map[key]*sums{}
	for _, row := range rows {
		k := key{row.CohortCode, int(row.Semester)}
		g := groups[k]
		if g == nil {
			g = &sums{CohortSemesterStatistics: CohortSemesterStatistics{CohortCode: row.CohortCode, Semester: int(row.Semester), BlocksCompleted: map[string]int{}}}
			groups[k] = g
		}
		g.Students++
		g.counted += row.CountedCredits
		if row.GraduationCredits.Valid && row.GraduationCredits.Float64 > 0 {
			g.framework += row.CountedCredits / row.GraduationCredits.Float64
			g.GraduationCredits = row.GraduationCredits.Float64
		}
		if row.CommonRequiredCredits > 0 {
			g.common += row.CommonCountedCredits / row.CommonRequiredCredits
			g.CommonRequiredCredits = row.CommonRequiredCredits
			if row.CommonCountedCredits+creditTolerance >= row.CommonRequiredCredits {
				g.CommonCompleted++
			}
		}
		if row.Scope == curriculum.ScopeTrack {
			g.TrackStudents++
		}
		if row.Status == CurriculumCompleted && row.Scope == curriculum.ScopeTrack {
			g.FrameworkCompleted++
		}
		for _, block := range row.CompletedBlocks {
			g.BlocksCompleted[block]++
		}
	}
	for _, g := range groups {
		n := float64(g.Students)
		g.AverageCountedCredits, g.AverageFrameworkRatio, g.AverageCommonRatio = g.counted/n, g.framework/n, g.common/n
		result.Rows = append(result.Rows, g.CohortSemesterStatistics)
	}
	sort.Slice(result.Rows, func(a, b int) bool {
		x, y := result.Rows[a], result.Rows[b]
		if x.CohortCode != y.CohortCode {
			return x.CohortCode < y.CohortCode
		}
		return x.Semester < y.Semester
	})
	return result, nil
}

// CohortSemesterStudent is one student behind a number of the cohort comparison.
type CohortSemesterStudent struct {
	StudentID             string   `json:"student_id"`
	Name                  string   `json:"name"`
	ClassCode             string   `json:"class_code"`
	CohortCode            string   `json:"cohort_code"`
	YearStudy             string   `json:"year_study"`
	TermCode              string   `json:"term_code"`
	CountedCredits        float64  `json:"counted_credits"`
	GraduationCredits     *float64 `json:"graduation_credits"`
	CommonCountedCredits  float64  `json:"common_counted_credits"`
	CommonRequiredCredits float64  `json:"common_required_credits"`
	Status                string   `json:"status"`
}

type CohortSemesterStudents struct {
	Semester int                     `json:"semester"`
	Items    []CohortSemesterStudent `json:"items"`
}

// CurriculumCohortStudents lists who the comparison counts at semester N, of one cohort or of all.
func (s *Service) CurriculumCohortStudents(ctx context.Context, semester int, cohort *string) (CohortSemesterStudents, error) {
	result := CohortSemesterStudents{Semester: semester, Items: []CohortSemesterStudent{}}
	if semester < 1 {
		return result, invalid("Chọn kỳ thứ cần xem.")
	}
	rows, err := s.q.CurriculumProgressBySemester(ctx, auth.ScopeAccountID(ctx))
	if err != nil {
		return result, err
	}
	for _, row := range rows {
		if int(row.Semester) != semester || cohort != nil && row.CohortCode != *cohort {
			continue
		}
		item := CohortSemesterStudent{StudentID: row.StudentCode, Name: row.StudentName, ClassCode: row.ClassCode, CohortCode: row.CohortCode, YearStudy: row.YearCode, TermCode: row.TermCode,
			CountedCredits: row.CountedCredits, CommonCountedCredits: row.CommonCountedCredits, CommonRequiredCredits: row.CommonRequiredCredits, Status: row.Status}
		if row.GraduationCredits.Valid {
			item.GraduationCredits = &row.GraduationCredits.Float64
		}
		result.Items = append(result.Items, item)
	}
	sort.SliceStable(result.Items, func(a, b int) bool {
		x, y := result.Items[a], result.Items[b]
		if x.CohortCode != y.CohortCode {
			return x.CohortCode < y.CohortCode
		}
		if x.ClassCode != y.ClassCode {
			return x.ClassCode < y.ClassCode
		}
		return x.StudentID < y.StudentID
	})
	return result, nil
}
