package academicwarning

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/activityapi"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Service struct {
	pool       *pgxpool.Pool
	q          *db.Queries
	activities activityapi.Source
}

func NewService(pool *pgxpool.Pool) *Service { return &Service{pool: pool, q: db.New(pool)} }

// WithActivities sets where a run reads activity participation from; without it, runs fail.
func (s *Service) WithActivities(source activityapi.Source) *Service {
	s.activities = source
	return s
}

type CriteriaSet struct {
	ID                    int64              `json:"id"`
	Code                  string             `json:"code"`
	Name                  string             `json:"name"`
	Description           string             `json:"description"`
	ConductScoreThreshold int16              `json:"conduct_score_threshold"`
	IsDefault             bool               `json:"is_default"`
	Criteria              []Criterion        `json:"criteria"`
	CreatedAt             pgtype.Timestamptz `json:"created_at"`
	UpdatedAt             pgtype.Timestamptz `json:"updated_at"`
}

type CriteriaSetInput struct {
	Code                  string      `json:"code"`
	Name                  string      `json:"name"`
	Description           string      `json:"description"`
	ConductScoreThreshold *int16      `json:"conduct_score_threshold"`
	Criteria              []Criterion `json:"criteria"`
}

func criteriaSet(row db.AcademicWarningCriteriaSet, criteria []db.AcademicWarningCriterium) CriteriaSet {
	set := CriteriaSet{ID: row.ID, Code: row.Code, Name: row.Name, Description: row.Description, ConductScoreThreshold: row.ConductScoreThreshold, IsDefault: row.IsDefault, Criteria: []Criterion{}, CreatedAt: row.CreatedAt, UpdatedAt: row.UpdatedAt}
	for _, c := range criteria {
		if c.CriteriaSetID == row.ID {
			set.Criteria = append(set.Criteria, Criterion{Type: c.CriterionType, Params: c.Params, IsEnabled: c.IsEnabled, SortOrder: c.SortOrder})
		}
	}
	return set
}

func (set CriteriaSet) config() Config {
	threshold := set.ConductScoreThreshold
	return Config{Criteria: set.Criteria, ConductScoreThreshold: &threshold}
}

func validateInput(in CriteriaSetInput) (CriteriaSetInput, error) {
	in.Code = strings.TrimSpace(in.Code)
	in.Name = strings.TrimSpace(in.Name)
	in.Description = strings.TrimSpace(in.Description)
	switch {
	case in.Code == "" || utf8.RuneCountInString(in.Code) > 50:
		return in, invalid("Mã bộ tiêu chí cần từ 1 đến 50 ký tự.")
	case in.Name == "" || utf8.RuneCountInString(in.Name) > 200:
		return in, invalid("Tên bộ tiêu chí cần từ 1 đến 200 ký tự.")
	case utf8.RuneCountInString(in.Description) > 2000:
		return in, invalid("Mô tả không quá 2.000 ký tự.")
	case in.ConductScoreThreshold != nil && (*in.ConductScoreThreshold < 0 || *in.ConductScoreThreshold > 100):
		return in, invalid("Ngưỡng điểm rèn luyện phải từ 0 đến 100.")
	}
	criteria, err := normalizeCriteria(in.Criteria)
	in.Criteria = criteria
	return in, err
}

func (s *Service) ListCriteriaSets(ctx context.Context) ([]CriteriaSet, error) {
	rows, err := s.q.ListAcademicWarningCriteriaSets(ctx)
	if err != nil {
		return nil, err
	}
	criteria, err := s.q.ListAcademicWarningCriteria(ctx)
	if err != nil {
		return nil, err
	}
	result := []CriteriaSet{}
	for _, row := range rows {
		result = append(result, criteriaSet(row, criteria))
	}
	return result, nil
}

func (s *Service) GetCriteriaSet(ctx context.Context, id int64) (CriteriaSet, error) {
	return loadCriteriaSet(ctx, s.q, id, false)
}

func loadCriteriaSet(ctx context.Context, q *db.Queries, id int64, lock bool) (CriteriaSet, error) {
	var row db.AcademicWarningCriteriaSet
	var err error
	if lock {
		row, err = q.LockAcademicWarningCriteriaSet(ctx, id)
	} else {
		row, err = q.GetAcademicWarningCriteriaSet(ctx, id)
	}
	if err != nil {
		return CriteriaSet{}, err
	}
	criteria, err := q.AcademicWarningCriteriaBySet(ctx, id)
	if err != nil {
		return CriteriaSet{}, err
	}
	return criteriaSet(row, criteria), nil
}

// SaveCriteriaSet creates a set when id is 0, otherwise replaces the set's content. Without a conduct
// threshold a new set takes the default and an existing one keeps its own.
func (s *Service) SaveCriteriaSet(ctx context.Context, id int64, in CriteriaSetInput, request string, actor int16) (CriteriaSet, error) {
	in, err := validateInput(in)
	if err != nil {
		return CriteriaSet{}, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return CriteriaSet{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	var before *CriteriaSet
	var row db.AcademicWarningCriteriaSet
	action := "create"
	threshold := DefaultConductScoreThreshold
	if in.ConductScoreThreshold != nil {
		threshold = *in.ConductScoreThreshold
	}
	if id == 0 {
		row, err = q.CreateAcademicWarningCriteriaSet(ctx, db.CreateAcademicWarningCriteriaSetParams{Code: in.Code, Name: in.Name, Description: in.Description, ConductScoreThreshold: threshold})
	} else {
		action = "update"
		current, lockErr := loadCriteriaSet(ctx, q, id, true)
		if lockErr != nil {
			return CriteriaSet{}, lockErr
		}
		before = &current
		if in.ConductScoreThreshold == nil {
			threshold = current.ConductScoreThreshold
		}
		row, err = q.UpdateAcademicWarningCriteriaSet(ctx, db.UpdateAcademicWarningCriteriaSetParams{ID: id, Code: in.Code, Name: in.Name, Description: in.Description, ConductScoreThreshold: threshold})
	}
	if err != nil {
		return CriteriaSet{}, duplicateCode(err)
	}
	if err = q.DeleteAcademicWarningCriteriaBySet(ctx, row.ID); err != nil {
		return CriteriaSet{}, err
	}
	for _, c := range in.Criteria {
		if err = q.InsertAcademicWarningCriterion(ctx, db.InsertAcademicWarningCriterionParams{CriteriaSetID: row.ID, CriterionType: c.Type, Params: c.Params, IsEnabled: c.IsEnabled, SortOrder: c.SortOrder}); err != nil {
			return CriteriaSet{}, err
		}
	}
	result, err := loadCriteriaSet(ctx, q, row.ID, false)
	if err != nil {
		return CriteriaSet{}, err
	}
	if err = recordAudit(ctx, q, "academic_warning_criteria_set", result.ID, action, before, result, request, actor); err != nil {
		return CriteriaSet{}, err
	}
	return result, tx.Commit(ctx)
}

func duplicateCode(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return conflict("Mã bộ tiêu chí đã tồn tại.")
	}
	return err
}

func (s *Service) DeleteCriteriaSet(ctx context.Context, id int64, request string, actor int16) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	before, err := loadCriteriaSet(ctx, q, id, true)
	if err != nil {
		return err
	}
	if before.IsDefault {
		return conflict("Không xóa được bộ tiêu chí mặc định.")
	}
	used, err := q.AcademicWarningCriteriaSetUsed(ctx, id)
	if err != nil {
		return err
	}
	if used {
		return conflict("Bộ tiêu chí đã dùng cho đợt đánh giá nên không xóa được.")
	}
	if err = q.DeleteAcademicWarningCriteriaSet(ctx, id); err != nil {
		return err
	}
	if err = recordAudit(ctx, q, "academic_warning_criteria_set", id, "delete", &before, map[string]any{"id": id, "deleted": true}, request, actor); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s *Service) MakeDefault(ctx context.Context, id int64, request string, actor int16) (CriteriaSet, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return CriteriaSet{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	before, err := loadCriteriaSet(ctx, q, id, true)
	if err != nil {
		return CriteriaSet{}, err
	}
	if before.IsDefault {
		return before, nil
	}
	if err = q.ClearDefaultAcademicWarningCriteriaSet(ctx, id); err != nil {
		return CriteriaSet{}, err
	}
	row, err := q.SetDefaultAcademicWarningCriteriaSet(ctx, id)
	if err != nil {
		return CriteriaSet{}, err
	}
	result := before
	result.IsDefault, result.UpdatedAt = row.IsDefault, row.UpdatedAt
	if err = recordAudit(ctx, q, "academic_warning_criteria_set", id, "make_default", &before, result, request, actor); err != nil {
		return CriteriaSet{}, err
	}
	return result, tx.Commit(ctx)
}

type Run struct {
	ID              int64    `json:"id"`
	AcademicYearID  int64    `json:"academic_year_id"`
	AcademicTermID  int64    `json:"academic_term_id"`
	YearCode        string   `json:"year_code"`
	TermCode        string   `json:"term_code"`
	CriteriaSetID   int64    `json:"criteria_set_id"`
	CriteriaSetCode string   `json:"criteria_set_code"`
	CriteriaSetName string   `json:"criteria_set_name"`
	Criteria        Config   `json:"criteria_snapshot"`
	CohortIDs       []int64  `json:"cohort_ids"`
	StudentClassIDs []int64  `json:"student_class_ids"`
	CohortCodes     []string `json:"cohort_codes"`
	ClassCodes      []string `json:"class_codes"`
	StudentCount    int32    `json:"student_count"`
	// ScoresFinalized is false for an early run on a term whose scores are not finalized.
	ScoresFinalized bool `json:"scores_finalized"`
	// LevelCounts counts the evaluated students per level, indexed by level.
	LevelCounts []int32 `json:"level_counts"`
	// TotalsHidden is true when StudentCount and LevelCounts are withheld: they cover the whole faculty.
	TotalsHidden bool `json:"totals_hidden"`
	// CopySource is the term the score criteria were copied from, nil when none were (SPEC 09 §5.1).
	CopySource *RunCopySource     `json:"copy_source"`
	CreatedAt  pgtype.Timestamptz `json:"created_at"`
}

func run(r db.AcademicWarningRun, yearCode, termCode, setCode, setName string, cohortCodes, classCodes []string, copySource *RunCopySource) Run {
	result := Run{ID: r.ID, AcademicYearID: r.AcademicYearID, AcademicTermID: r.AcademicTermID, YearCode: yearCode, TermCode: termCode, CriteriaSetID: r.CriteriaSetID, CriteriaSetCode: setCode, CriteriaSetName: setName, CohortIDs: r.CohortIds, StudentClassIDs: r.StudentClassIds, CohortCodes: cohortCodes, ClassCodes: classCodes, StudentCount: r.StudentCount, ScoresFinalized: r.ScoresFinalized, LevelCounts: r.LevelCounts, CopySource: copySource, CreatedAt: r.CreatedAt}
	_ = json.Unmarshal(r.CriteriaSnapshot, &result.Criteria)
	return result
}

func optionalFloat(n pgtype.Numeric) *float64 {
	v, err := n.Float64Value()
	if err != nil || !v.Valid {
		return nil
	}
	return &v.Float64
}

// RunScope limits a run to some cohorts and classes of the term; an empty list means every one.
type RunScope struct {
	CohortIDs       []int64 `json:"cohort_ids"`
	StudentClassIDs []int64 `json:"student_class_ids"`
}

// checkScope sorts and deduplicates the scope and returns the cohort and class codes. Every class
// must belong to one of the chosen cohorts, if any.
func checkScope(ctx context.Context, q *db.Queries, scope RunScope) (RunScope, []string, []string, error) {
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
	scope = RunScope{cohortIDs, classIDs}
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

func termFacts(ctx context.Context, q *db.Queries, termID int64, scope RunScope) ([]db.AcademicWarningFactsRow, error) {
	return q.AcademicWarningFacts(ctx, db.AcademicWarningFactsParams{AcademicTermID: termID, CohortIds: scope.CohortIDs, StudentClassIds: scope.StudentClassIDs})
}

// RunPreview tells how complete the data of a term is before running an evaluation.
type RunPreview struct {
	// ScoresFinalized is false when only outstanding credits and registration will be evaluated.
	ScoresFinalized    bool `json:"scores_finalized"`
	StudentCount       int  `json:"student_count"`
	RegisteredStudents int  `json:"registered_students"`
	PendingStudents    int  `json:"pending_students"`
	TermResultStudents int  `json:"term_result_students"`
	// CopySources lists, for a term not finalized, the terms its score criteria may be copied from,
	// newest first (SPEC 09 §5.1).
	CopySources []CopySourceTerm `json:"copy_sources"`
	// CopySourceStudents counts the students in scope with a result in the requested source term.
	CopySourceStudents int `json:"copy_source_students"`
}

// PreviewRun counts the term's data in scope; a source term ID above 0 also counts the students
// with a result to copy there.
func (s *Service) PreviewRun(ctx context.Context, termID int64, scope RunScope, sourceTermID int64) (RunPreview, error) {
	result := RunPreview{CopySources: []CopySourceTerm{}}
	if termID < 1 {
		return result, invalid("Cần chọn học kỳ hợp lệ.")
	}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	term, err := q.AcademicWarningTerm(ctx, termID)
	if errors.Is(err, pgx.ErrNoRows) {
		return result, invalid("Không tìm thấy học kỳ.")
	} else if err != nil {
		return result, err
	}
	result.ScoresFinalized = term.ScoresFinalized
	if scope, _, _, err = checkScope(ctx, q, scope); err != nil {
		return result, err
	}
	if !term.ScoresFinalized {
		if result.CopySources, err = copySourceTerms(ctx, q, termID); err != nil {
			return result, err
		}
	}
	var sourceResults map[int64]sourceResult
	if sourceTermID != 0 {
		if _, sourceResults, err = loadSourceResults(ctx, q, term, sourceTermID); err != nil {
			return result, err
		}
	}
	facts, err := termFacts(ctx, q, termID, scope)
	if err != nil {
		return result, err
	}
	for _, f := range facts {
		if _, ok := sourceResults[f.StudentID]; ok {
			result.CopySourceStudents++
		}
		result.StudentCount++
		if f.RegistrationCount > 0 {
			result.RegisteredStudents++
		}
		if f.PendingCredits > 0 {
			result.PendingStudents++
		}
		if f.TermGpa4.Valid {
			result.TermResultStudents++
		}
	}
	return result, tx.Commit(ctx)
}

// debtFacts reads, for every student with a failed course up to the term, the failed courses not
// passed again and how each stands, keyed by student.
func debtFacts(ctx context.Context, q *db.Queries, termID int64) (map[int64][]DebtCourse, map[int64]bool, error) {
	attempts, err := q.AcademicWarningDebtAttempts(ctx, termID)
	if err != nil {
		return nil, nil, err
	}
	recognitionRows, err := q.AcademicWarningRecognitions(ctx, termID)
	if err != nil {
		return nil, nil, err
	}
	recognitions := map[int64][]Recognition{}
	for _, r := range recognitionRows {
		recognitions[r.StudentID] = append(recognitions[r.StudentID], Recognition{r.Kind, r.CourseCode, r.CourseName, r.Credits})
	}
	byStudent := map[int64][]DebtAttempt{}
	// The program is the one of the latest attempt with a program code.
	programs := map[int64]string{}
	order := []int64{}
	for _, a := range attempts {
		if byStudent[a.StudentID] == nil {
			order = append(order, a.StudentID)
		}
		byStudent[a.StudentID] = append(byStudent[a.StudentID], DebtAttempt{a.CourseCode, a.CourseName, a.ResultStatus, a.Credits})
		if code := strings.TrimSpace(a.StudyProgramCode); code != "" {
			programs[a.StudentID] = code
		}
	}
	groupsByProgram := map[string]ElectiveGroups{}
	debts, noProgram := map[int64][]DebtCourse{}, map[int64]bool{}
	for _, student := range order {
		code := programs[student]
		groups, cached := groupsByProgram[code]
		if !cached {
			program := curriculum.ProgressProgram{Status: curriculum.ProgramNotFound}
			if code != "" {
				if program, err = curriculum.LoadProgressProgram(ctx, q, code); err != nil {
					return nil, nil, err
				}
			}
			groups = ProgramElectiveGroups(program)
			groupsByProgram[code] = groups
		}
		debts[student] = debtCourses(byStudent[student], recognitions[student], groups)
		noProgram[student] = groups.Of == nil
	}
	return debts, noProgram, nil
}

// CreateRun evaluates every student in scope of a term with a criteria set (0 means the default
// set). Each student's result of the term is replaced, keeping its review; the run keeps a
// snapshot of the configuration. On a term not finalized, the copy request names criteria taken
// from the stored results of an earlier finalized term (SPEC 09 §5.1).
func (s *Service) CreateRun(ctx context.Context, termID, setID int64, scope RunScope, copyReq CopyRequest, request string, actor int16) (Run, error) {
	if termID < 1 || setID < 0 {
		return Run{}, invalid("Cần chọn học kỳ và bộ tiêu chí hợp lệ.")
	}
	// Read before the transaction opens, so that a slow API holds no lock.
	if s.activities == nil {
		return Run{}, fmt.Errorf("%w: no source", activityapi.ErrUnavailable)
	}
	activities, err := s.activities.Load(ctx)
	if err != nil {
		return Run{}, err
	}
	ranAt := time.Now()
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead})
	if err != nil {
		return Run{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	term, err := q.AcademicWarningTerm(ctx, termID)
	if errors.Is(err, pgx.ErrNoRows) {
		return Run{}, invalid("Không tìm thấy học kỳ.")
	} else if err != nil {
		return Run{}, err
	}
	scope, cohortCodes, classCodes, err := checkScope(ctx, q, scope)
	if err != nil {
		return Run{}, err
	}
	if setID == 0 {
		sets, listErr := q.ListAcademicWarningCriteriaSets(ctx)
		if listErr != nil {
			return Run{}, listErr
		}
		if len(sets) == 0 || !sets[0].IsDefault {
			return Run{}, invalid("Chưa có bộ tiêu chí mặc định.")
		}
		setID = sets[0].ID
	}
	set, err := loadCriteriaSet(ctx, q, setID, false)
	if errors.Is(err, pgx.ErrNoRows) {
		return Run{}, invalid("Không tìm thấy bộ tiêu chí.")
	} else if err != nil {
		return Run{}, err
	}
	config := set.config()
	source, err := loadCopySource(ctx, q, term, config, copyReq)
	if err != nil {
		return Run{}, err
	}
	facts, err := termFacts(ctx, q, termID, scope)
	if err != nil {
		return Run{}, err
	}
	debts, noProgram, err := debtFacts(ctx, q, termID)
	if err != nil {
		return Run{}, err
	}
	results := make([]Result, len(facts))
	levelCounts := make([]int32, MaxLevel+1)
	studentIDs := make([]int64, len(facts))
	for i, f := range facts {
		studentIDs[i] = f.StudentID
		outstanding := 0.0
		for _, c := range debts[f.StudentID] {
			if c.Status == DebtOutstanding {
				outstanding += c.Credits
			}
		}
		results[i] = Evaluate(Facts{TermCode: term.TermCode, ScoresPending: !term.ScoresFinalized, IsActive: f.IsActive, RegistrationCount: f.RegistrationCount, RegisteredCredits: f.RegisteredCredits, FailedCredits: f.FailedCredits, PendingCredits: f.PendingCredits, OutstandingCredits: outstanding, DebtCourses: debts[f.StudentID], NoProgram: noProgram[f.StudentID], HasEarlierRegistration: f.HasEarlierRegistration, IsFirstTerm: f.IsFirstTerm, HasTermDecision: f.HasTermDecision, TermGPA4: optionalFloat(f.TermGpa4), CumulativeGPA4: optionalFloat(f.CumulativeGpa4), CumulativePassedCredits: optionalFloat(f.CumulativePassedCredits), Copied: source.evidence(f.StudentID)}, config)
		if l := results[i].Level; l != nil {
			levelCounts[*l]++
		}
	}
	snapshot, err := json.Marshal(config)
	if err != nil {
		return Run{}, err
	}
	sourceTermID, copied := pgtype.Int8{}, []string{}
	if source != nil {
		sourceTermID, copied = pgtype.Int8{Int64: source.term.ID, Valid: true}, source.criteria
	}
	held, joined := activities.Tally(term.YearCode, term.TermCode, ranAt)
	codes, err := q.AcademicWarningStudentCodes(ctx, studentIDs)
	if err != nil {
		return Run{}, err
	}
	codeOf := map[int64]string{}
	for _, c := range codes {
		codeOf[c.ID] = c.StudentID
	}
	row, err := q.CreateAcademicWarningRun(ctx, db.CreateAcademicWarningRunParams{AcademicYearID: term.AcademicYearID, AcademicTermID: termID, CriteriaSetID: set.ID, CriteriaSnapshot: snapshot, StudentCount: int32(len(facts)), LevelCounts: levelCounts, CreatedBy: actor, CohortIds: scope.CohortIDs, StudentClassIds: scope.StudentClassIDs, ScoresFinalized: term.ScoresFinalized, CopySourceTermID: sourceTermID, CopiedCriteria: copied})
	if err != nil {
		return Run{}, err
	}
	for i, f := range facts {
		r := results[i]
		evidence, err := json.Marshal(r.Evidence)
		if err != nil {
			return Run{}, err
		}
		level, score := pgtype.Int2{}, pgtype.Float8{}
		if r.Level != nil {
			level = pgtype.Int2{Int16: int16(*r.Level), Valid: true}
		}
		if r.Score != nil {
			score = pgtype.Float8{Float64: *r.Score, Valid: true}
		}
		if err = q.UpsertAcademicWarningAssessment(ctx, db.UpsertAcademicWarningAssessmentParams{StudentID: f.StudentID, AcademicYearID: term.AcademicYearID, AcademicTermID: termID, RunID: row.ID, StudentClassID: pgtype.Int8{Int64: f.StudentClassID, Valid: f.StudentClassID > 0}, Level: level, Score: score, AtRiskCount: int32(r.AtRiskCount), Evidence: evidence, HasOfficialWarning: f.HasOfficialWarning,
			ActivityHeld: int32(held), ActivityJoined: int32(joined[codeOf[f.StudentID]])}); err != nil {
			return Run{}, err
		}
	}
	if err = q.DeleteStaleAcademicWarningAssessments(ctx, db.DeleteStaleAcademicWarningAssessmentsParams{AcademicTermID: termID, StudentIds: studentIDs, CohortIds: scope.CohortIDs, StudentClassIds: scope.StudentClassIDs}); err != nil {
		return Run{}, err
	}
	result := run(row, term.YearCode, term.TermCode, set.Code, set.Name, cohortCodes, classCodes, source.runSource())
	if err = recordAudit[Run](ctx, q, "academic_warning_run", row.ID, "create", nil, result, request, actor); err != nil {
		return Run{}, err
	}
	return result, tx.Commit(ctx)
}

func (s *Service) ListRuns(ctx context.Context, termID int64) ([]Run, error) {
	if termID < 0 {
		return nil, invalid("Học kỳ không hợp lệ.")
	}
	rows, err := s.q.ListAcademicWarningRuns(ctx, termID)
	if err != nil {
		return nil, err
	}
	result := []Run{}
	for _, r := range rows {
		var source *RunCopySource
		if r.AcademicWarningRun.CopySourceTermID.Valid {
			source = &RunCopySource{r.AcademicWarningRun.CopySourceTermID.Int64, r.CopySourceYearID, r.CopySourceYearCode, r.CopySourceTermCode, r.AcademicWarningRun.CopiedCriteria}
		}
		listed := run(r.AcademicWarningRun, r.YearCode, r.TermCode, r.CriteriaSetCode, r.CriteriaSetName, r.CohortCodes, r.ClassCodes, source)
		if auth.ScopeAccountID(ctx).Valid {
			listed.StudentCount, listed.LevelCounts, listed.TotalsHidden = 0, []int32{}, true
		}
		result = append(result, listed)
	}
	return result, nil
}

type ResultFilter struct {
	// Level is "" for every level, "0"–"4", or "NONE" for students without one.
	Level, ReviewStatus, ClassCode, Search string
	// Criterion is "" for any, "<type>" for the students it raises above the safe level, or
	// "<type>:<level>" for those it puts at that level.
	Criterion string
	// Priority is "1" for only the students the conduct score labels Ưu tiên rà soát, Activity "1"
	// for only those the activities label; "" for no such filter.
	Priority, Activity string
	Page, PageSize     int32
}

// ConductTerm is the term a shown conduct score comes from.
type ConductTerm struct {
	TermCode string `json:"term_code"`
	YearCode string `json:"year_code"`
}

// ConductSupport is what the conduct score adds to a result: it never changes the level.
type ConductSupport struct {
	ConductScore          *float64 `json:"conduct_score"`
	ConductScoreThreshold int16    `json:"conduct_score_threshold"`
	// ConductTerm is the assessed term, or the latest earlier one with any conduct score.
	ConductTerm *ConductTerm `json:"conduct_term"`
	// ConductPriority is true when the conduct score labels the student; ReviewPriority when the
	// conduct score or the activities do.
	ConductPriority bool `json:"conduct_priority"`
	ReviewPriority  bool `json:"review_priority"`
}

// ActivitySupport is what activity participation adds to a result: it never changes the level.
type ActivitySupport struct {
	// ActivityHeld counts the activities of the term held by the run, ActivityJoined those joined.
	ActivityHeld     int32 `json:"activity_held"`
	ActivityJoined   int32 `json:"activity_joined"`
	ActivityPriority bool  `json:"activity_priority"`
}

type ResultItem struct {
	ID                 int64              `json:"id"`
	StudentID          string             `json:"student_id"`
	StudentName        string             `json:"student_name"`
	ClassCode          string             `json:"class_code"`
	Level              *int16             `json:"level"`
	Score              *float64           `json:"score"`
	AtRiskCount        int32              `json:"at_risk_count"`
	Evidence           json.RawMessage    `json:"evidence"`
	HasOfficialWarning bool               `json:"has_official_warning"`
	ReviewStatus       string             `json:"review_status"`
	ReviewNote         string             `json:"review_note"`
	ReviewedAt         pgtype.Timestamptz `json:"reviewed_at"`
	RunID              int64              `json:"run_id"`
	// ScoresFinalized is false when the run evaluated a term whose scores were not finalized.
	ScoresFinalized bool               `json:"scores_finalized"`
	UpdatedAt       pgtype.Timestamptz `json:"updated_at"`
	ConductSupport
	ActivitySupport
}

type ResultPage struct {
	Items []ResultItem `json:"items"`
	// LevelCounts counts the students of the term per level (index 0–4), before the level, review
	// and search filters; Unleveled counts those without a level.
	LevelCounts [MaxLevel + 1]int64 `json:"level_counts"`
	Unleveled   int64               `json:"unleveled"`
	Pagination  struct {
		Page       int32 `json:"page"`
		PageSize   int32 `json:"page_size"`
		TotalCount int64 `json:"total_count"`
	} `json:"pagination"`
}

func resultItem(r db.AcademicWarningAssessment, studentID, name, classCode string, scoresFinalized bool) ResultItem {
	item := ResultItem{ScoresFinalized: scoresFinalized, ID: r.ID, StudentID: studentID, StudentName: strings.TrimSpace(strings.TrimPrefix(name, "["+studentID+"]")), ClassCode: classCode, AtRiskCount: r.AtRiskCount, Evidence: r.Evidence, HasOfficialWarning: r.HasOfficialWarning, ReviewStatus: r.ReviewStatus, ReviewNote: r.ReviewNote, ReviewedAt: r.ReviewedAt, RunID: r.RunID, UpdatedAt: r.UpdatedAt}
	if r.Level.Valid {
		item.Level = &r.Level.Int16
	}
	if r.Score.Valid {
		item.Score = &r.Score.Float64
	}
	return item
}

func conductThreshold(snapshot []byte) int16 {
	var config struct {
		Threshold *int16 `json:"conduct_score_threshold"`
	}
	if err := json.Unmarshal(snapshot, &config); err == nil && config.Threshold != nil && *config.Threshold >= 0 && *config.Threshold <= 100 {
		return *config.Threshold
	}
	return DefaultConductScoreThreshold
}

func conductSupport(score pgtype.Numeric, termCode, yearCode string, conductPriority, reviewPriority bool, threshold int16) ConductSupport {
	c := ConductSupport{ConductScore: optionalFloat(score), ConductScoreThreshold: threshold, ConductPriority: conductPriority, ReviewPriority: reviewPriority}
	if termCode != "" {
		c.ConductTerm = &ConductTerm{TermCode: termCode, YearCode: yearCode}
	}
	return c
}

// ListResults lists the stored results of a term (SPEC 09 §5).
func (s *Service) ListResults(ctx context.Context, termID int64, f ResultFilter) (ResultPage, error) {
	page := ResultPage{Items: []ResultItem{}}
	offset := (int64(f.Page) - 1) * int64(f.PageSize)
	level := pgtype.Int2{}
	switch f.Level {
	case "":
	case "NONE":
		level = pgtype.Int2{Int16: -1, Valid: true}
	default:
		l, err := strconv.Atoi(f.Level)
		if err != nil || l < 0 || l > MaxLevel {
			return page, invalid("Mức cảnh báo không hợp lệ.")
		}
		level = pgtype.Int2{Int16: int16(l), Valid: true}
	}
	criterion, levelText, atLevel := strings.Cut(f.Criterion, ":")
	criterionLevel := 0
	if f.Criterion != "" {
		var err error
		if atLevel {
			criterionLevel, err = strconv.Atoi(levelText)
		}
		if _, known := criterionType(criterion); !known || err != nil || atLevel && (criterionLevel < 1 || criterionLevel > MaxLevel) {
			return page, invalid("Tiêu chí không hợp lệ.")
		}
	}
	switch {
	case termID < 1:
		return page, invalid("Cần chọn học kỳ hợp lệ.")
	case f.Page < 1 || f.PageSize < 1 || f.PageSize > 100 || offset > 2147483647:
		return page, invalid("Phân trang không hợp lệ.")
	case f.ReviewStatus != "" && !validReviewStatus(f.ReviewStatus):
		return page, invalid("Trạng thái xem xét không hợp lệ.")
	case f.Priority != "" && f.Priority != "1":
		return page, invalid("Bộ lọc ưu tiên rà soát không hợp lệ.")
	case f.Activity != "" && f.Activity != "1":
		return page, invalid("Bộ lọc hoạt động không hợp lệ.")
	}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return page, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	scope, search, classCode := auth.ScopeAccountID(ctx), strings.TrimSpace(f.Search), strings.TrimSpace(f.ClassCode)
	rows, err := q.ListAcademicWarningAssessments(ctx, db.ListAcademicWarningAssessmentsParams{ScopeAccountID: scope, AcademicTermID: termID, Level: level, ReviewStatus: f.ReviewStatus, CriterionType: criterion, CriterionLevel: int32(criterionLevel), ClassCode: classCode, Search: search, PriorityOnly: f.Priority == "1", ActivityOnly: f.Activity == "1", PageLimit: f.PageSize, PageOffset: int32(offset)})
	if err != nil {
		return page, err
	}
	total, err := q.CountAcademicWarningAssessments(ctx, db.CountAcademicWarningAssessmentsParams{ScopeAccountID: scope, AcademicTermID: termID, Level: level, ReviewStatus: f.ReviewStatus, CriterionType: criterion, CriterionLevel: int32(criterionLevel), ClassCode: classCode, Search: search, PriorityOnly: f.Priority == "1", ActivityOnly: f.Activity == "1"})
	if err != nil {
		return page, err
	}
	counts, err := q.AcademicWarningLevelCounts(ctx, db.AcademicWarningLevelCountsParams{ScopeAccountID: scope, AcademicTermID: termID, ClassCode: classCode})
	if err != nil {
		return page, err
	}
	for _, c := range counts {
		if c.Level < 0 {
			page.Unleveled = c.Students
		} else {
			page.LevelCounts[c.Level] = c.Students
		}
	}
	for _, row := range rows {
		item := resultItem(row.AcademicWarningAssessment, row.StudentCode, row.StudentName, row.ClassCode, row.ScoresFinalized)
		item.ConductSupport = conductSupport(row.ConductScore, row.ConductTermCode, row.ConductYearCode, row.ConductPriority, row.ReviewPriority, conductThreshold(row.CriteriaSnapshot))
		item.ActivitySupport = ActivitySupport{ActivityHeld: row.ActivityHeld, ActivityJoined: row.ActivityJoined, ActivityPriority: row.ActivityPriority}
		if item.Evidence, err = explainedEvidence(item.Evidence, row.CriteriaSnapshot); err != nil {
			return page, err
		}
		page.Items = append(page.Items, item)
	}
	page.Pagination.Page, page.Pagination.PageSize, page.Pagination.TotalCount = f.Page, f.PageSize, total
	return page, tx.Commit(ctx)
}

func validReviewStatus(status string) bool {
	return status == "PENDING" || status == "CONFIRMED" || status == "DISMISSED"
}

type Review struct {
	ID           int64              `json:"id"`
	ReviewStatus string             `json:"review_status"`
	ReviewNote   string             `json:"review_note"`
	ReviewedAt   pgtype.Timestamptz `json:"reviewed_at"`
}

func (s *Service) ReviewResult(ctx context.Context, id int64, status, note, request string, actor int16) (Review, error) {
	note = strings.TrimSpace(note)
	switch {
	case id < 1:
		return Review{}, invalid("Kết quả đánh giá không hợp lệ.")
	case !validReviewStatus(status):
		return Review{}, invalid("Trạng thái xem xét không hợp lệ.")
	case !utf8.ValidString(note) || utf8.RuneCountInString(note) > 2000:
		return Review{}, invalid("Ghi chú xem xét không quá 2.000 ký tự.")
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Review{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	before, err := q.LockAcademicWarningAssessment(ctx, db.LockAcademicWarningAssessmentParams{ID: id, ScopeAccountID: auth.ScopeAccountID(ctx)})
	if err != nil {
		return Review{}, err
	}
	previous := Review{ID: before.ID, ReviewStatus: before.ReviewStatus, ReviewNote: before.ReviewNote, ReviewedAt: before.ReviewedAt}
	if before.ReviewStatus == status && before.ReviewNote == note {
		return previous, nil
	}
	row, err := q.ReviewAcademicWarningAssessment(ctx, db.ReviewAcademicWarningAssessmentParams{ID: id, ReviewStatus: status, ReviewNote: note})
	if err != nil {
		return Review{}, err
	}
	result := Review{ID: row.ID, ReviewStatus: row.ReviewStatus, ReviewNote: row.ReviewNote, ReviewedAt: row.ReviewedAt}
	if err = recordAudit(ctx, q, "academic_warning_assessment", id, "review", &previous, result, request, actor); err != nil {
		return Review{}, err
	}
	return result, tx.Commit(ctx)
}

func recordAudit[T any](ctx context.Context, q *db.Queries, entity string, id int64, action string, before *T, after any, request string, actor int16) error {
	var b []byte
	var err error
	if before != nil {
		if b, err = json.Marshal(before); err != nil {
			return err
		}
	}
	a, err := json.Marshal(after)
	if err != nil {
		return err
	}
	return q.RecordAcademicWarningAudit(ctx, db.RecordAcademicWarningAuditParams{EntityType: entity, EntityID: id, Action: action, BeforeData: b, AfterData: a, AdminID: actor, RequestID: pgtype.Text{String: request, Valid: request != ""}})
}
