package students

import (
	"cmp"
	"context"
	"errors"
	"math"
	"slices"
	"sort"
	"strconv"
	"strings"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
)

var errTermNotRegistered = errors.New("term not registered")

const (
	ComparisonNoRegistrations = "NO_REGISTRATIONS"

	RegistrationInPlan    = "IN_PLAN"
	RegistrationOutOfPlan = "OUT_OF_PLAN"
	RegistrationActivity  = "ACTIVITY"
	RegistrationRepeat    = "REPEAT"

	AttemptRetake      = "RETAKE"
	AttemptImprovement = "IMPROVEMENT"

	GroupMet     = "MET"
	GroupShort   = "SHORT"
	GroupUnknown = "UNKNOWN"
)

type RegisteredTerm struct {
	AcademicTermID int64  `json:"academic_term_id"`
	YearStudy      string `json:"year_study"`
	TermCode       string `json:"term_code"`
}

type ComparedRegistration struct {
	CourseRegistration
	PlanStatus    string   `json:"plan_status"`
	PlanCredits   *float64 `json:"plan_credits"`
	CreditsDiffer bool     `json:"credits_differ"`
	Attempt       int      `json:"attempt"`
	AttemptTotal  int      `json:"attempt_total"`
	AttemptKind   string   `json:"attempt_kind"`
}

// CourseAttempt is one registered attempt at a course, as listed for courses not yet passed.
type CourseAttempt struct {
	YearStudy    string `json:"year_study"`
	TermCode     string `json:"term_code"`
	ResultStatus string `json:"result_status"`
}

// NotPassedCourse is a course with an unsuccessful attempt and no passing one.
// An unpassed choice is not necessarily owed: another course in its group can cover the credits.
type NotPassedCourse struct {
	CourseCode string          `json:"course_code"`
	CourseName string          `json:"course_name"`
	Credits    float64         `json:"credits"`
	PlanRule   string          `json:"plan_rule"`
	Retaking   bool            `json:"retaking"`
	Attempts   []CourseAttempt `json:"attempts"`
}

type MissingPlanCourse struct {
	CourseCode   string   `json:"course_code"`
	CourseName   string   `json:"course_name"`
	Credits      float64  `json:"credits"`
	RegisteredIn []string `json:"registered_in"`
}

type SelectionGroupProgress struct {
	Code              string   `json:"code"`
	Name              string   `json:"name"`
	MinimumCredits    *float64 `json:"minimum_credits"`
	RegisteredCredits float64  `json:"registered_credits"`
	Status            string   `json:"status"`
}

type RegistrationCredits struct {
	Total           float64 `json:"total"`
	Accumulating    float64 `json:"accumulating"`
	NonAccumulating float64 `json:"non_accumulating"`
}

type RegistrationComparison struct {
	StudentID        string                   `json:"student_id"`
	Status           string                   `json:"status"`
	Terms            []RegisteredTerm         `json:"terms"`
	Term             *RegisteredTerm          `json:"term"`
	StudyProgramCode string                   `json:"study_program_code"`
	PlanVersionID    int64                    `json:"plan_version_id"`
	PlanCode         string                   `json:"plan_code"`
	Items            []ComparedRegistration   `json:"items"`
	MissingMandatory []MissingPlanCourse      `json:"missing_mandatory"`
	Groups           []SelectionGroupProgress `json:"groups"`
	Credits          RegistrationCredits      `json:"credits"`
}

// A choice row lists its members instead of a single course code.
func planItemCodes(item curriculum.Item) []string {
	if item.RowType == "GROUP_PLACEHOLDER" && len(item.Members) > 0 {
		return item.Members
	}
	return []string{item.Code}
}

// courseAttempts groups a student's rows by course, oldest term first. Civic activities recur by
// design, so they are never attempts.
func courseAttempts(rows []CourseRegistration) map[string][]CourseRegistration {
	attempts := map[string][]CourseRegistration{}
	for _, row := range rows {
		if !row.IsCivicActivity {
			code := curriculum.CourseBaseCode(row.CourseCode)
			attempts[code] = append(attempts[code], row)
		}
	}
	for _, list := range attempts {
		sort.SliceStable(list, func(a, b int) bool {
			if list[a].YearStudy != list[b].YearStudy {
				return list[a].YearStudy < list[b].YearStudy
			}
			return list[a].TermCode < list[b].TermCode
		})
	}
	return attempts
}

// markAttempt numbers a row among its course's attempts; a later attempt is an improvement once an
// earlier one has passed. A repeat is expected outside its term's plan, so it is not a plan mismatch.
func markAttempt(item *ComparedRegistration, attempts []CourseRegistration) {
	passedBefore := false
	for n, attempt := range attempts {
		if attempt.StudyUnitID == item.StudyUnitID {
			item.Attempt, item.AttemptTotal = n+1, len(attempts)
			break
		}
		passedBefore = passedBefore || attempt.ResultStatus == ResultPassed
	}
	if item.Attempt > 1 {
		item.AttemptKind = AttemptRetake
		if passedBefore {
			item.AttemptKind = AttemptImprovement
		}
		if item.PlanStatus == RegistrationOutOfPlan {
			item.PlanStatus = RegistrationRepeat
		}
	}
}

// NotPassedCourses lists a student's unpassed courses, mandatory first. Rows without a recorded
// result are skipped: nothing can be concluded until the file is imported again.
func NotPassedCourses(rows []CourseRegistration, plans []curriculum.Document) []NotPassedCourse {
	result := []NotPassedCourse{}
	for code, attempts := range courseAttempts(rows) {
		passed, unsuccessful, unrecorded := false, false, false
		course := NotPassedCourse{Attempts: []CourseAttempt{}}
		for _, attempt := range attempts {
			passed = passed || attempt.ResultStatus == ResultPassed
			unrecorded = unrecorded || attempt.ResultStatus == ResultUnrecorded
			unsuccessful = unsuccessful || attempt.ResultStatus == ResultFailed || attempt.ResultStatus == ResultAbsent || attempt.ResultStatus == ResultNoResult
			course.Attempts = append(course.Attempts, CourseAttempt{attempt.YearStudy, attempt.TermCode, attempt.ResultStatus})
		}
		if passed || unrecorded || !unsuccessful {
			continue
		}
		latest := attempts[len(attempts)-1]
		course.CourseCode, course.CourseName, course.Credits = latest.CourseCode, latest.CourseName, latest.Credits
		course.Retaking = latest.ResultStatus == ResultPending
		for _, plan := range plans {
			for _, item := range plan.Items {
				for _, member := range planItemCodes(item) {
					if curriculum.CourseBaseCode(member) == code && course.PlanRule != curriculum.RuleMandatory {
						course.PlanRule = item.RegistrationRule
					}
				}
			}
		}
		result = append(result, course)
	}
	sort.Slice(result, func(a, b int) bool {
		if mandatoryA, mandatoryB := result[a].PlanRule == curriculum.RuleMandatory, result[b].PlanRule == curriculum.RuleMandatory; mandatoryA != mandatoryB {
			return mandatoryA
		}
		return result[a].CourseCode < result[b].CourseCode
	})
	return result
}

// CompareRegistrations reads one term against its plan; other holds the student's remaining terms.
// A choice not taken is not a shortfall; only MANDATORY rows and group minimums are reported.
func CompareRegistrations(plan curriculum.Document, term, other []CourseRegistration) RegistrationComparison {
	result := RegistrationComparison{Items: []ComparedRegistration{}, MissingMandatory: []MissingPlanCourse{}, Groups: []SelectionGroupProgress{}}
	byCode := map[string]int{}
	for n, item := range plan.Items {
		for _, code := range planItemCodes(item) {
			if _, taken := byCode[curriculum.CourseBaseCode(code)]; !taken {
				byCode[curriculum.CourseBaseCode(code)] = n
			}
		}
	}
	attempts := courseAttempts(append(append([]CourseRegistration{}, term...), other...))
	matched := map[int]bool{}
	groupCredits := map[string]float64{}
	for _, row := range term {
		compared := ComparedRegistration{CourseRegistration: row, PlanStatus: RegistrationOutOfPlan}
		if row.IsCivicActivity {
			compared.PlanStatus = RegistrationActivity
			result.Items = append(result.Items, compared)
			continue
		}
		if n, ok := byCode[curriculum.CourseBaseCode(row.CourseCode)]; ok {
			item := plan.Items[n]
			credits := item.Credits
			compared.PlanStatus = RegistrationInPlan
			compared.PlanCredits = &credits
			compared.CreditsDiffer = math.Abs(credits-row.Credits) > 0.001
			if item.SelectionGroup != "" {
				// A choice row counts its credits once however many members are registered.
				if item.RowType != "GROUP_PLACEHOLDER" {
					groupCredits[item.SelectionGroup] += row.Credits
				} else if !matched[n] {
					groupCredits[item.SelectionGroup] += item.Credits
				}
			}
			matched[n] = true
		}
		markAttempt(&compared, attempts[curriculum.CourseBaseCode(row.CourseCode)])
		result.Items = append(result.Items, compared)
	}
	for n, item := range plan.Items {
		if matched[n] || item.RegistrationRule != curriculum.RuleMandatory {
			continue
		}
		missing := MissingPlanCourse{CourseCode: item.Code, CourseName: item.Name, Credits: item.Credits, RegisteredIn: []string{}}
		for _, code := range planItemCodes(item) {
			for _, row := range other {
				if curriculum.CourseBaseCode(row.CourseCode) == curriculum.CourseBaseCode(code) {
					missing.RegisteredIn = append(missing.RegisteredIn, attemptTermLabel(row))
				}
			}
		}
		result.MissingMandatory = append(result.MissingMandatory, missing)
	}
	for _, group := range plan.Selections {
		progress := SelectionGroupProgress{Code: group.Code, Name: group.Name, MinimumCredits: group.Minimum, RegisteredCredits: groupCredits[group.Code], Status: GroupUnknown}
		if group.Minimum != nil {
			progress.Status = GroupShort
			if progress.RegisteredCredits+0.001 >= *group.Minimum {
				progress.Status = GroupMet
			}
		}
		result.Groups = append(result.Groups, progress)
	}
	return result
}

func registrationCreditTotals(rows []CourseRegistration) RegistrationCredits {
	totals := RegistrationCredits{}
	for _, row := range rows {
		totals.Total += row.Credits
		if row.IsNonAccumulating {
			totals.NonAccumulating += row.Credits
		} else {
			totals.Accumulating += row.Credits
		}
	}
	return totals
}

// compareStudentTerm compares one registered term; plans caches lookups across the rows of a page.
// compareStudentTerm reads one term; recognitions stand among the other attempts.
func compareStudentTerm(ctx context.Context, q *db.Queries, student string, rows []db.StudentCourseRegistrationsRow, recognitions []CourseRegistration, termID int64, plans map[string]curriculum.TermPlan) (RegistrationComparison, error) {
	term, other := []CourseRegistration{}, append([]CourseRegistration{}, recognitions...)
	for _, row := range rows {
		view := courseRegistrationView(row.StudentCourseRegistration, row.YearStudy, row.TermCode, row.ClassCode)
		view.StudentID = student
		if view.AcademicTermID == termID {
			term = append(term, view)
		} else {
			other = append(other, view)
		}
	}
	if len(term) == 0 {
		return RegistrationComparison{}, errTermNotRegistered
	}
	key := term[0].StudyProgramCode + "|" + strconv.FormatInt(termID, 10)
	plan, cached := plans[key]
	if !cached {
		var err error
		plan, err = curriculum.PublishedTermPlan(ctx, q, term[0].StudyProgramCode, termID)
		if err != nil {
			return RegistrationComparison{}, err
		}
		plans[key] = plan
	}
	result := CompareRegistrations(plan.Document, term, other)
	if plan.Status != curriculum.TermPlanFound {
		// Without a plan nothing can be concluded: rows are listed, not classified as outside it.
		for n := range result.Items {
			if result.Items[n].PlanStatus == RegistrationOutOfPlan {
				result.Items[n].PlanStatus = ""
			}
		}
	}
	result.StudentID = student
	result.Status = plan.Status
	result.StudyProgramCode = term[0].StudyProgramCode
	result.PlanVersionID = plan.VersionID
	result.PlanCode = plan.Code
	result.Credits = registrationCreditTotals(term)
	return result, nil
}

func studentRegisteredTerms(rows []db.StudentCourseRegistrationsRow) []RegisteredTerm {
	terms := []RegisteredTerm{}
	listed := map[int64]bool{}
	for _, row := range rows {
		id := row.StudentCourseRegistration.AcademicTermID
		if !listed[id] {
			listed[id] = true
			terms = append(terms, RegisteredTerm{id, row.YearStudy, row.TermCode})
		}
	}
	return terms
}

// CourseRegistrationComparison is computed on read; termID 0 selects the latest registered term.
func (s *Service) CourseRegistrationComparison(ctx context.Context, studentCode string, termID int64) (RegistrationComparison, error) {
	result := RegistrationComparison{}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	student, err := q.GetStudent(ctx, strings.TrimSpace(studentCode))
	if err != nil {
		return result, err
	}
	rows, err := q.StudentCourseRegistrations(ctx, student.ID)
	if err != nil {
		return result, err
	}
	finalized, err := finalizedTerms(ctx, q)
	if err != nil {
		return result, err
	}
	for n := range rows {
		awaitOpenResult(&rows[n].StudentCourseRegistration, finalized)
	}
	scope, err := loadRecordScope(ctx, q)
	if err != nil {
		return result, err
	}
	terms := scope.visibleTerms(rows)
	if len(terms) == 0 {
		if termID != 0 {
			return result, invalid("Sinh viên chưa có đăng ký trong học kỳ này.")
		}
		return RegistrationComparison{StudentID: student.StudentID, Status: ComparisonNoRegistrations, Terms: terms, Items: []ComparedRegistration{}, MissingMandatory: []MissingPlanCourse{}, Groups: []SelectionGroupProgress{}}, tx.Commit(ctx)
	}
	if termID == 0 {
		termID = terms[len(terms)-1].AcademicTermID
	}
	if !slices.ContainsFunc(terms, func(term RegisteredTerm) bool { return term.AcademicTermID == termID }) {
		return result, invalid("Sinh viên chưa có đăng ký trong học kỳ này.")
	}
	recognitions, err := loadRecognitionAttempts(ctx, q, student.ID)
	if err != nil {
		return result, err
	}
	result, err = compareStudentTerm(ctx, q, student.StudentID, rows, recognitions, termID, map[string]curriculum.TermPlan{})
	if errors.Is(err, errTermNotRegistered) {
		return result, invalid("Sinh viên chưa có đăng ký trong học kỳ này.")
	}
	if err != nil {
		return result, err
	}
	result.Terms = terms
	for n := range terms {
		if terms[n].AcademicTermID == termID {
			result.Term = &terms[n]
		}
	}
	return result, tx.Commit(ctx)
}

// RegistrationComparisonSummary condenses a comparison for lists. Items to review are not errors:
// a group short in one term can be covered by credits taken in another.
type RegistrationComparisonSummary struct {
	Status           string `json:"status"`
	OutOfPlan        int    `json:"out_of_plan"`
	MissingMandatory int    `json:"missing_mandatory"`
	ShortGroups      int    `json:"short_groups"`
	CreditsDiffer    int    `json:"credits_differ"`
	ReviewCount      int    `json:"review_count"`
}

func summarizeComparison(comparison RegistrationComparison) RegistrationComparisonSummary {
	summary := RegistrationComparisonSummary{Status: comparison.Status, MissingMandatory: len(comparison.MissingMandatory)}
	if comparison.Status != curriculum.TermPlanFound {
		return RegistrationComparisonSummary{Status: comparison.Status}
	}
	for _, item := range comparison.Items {
		if item.PlanStatus == RegistrationOutOfPlan {
			summary.OutOfPlan++
		}
		if item.CreditsDiffer {
			summary.CreditsDiffer++
		}
	}
	for _, group := range comparison.Groups {
		if group.Status == GroupShort {
			summary.ShortGroups++
		}
	}
	summary.ReviewCount = summary.OutOfPlan + summary.MissingMandatory + summary.ShortGroups + summary.CreditsDiffer
	return summary
}

type CourseRegistrationTermSummary struct {
	StudentID              string                        `json:"student_id"`
	Name                   string                        `json:"name"`
	AcademicYearID         int64                         `json:"academic_year_id"`
	AcademicTermID         int64                         `json:"academic_term_id"`
	YearStudy              string                        `json:"year_study"`
	TermCode               string                        `json:"term_code"`
	ClassCode              string                        `json:"class_code"`
	StudyProgramCode       string                        `json:"study_program_code"`
	CourseCount            int64                         `json:"course_count"`
	CivicActivities        int64                         `json:"civic_activities"`
	AccumulatingCredits    float64                       `json:"accumulating_credits"`
	NonAccumulatingCredits float64                       `json:"non_accumulating_credits"`
	WithoutScore           int64                         `json:"without_score"`
	NotPassed              int64                         `json:"not_passed"`
	Comparison             RegistrationComparisonSummary `json:"comparison"`
}

type CourseRegistrationTermSummaryPage struct {
	Items         []CourseRegistrationTermSummary `json:"items"`
	Pagination    decisionPagination              `json:"pagination"`
	StudyPrograms []string                        `json:"study_programs"`
}

// The comparison column is computed for the requested page only, so it cannot be filtered on.
func (s *Service) ListCourseRegistrationTermSummaries(ctx context.Context, params db.ListCourseRegistrationTermSummariesParams, page int32) (CourseRegistrationTermSummaryPage, error) {
	params.ScopeAccountID = auth.ScopeAccountID(ctx)
	result := CourseRegistrationTermSummaryPage{Items: []CourseRegistrationTermSummary{}, StudyPrograms: []string{}}
	offset, err := decisionOffset(page, params.PageLimit)
	if err != nil {
		return result, err
	}
	// The review count is worked out here, not in SQL, so every matching row is compared before a page is cut.
	size := params.PageLimit
	params.PageLimit, params.PageOffset = math.MaxInt32, 0
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	rows, err := q.ListCourseRegistrationTermSummaries(ctx, params)
	if err != nil {
		return result, err
	}
	count, err := q.CountCourseRegistrationTermSummaries(ctx, db.CountCourseRegistrationTermSummariesParams{ScopeAccountID: params.ScopeAccountID, Search: params.Search, AcademicYearID: params.AcademicYearID, AcademicTermID: params.AcademicTermID, ClassCode: params.ClassCode, StudyProgramCode: params.StudyProgramCode, Course: params.Course})
	if err != nil {
		return result, err
	}
	programs, err := q.CourseRegistrationStudyPrograms(ctx)
	if err != nil {
		return result, err
	}
	result.StudyPrograms = append(result.StudyPrograms, programs...)
	ids := make([]int64, 0, len(rows))
	for _, r := range rows {
		ids = append(ids, r.Student.ID)
	}
	slices.Sort(ids)
	all, err := q.CourseRegistrationsOfStudents(ctx, slices.Compact(ids))
	if err != nil {
		return result, err
	}
	finalized, err := finalizedTerms(ctx, q)
	if err != nil {
		return result, err
	}
	for n := range all {
		awaitOpenResult(&all[n].StudentCourseRegistration, finalized)
	}
	registrations := map[int64][]db.StudentCourseRegistrationsRow{}
	for _, row := range all {
		studentID := row.StudentCourseRegistration.StudentID
		registrations[studentID] = append(registrations[studentID], db.StudentCourseRegistrationsRow(row))
	}
	recognized, err := q.CourseRecognitionsForCurriculumProgress(ctx, db.CourseRecognitionsForCurriculumProgressParams{ScopeAccountID: params.ScopeAccountID, CohortIds: []int64{}, StudentClassIds: []int64{}})
	if err != nil {
		return result, err
	}
	recognitions := recognitionAttemptsByStudent(recognized)
	plans := map[string]curriculum.TermPlan{}
	for _, r := range rows {
		comparison, err := compareStudentTerm(ctx, q, r.Student.StudentID, registrations[r.Student.ID], recognitions[r.Student.ID], r.AcademicTermID, plans)
		if err != nil {
			return result, err
		}
		p := profile(r.Student, false)
		result.Items = append(result.Items, CourseRegistrationTermSummary{p.StudentID, p.Name, r.AcademicYearID, r.AcademicTermID, r.YearStudy, r.TermCode, r.ClassCode, r.StudyProgramCode, r.CourseCount, r.CivicActivities, r.AccumulatingCredits, r.NonAccumulatingCredits, r.WithoutScore, r.NotPassed, summarizeComparison(comparison)})
	}
	byReviewCount(result.Items)
	start := min(int(offset), len(result.Items))
	result.Items = result.Items[start:min(start+int(size), len(result.Items))]
	result.Pagination = decisionPagination{page, size, count}
	return result, tx.Commit(ctx)
}

// byReviewCount puts the students with the most items to review first inside each term. The rows
// arrive ordered by term, class, specialization and name, which a stable sort keeps for equal counts.
func byReviewCount(items []CourseRegistrationTermSummary) {
	slices.SortStableFunc(items, func(a, b CourseRegistrationTermSummary) int {
		return cmp.Or(cmp.Compare(b.YearStudy, a.YearStudy), cmp.Compare(b.TermCode, a.TermCode), cmp.Compare(b.Comparison.ReviewCount, a.Comparison.ReviewCount))
	})
}

type StudentRegistrationTerms struct {
	StudentID   string                          `json:"student_id"`
	Name        string                          `json:"name"`
	ClassCode   string                          `json:"class_code"`
	ProgramCode string                          `json:"program_code"`
	Terms       []CourseRegistrationTermSummary `json:"terms"`
	NotPassed   []NotPassedCourse               `json:"not_passed"`
	// UnrecordedResults counts rows imported before results were kept; importing the file again fills them.
	UnrecordedResults int `json:"unrecorded_results"`
	// RepeatedCourses counts courses registered more than once (retake or improvement); recognitions are not attempts.
	RepeatedCourses int `json:"repeated_courses"`
}

// CourseRegistrationTerms lists a student's registered terms, newest first.
func (s *Service) CourseRegistrationTerms(ctx context.Context, studentCode string) (StudentRegistrationTerms, error) {
	result := StudentRegistrationTerms{Terms: []CourseRegistrationTermSummary{}, NotPassed: []NotPassedCourse{}}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	student, err := q.GetStudent(ctx, strings.TrimSpace(studentCode))
	if err != nil {
		return result, err
	}
	p := profile(student, false)
	result.StudentID, result.Name, result.ClassCode, result.ProgramCode = p.StudentID, p.Name, p.ClassCode, p.ProgramCode
	rows, err := q.StudentCourseRegistrations(ctx, student.ID)
	if err != nil {
		return result, err
	}
	finalized, err := finalizedTerms(ctx, q)
	if err != nil {
		return result, err
	}
	for n := range rows {
		awaitOpenResult(&rows[n].StudentCourseRegistration, finalized)
	}
	scope, err := loadRecordScope(ctx, q)
	if err != nil {
		return result, err
	}
	recognitions, err := loadRecognitionAttempts(ctx, q, student.ID)
	if err != nil {
		return result, err
	}
	terms := scope.visibleTerms(rows)
	plans := map[string]curriculum.TermPlan{}
	documents := []curriculum.Document{}
	for n := len(terms) - 1; n >= 0; n-- {
		comparison, err := compareStudentTerm(ctx, q, student.StudentID, rows, recognitions, terms[n].AcademicTermID, plans)
		if err != nil {
			return result, err
		}
		documents = append(documents, plans[comparison.StudyProgramCode+"|"+strconv.FormatInt(terms[n].AcademicTermID, 10)].Document)
		summary := CourseRegistrationTermSummary{StudentID: p.StudentID, Name: p.Name, AcademicTermID: terms[n].AcademicTermID, YearStudy: terms[n].YearStudy, TermCode: terms[n].TermCode, StudyProgramCode: comparison.StudyProgramCode, AccumulatingCredits: comparison.Credits.Accumulating, NonAccumulatingCredits: comparison.Credits.NonAccumulating, Comparison: summarizeComparison(comparison)}
		for _, item := range comparison.Items {
			summary.AcademicYearID, summary.ClassCode = item.AcademicYearID, item.ClassCode
			if item.IsCivicActivity {
				summary.CivicActivities++
				continue
			}
			summary.CourseCount++
			switch item.ResultStatus {
			case ResultPending:
				summary.WithoutScore++
			case ResultFailed, ResultAbsent, ResultNoResult:
				summary.NotPassed++
			}
		}
		result.Terms = append(result.Terms, summary)
	}
	views := append([]CourseRegistration{}, recognitions...)
	for _, row := range rows {
		if !scope.visible(row.StudentCourseRegistration) {
			continue
		}
		views = append(views, courseRegistrationView(row.StudentCourseRegistration, row.YearStudy, row.TermCode, row.ClassCode))
		if row.StudentCourseRegistration.ResultStatus == ResultUnrecorded {
			result.UnrecordedResults++
		}
	}
	for _, attempts := range courseAttempts(views[len(recognitions):]) {
		if len(attempts) > 1 {
			result.RepeatedCourses++
		}
	}
	result.NotPassed = NotPassedCourses(views, documents)
	return result, tx.Commit(ctx)
}
