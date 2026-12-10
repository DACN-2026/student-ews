package students

import (
	"context"
	"errors"
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/academicwarning"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// StatisticsParams scopes a statistics report (SPEC 12 §2). Only the term is required.
type StatisticsParams struct {
	AcademicTermID   int64
	CohortID         int64
	StudentClassID   int64
	SpecializationID int64
	// ProgramCode keeps the students of one study program code (StudyProgramID), when set.
	ProgramCode string
	// classHistory reads a class already found in the account's scope at a later term, so the
	// history of its students counts in every term (SPEC 13 §4.4, SPEC 15 §3).
	classHistory bool
}

// StatisticsBucket is a set of distinct students; Metric opens its list.
type StatisticsBucket struct {
	Key      string `json:"key"`
	Label    string `json:"label"`
	Metric   string `json:"metric"`
	Students int    `json:"students"`
}

type StatisticsSources struct {
	Students            pgtype.Timestamptz `json:"students"`
	CourseRegistrations pgtype.Timestamptz `json:"course_registrations"`
	TermResults         pgtype.Timestamptz `json:"term_results"`
	ConductScores       pgtype.Timestamptz `json:"conduct_scores"`
	StudentDecisions    pgtype.Timestamptz `json:"student_decisions"`
	WarningRun          pgtype.Timestamptz `json:"warning_run"`
}

type StatisticsEnrollment struct {
	Total           StatisticsBucket   `json:"total"`
	Active          StatisticsBucket   `json:"active"`
	Inactive        StatisticsBucket   `json:"inactive"`
	Statuses        []StatisticsBucket `json:"statuses"`
	Specializations []StatisticsBucket `json:"specializations"`
}

type StatisticsAcademic struct {
	WithResult            int                `json:"with_result"`
	AverageTermGPA4       *float64           `json:"average_term_gpa_4"`
	AverageCumulativeGPA4 *float64           `json:"average_cumulative_gpa_4"`
	Classifications       []StatisticsBucket `json:"classifications"`
	// TermGPABands and CumulativeGPABands place the GPAs on the 4-point thresholds, CreditBands the
	// accumulated credits on the year milestones (SPEC 14 §4.4–4.5).
	TermGPABands       []StatisticsBucket `json:"term_gpa_bands"`
	CumulativeGPABands []StatisticsBucket `json:"cumulative_gpa_bands"`
	CreditBands        []StatisticsBucket `json:"credit_bands"`
}

type StatisticsConduct struct {
	WithScore    int                `json:"with_score"`
	AverageScore *float64           `json:"average_score"`
	Ranks        []StatisticsBucket `json:"ranks"`
}

type UnfinishedCourse struct {
	CourseCode string `json:"course_code"`
	CourseName string `json:"course_name"`
	Metric     string `json:"metric"`
	Students   int    `json:"students"`
	Failed     int    `json:"failed"`
	Absent     int    `json:"absent"`
	NoResult   int    `json:"no_result"`
}

type StatisticsRegistration struct {
	RegisteredCredits float64            `json:"registered_credits"`
	PassedCredits     float64            `json:"passed_credits"`
	UnfinishedCredits float64            `json:"unfinished_credits"`
	Statuses          []StatisticsBucket `json:"statuses"`
	TopUnfinished     []UnfinishedCourse `json:"top_unfinished"`
}

type StatisticsWarningRun struct {
	ID              int64              `json:"id"`
	CreatedAt       pgtype.Timestamptz `json:"created_at"`
	CriteriaSetCode string             `json:"criteria_set_code"`
	CriteriaSetName string             `json:"criteria_set_name"`
	// ScoresFinalized is false for an early screening of a term not finalized: the score criteria
	// are not evaluated (SPEC 09 §5).
	ScoresFinalized bool `json:"scores_finalized"`
}

// StatisticsWarningCriterion counts the students a criterion puts at the violated and at-risk levels.
type StatisticsWarningCriterion struct {
	Type     string           `json:"criterion_type"`
	Label    string           `json:"label"`
	Violated StatisticsBucket `json:"violated"`
	AtRisk   StatisticsBucket `json:"at_risk"`
	// Levels count the students the criterion puts at each level, highest first (4 → 1).
	Levels []StatisticsBucket `json:"levels"`
}

type StatisticsWarning struct {
	Run *StatisticsWarningRun `json:"run"`
	// Levels are the students of the term per warning level, highest first (SPEC 09 §3).
	Levels []StatisticsBucket `json:"levels"`
	// Reviews count the students at the at-risk level or above.
	Reviews          []StatisticsBucket `json:"reviews"`
	OfficialWarnings StatisticsBucket   `json:"official_warnings"`
	// Criteria are the criterion types in catalog order; a student counts under every criterion it reaches.
	Criteria []StatisticsWarningCriterion `json:"criteria"`
	// Decisions compare the violated level with the official warning decisions of the term.
	Decisions []StatisticsBucket `json:"decisions"`
}

// ClassStatistics is one row of the per-class breakdown; counts are among active students.
type ClassStatistics struct {
	StudentClassID int64    `json:"student_class_id"`
	ClassCode      string   `json:"class_code"`
	Total          int      `json:"total"`
	Active         int      `json:"active"`
	WithResult     int      `json:"with_result"`
	AverageTermGPA *float64 `json:"average_term_gpa_4"`
	AverageConduct *float64 `json:"average_conduct_score"`
	NotRegistered  int      `json:"not_registered"`
	Unfinished     int      `json:"unfinished"`
	// Violation and AtRisk count the two top warning levels, one bar each of the warning chart.
	Violation int `json:"violation"`
	AtRisk    int `json:"at_risk"`
}

// StatisticsScope names the term and filters a report was made for.
type StatisticsScope struct {
	AcademicTermID     int64     `json:"academic_term_id"`
	YearStudy          string    `json:"year_study"`
	TermCode           string    `json:"term_code"`
	CohortID           int64     `json:"cohort_id"`
	CohortCode         string    `json:"cohort_code"`
	StudentClassID     int64     `json:"student_class_id"`
	ClassCode          string    `json:"class_code"`
	SpecializationID   int64     `json:"specialization_id"`
	SpecializationCode string    `json:"specialization_code"`
	ProgramCode        string    `json:"program_code"`
	GeneratedAt        time.Time `json:"generated_at"`
}

type StatisticsReport struct {
	StatisticsScope
	// ScoresFinalized is false while the term's scores are not finalized: scores, term summaries and
	// unfinished courses are left out, registrations still count (SPEC 08 §6).
	ScoresFinalized bool `json:"scores_finalized"`
	// LatestFinalizedTerm is where scores can be read; nil when no term is finalized.
	LatestFinalizedTerm *TermRef               `json:"latest_finalized_term"`
	Sources             StatisticsSources      `json:"sources"`
	Enrollment          StatisticsEnrollment   `json:"enrollment"`
	Academic            StatisticsAcademic     `json:"academic"`
	Conduct             StatisticsConduct      `json:"conduct"`
	Registration        StatisticsRegistration `json:"registration"`
	Warning             StatisticsWarning      `json:"warning"`
	DataIssues          []StatisticsBucket     `json:"data_issues"`
	ByClass             []ClassStatistics      `json:"by_class"`
}

// StatisticsStudent is one student of a metric list.
type StatisticsStudent struct {
	StudentID          string   `json:"student_id"`
	Name               string   `json:"name"`
	ClassCode          string   `json:"class_code"`
	SpecializationCode string   `json:"specialization_code"`
	Active             bool     `json:"active"`
	Status             string   `json:"status"`
	Classification     string   `json:"classification"`
	TermGPA4           *float64 `json:"term_gpa_4"`
	CumulativeGPA4     *float64 `json:"cumulative_gpa_4"`
	ConductScore       *float64 `json:"conduct_score"`
	RegisteredCredits  float64  `json:"registered_credits"`
	UnfinishedCredits  float64  `json:"unfinished_credits"`
	WarningLevel       *int16   `json:"warning_level"`
	Detail             string   `json:"detail"`
	// WarningCriteria name why the student is at the level, as "<criterion type>:<level>".
	WarningCriteria []string `json:"warning_criteria"`
}

type StatisticsStudentList struct {
	Metric string              `json:"metric"`
	Items  []StatisticsStudent `json:"items"`
}

// Conduct ranks follow the regulation thresholds; used only for statistics, never stored (SPEC 12 §4.3).
var conductRanks = []struct {
	Key, Label string
	Min        float64
}{{"EXCELLENT", "Xuất sắc", 90}, {"GOOD", "Tốt", 80}, {"FAIR", "Khá", 65}, {"AVERAGE", "Trung bình", 50}, {"WEAK", "Yếu", 35}, {"POOR", "Kém", math.Inf(-1)}}

// statisticsBand is one band of a value; a value belongs to the band with the highest minimum it reaches.
type statisticsBand struct {
	Key, Label string
	Min        float64
}

// GPA bands on the 4-point scale as the faculty reads them (SPEC 14 §4.4).
var gpaBands = []statisticsBand{{"EXCELLENT", "Xuất sắc", 3.6}, {"GOOD", "Giỏi", 3.2}, {"FAIR", "Khá", 2.5}, {"AVERAGE", "Trung bình", 2.0}, {"WEAK", "Yếu", 1.0}, {"POOR", "Kém", math.Inf(-1)}}

// Accumulated credit bands on the year milestones 35/70/105 of SPEC 09 (SPEC 14 §4.5).
var creditBands = []statisticsBand{{"Y1", "Năm nhất (dưới 35 TC)", math.Inf(-1)}, {"Y2", "Năm hai (35–69 TC)", 35}, {"Y3", "Năm ba (70–104 TC)", 70}, {"Y4", "Năm tư (từ 105 TC)", 105}}

// bandOf names the band of a value, or statisticsNone without a value.
func bandOf(value *float64, bands []statisticsBand) string {
	if value == nil {
		return statisticsNone
	}
	key, reached := statisticsNone, math.Inf(-1)
	for _, band := range bands {
		if *value >= band.Min && (key == statisticsNone || band.Min > reached) {
			key, reached = band.Key, band.Min
		}
	}
	return key
}

func conductRank(score float64) string {
	for _, rank := range conductRanks {
		if score >= rank.Min {
			return rank.Key
		}
	}
	return "POOR"
}

var standardClassifications = []string{"Xuất sắc", "Giỏi", "Khá", "Trung bình", "Yếu", "Kém"}

var registrationStatuses = []struct{ Key, Label string }{{"NOT_REGISTERED", "Chưa có đăng ký"}, {"UNFINISHED", "Có học phần chưa đạt"}, {"PENDING", "Đang học / chờ kết quả"}, {"COMPLETED", "Đạt tất cả"}}

// warningLevels lists the level buckets highest first, then students without a level or result.
var warningLevels = func() []struct{ Key, Label string } {
	levels := []struct{ Key, Label string }{}
	for l := academicwarning.MaxLevel; l >= 0; l-- {
		levels = append(levels, struct{ Key, Label string }{strconv.Itoa(l), academicwarning.LevelLabels[l]})
	}
	return append(levels, struct{ Key, Label string }{"NONE", "Chưa đủ dữ liệu"}, struct{ Key, Label string }{"NOT_EVALUATED", "Chưa đánh giá"})
}()

func atRisk(r db.StudentsForStatisticsRow) bool {
	return r.WarningLevel.Valid && r.WarningLevel.Int16 >= academicwarning.AtRiskLevel
}

var warningReviews = []struct{ Key, Label string }{{"PENDING", "Chờ xem xét"}, {"CONFIRMED", "Đã xác nhận"}, {"DISMISSED", "Đã bỏ qua"}}

var warningDecisions = []struct{ Key, Label string }{
	{"VIOLATED_DECIDED", "Mức Vi phạm, có quyết định"}, {"VIOLATED_UNDECIDED", "Mức Vi phạm, chưa có quyết định"},
	{"DECIDED_BELOW", "Có quyết định, dưới mức Vi phạm"}, {"DECIDED_NOT_EVALUATED", "Có quyết định, chưa được đánh giá"},
}

var dataIssues = []struct{ Key, Label string }{{"NO_TERM_RESULT", "Đã có điểm học phần, chưa có kết quả học kỳ"}, {"NO_CONDUCT_SCORE", "Có đăng ký, chưa có điểm rèn luyện"}, {"UNRECORDED", "Lượt học cần nhập lại kết quả"}, {"MISSING_SCORE", "Lượt đạt/rớt chưa có điểm"}, {"NO_PROGRAM", "Chưa có mã CTĐT"}}

var unfinishedLabels = map[string]string{"FAILED": "Không đạt", "ABSENT": "Vắng thi", "NO_RESULT": "Không có kết quả"}

// statisticsNone keys the bucket of students without a value (specialization, result, score).
const statisticsNone = "NONE"

// statisticsEntry is one student of the population with the metrics it belongs to and their details.
type statisticsEntry struct {
	row            db.StudentsForStatisticsRow
	profile        Profile
	active         bool
	specialization string
	metrics        map[string]string
}

func (e statisticsEntry) student(detail string) StatisticsStudent {
	item := StatisticsStudent{StudentID: e.profile.StudentID, Name: e.profile.Name, ClassCode: e.row.ClassCode, Active: e.active, Status: e.profile.Status, Classification: e.row.Classification, TermGPA4: numberValue(numericText(e.row.TermGpa4)), CumulativeGPA4: numberValue(numericText(e.row.CumulativeGpa4)), ConductScore: numberValue(numericText(e.row.ConductScore)), RegisteredCredits: e.row.RegisteredCredits, UnfinishedCredits: e.row.UnfinishedCredits, Detail: detail, WarningCriteria: append([]string{}, e.row.WarningCriteria...)}
	if e.row.WarningLevel.Valid {
		item.WarningLevel = &e.row.WarningLevel.Int16
	}
	if e.specialization != statisticsNone {
		item.SpecializationCode = e.specialization
	}
	return item
}

// specializationOf resolves the program code to the specialization of its published applied
// curriculum, else to a specialization code that ends the program code (CQ23CT-PM → PM).
func specializationOf(programCode string, applied map[string]string, codes map[string]bool) string {
	if code, ok := applied[programCode]; ok && code != "" {
		return code
	}
	if i := strings.LastIndex(programCode, "-"); i >= 0 && codes[programCode[i+1:]] {
		return programCode[i+1:]
	}
	return statisticsNone
}

// classifyStatistics lists the metrics of one student with their details (SPEC 12 §4).
func classifyStatistics(e *statisticsEntry, conductImported, warningRun, scoresFinalized bool) {
	r := e.row
	add := func(metric, detail string) { e.metrics[metric] = detail }
	add("enrollment:all", "")
	add("status:"+e.profile.Status, "")
	if !e.active {
		add("enrollment:inactive", "")
		return
	}
	add("enrollment:active", "")
	add("specialization:"+e.specialization, "")
	classification := strings.TrimSpace(r.Classification)
	if !r.HasTermResult || classification == "" {
		classification = statisticsNone
	}
	add("classification:"+classification, "")
	add("term_gpa:"+bandOf(numberValue(numericText(r.TermGpa4)), gpaBands), "")
	add("cumulative_gpa:"+bandOf(numberValue(numericText(r.CumulativeGpa4)), gpaBands), "")
	add("credits:"+bandOf(numberValue(numericText(r.CumulativePassedCredits)), creditBands), "")
	if score := numberValue(numericText(r.ConductScore)); score != nil {
		add("conduct:"+conductRank(*score), "")
	} else {
		add("conduct:NONE", "")
	}
	switch {
	case r.RegistrationCount == 0:
		add("registration:NOT_REGISTERED", "")
	case !scoresFinalized:
		add("registration:PENDING", fmt.Sprintf("%d lượt, kỳ chưa chốt điểm", r.RegistrationCount))
	case r.UnfinishedCount > 0:
		add("registration:UNFINISHED", fmt.Sprintf("%d học phần, %g TC", r.UnfinishedCount, r.UnfinishedCredits))
	case r.PendingCount+r.UnrecordedCount > 0:
		add("registration:PENDING", fmt.Sprintf("%d lượt", r.PendingCount+r.UnrecordedCount))
	default:
		add("registration:COMPLETED", fmt.Sprintf("%g TC", r.PassedCredits))
	}
	if warningRun {
		switch {
		case !r.WarningEvaluated:
			add("warning:NOT_EVALUATED", "")
		case !r.WarningLevel.Valid:
			add("warning:NONE", "")
		default:
			add("warning:"+strconv.Itoa(int(r.WarningLevel.Int16)), "")
			if atRisk(r) {
				add("review:"+r.WarningReviewStatus, "")
			}
			for _, criterion := range r.WarningCriteria {
				add("warning_criterion:"+criterion, "")
			}
		}
		violated := r.WarningLevel.Valid && r.WarningLevel.Int16 == academicwarning.MaxLevel
		switch {
		case r.HasOfficialWarning && !r.WarningEvaluated:
			add("warning_decision:DECIDED_NOT_EVALUATED", "")
		case violated && r.HasOfficialWarning:
			add("warning_decision:VIOLATED_DECIDED", "")
		case violated:
			add("warning_decision:VIOLATED_UNDECIDED", "")
		case r.HasOfficialWarning:
			add("warning_decision:DECIDED_BELOW", "")
		}
	}
	if r.HasOfficialWarning {
		add("official_warning", "")
	}
	if scoresFinalized && r.RegistrationCount > 0 && r.PendingCount+r.UnrecordedCount == 0 && !r.HasTermResult {
		add("issue:NO_TERM_RESULT", "")
	}
	if conductImported && r.RegistrationCount > 0 && numberValue(numericText(r.ConductScore)) == nil {
		add("issue:NO_CONDUCT_SCORE", "")
	}
	if r.UnrecordedCount > 0 {
		add("issue:UNRECORDED", fmt.Sprintf("%d lượt", r.UnrecordedCount))
	}
	if r.MissingScoreCount > 0 {
		add("issue:MISSING_SCORE", fmt.Sprintf("%d lượt", r.MissingScoreCount))
	}
	if e.profile.ProgramCode == "" {
		add("issue:NO_PROGRAM", "")
	}
}

func average(values []float64) *float64 {
	if len(values) == 0 {
		return nil
	}
	sum := 0.0
	for _, v := range values {
		sum += v
	}
	result := math.Round(sum/float64(len(values))*100) / 100
	return &result
}

// resolvedScope is a validated scope with what its queries and specialization matching need.
type resolvedScope struct {
	StatisticsScope
	classID, cohortID      pgtype.Int8
	specializationCodes    map[string]bool
	specializationNames    map[string]string
	appliedSpecializations map[string]string
}

func (r resolvedScope) specializationOf(programCode string) string {
	return specializationOf(programCode, r.appliedSpecializations, r.specializationCodes)
}

// inScope keeps the students of the selected specialization and study program, when selected.
func (r resolvedScope) inScope(programCode, specialization string) bool {
	return (r.SpecializationCode == "" || specialization == r.SpecializationCode) && (r.ProgramCode == "" || programCode == r.ProgramCode)
}

func resolveStatisticsScope(ctx context.Context, q *db.Queries, params StatisticsParams) (resolvedScope, error) {
	result := resolvedScope{StatisticsScope: StatisticsScope{AcademicTermID: params.AcademicTermID, CohortID: params.CohortID, StudentClassID: params.StudentClassID, SpecializationID: params.SpecializationID, ProgramCode: strings.TrimSpace(params.ProgramCode), GeneratedAt: time.Now().UTC()}, specializationCodes: map[string]bool{}, specializationNames: map[string]string{}, appliedSpecializations: map[string]string{}}
	term, err := q.AcademicWarningTerm(ctx, params.AcademicTermID)
	if errors.Is(err, pgx.ErrNoRows) {
		return result, invalid("Không tìm thấy học kỳ.")
	}
	if err != nil {
		return result, err
	}
	result.YearStudy, result.TermCode = term.YearCode, term.TermCode
	if params.StudentClassID > 0 {
		result.classID = pgtype.Int8{Int64: params.StudentClassID, Valid: true}
		if result.ClassCode, err = q.StudentClassCode(ctx, params.StudentClassID); errors.Is(err, pgx.ErrNoRows) {
			return result, invalid("Không tìm thấy lớp.")
		} else if err != nil {
			return result, err
		}
	}
	if params.CohortID > 0 {
		result.cohortID = pgtype.Int8{Int64: params.CohortID, Valid: true}
		if result.CohortCode, err = q.CohortCode(ctx, params.CohortID); errors.Is(err, pgx.ErrNoRows) {
			return result, invalid("Không tìm thấy khóa.")
		} else if err != nil {
			return result, err
		}
	}
	specializations, err := q.SpecializationsForStatistics(ctx)
	if err != nil {
		return result, err
	}
	for _, row := range specializations {
		result.specializationCodes[row.Code.String], result.specializationNames[row.Code.String] = true, row.Name
		if row.ID == params.SpecializationID {
			result.SpecializationCode = row.Code.String
		}
	}
	if params.SpecializationID > 0 && result.SpecializationCode == "" {
		return result, invalid("Không tìm thấy chuyên ngành.")
	}
	applied, err := q.PublishedAppliedSpecializations(ctx)
	if err != nil {
		return result, err
	}
	for _, row := range applied {
		result.appliedSpecializations[row.Code] = row.SpecializationCode
	}
	return result, nil
}

// loadStatistics validates the scope and classifies every student of its population.
func (s *Service) loadStatistics(ctx context.Context, params StatisticsParams) (StatisticsReport, []statisticsEntry, map[string]*UnfinishedCourse, map[string]string, error) {
	result := StatisticsReport{DataIssues: []StatisticsBucket{}, ByClass: []ClassStatistics{}}
	if params.AcademicTermID < 1 {
		return result, nil, nil, nil, invalid("Chọn học kỳ báo cáo.")
	}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return result, nil, nil, nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	scope, err := resolveStatisticsScope(ctx, q, params)
	result.StatisticsScope = scope.StatisticsScope
	if err != nil {
		return result, nil, nil, nil, err
	}
	run, err := q.LatestAcademicWarningRunForTerm(ctx, params.AcademicTermID)
	if err == nil {
		result.Warning.Run = &StatisticsWarningRun{run.ID, run.CreatedAt, run.CriteriaSetCode, run.CriteriaSetName, run.ScoresFinalized}
		result.Sources.WarningRun = run.CreatedAt
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return result, nil, nil, nil, err
	}
	times, err := q.StatisticsSourceTimes(ctx, params.AcademicTermID)
	if err != nil {
		return result, nil, nil, nil, err
	}
	result.Sources.Students, result.Sources.CourseRegistrations, result.Sources.TermResults, result.Sources.ConductScores, result.Sources.StudentDecisions = times.Students, times.CourseRegistrations, times.TermResults, times.ConductScores, times.StudentDecisions
	term, err := q.TermScoreFinalization(ctx, params.AcademicTermID)
	if err != nil {
		return result, nil, nil, nil, err
	}
	result.ScoresFinalized = term.ScoresFinalizedAt.Valid
	if result.LatestFinalizedTerm, err = latestFinalizedTerm(ctx, q); err != nil {
		return result, nil, nil, nil, err
	}
	scopeAccount := auth.ScopeAccountID(ctx)
	if params.classHistory {
		scopeAccount = pgtype.Int2{}
	}
	rows, err := q.StudentsForStatistics(ctx, db.StudentsForStatisticsParams{ScopeAccountID: scopeAccount, AcademicTermID: params.AcademicTermID, StudentClassID: scope.classID, CohortID: scope.cohortID})
	if err != nil {
		return result, nil, nil, nil, err
	}
	// Results of a term not finalized are partial: no course is listed as unfinished yet.
	unfinished := []db.UnfinishedCoursesForStatisticsRow{}
	if result.ScoresFinalized {
		unfinished, err = q.UnfinishedCoursesForStatistics(ctx, db.UnfinishedCoursesForStatisticsParams{ScopeAccountID: scopeAccount, AcademicTermID: params.AcademicTermID, StudentClassID: scope.classID, CohortID: scope.cohortID})
		if err != nil {
			return result, nil, nil, nil, err
		}
	}
	entries := []statisticsEntry{}
	index := map[int64]int{}
	for _, row := range rows {
		p := profile(row.Student, false)
		entry := statisticsEntry{row: row, profile: p, active: p.IsInClass && p.StatusCode == "1", specialization: scope.specializationOf(p.ProgramCode), metrics: map[string]string{}}
		if !scope.inScope(p.ProgramCode, entry.specialization) {
			continue
		}
		classifyStatistics(&entry, times.ConductScores.Valid, result.Warning.Run != nil, result.ScoresFinalized)
		index[row.Student.ID] = len(entries)
		entries = append(entries, entry)
	}
	courses := map[string]*UnfinishedCourse{}
	for _, row := range unfinished {
		i, ok := index[row.StudentID]
		if !ok || !entries[i].active {
			continue
		}
		course := courses[row.CourseCode]
		if course == nil {
			course = &UnfinishedCourse{CourseCode: row.CourseCode, CourseName: cleanCourseName(row.CourseName), Metric: "course:" + row.CourseCode}
			courses[row.CourseCode] = course
		}
		if _, counted := entries[i].metrics[course.Metric]; counted {
			continue
		}
		entries[i].metrics[course.Metric] = unfinishedLabels[row.ResultStatus]
		course.Students++
		switch row.ResultStatus {
		case "FAILED":
			course.Failed++
		case "ABSENT":
			course.Absent++
		default:
			course.NoResult++
		}
	}
	return result, entries, courses, scope.specializationNames, tx.Commit(ctx)
}

// StatisticsProgram is a study program code with how many students carry it.
type StatisticsProgram struct {
	Code     string `json:"code"`
	Students int    `json:"students"`
}

// StatisticsPrograms lists the study program codes of the students the account sees, the options
// of the program filter (SPEC 14 §4.2).
func (s *Service) StatisticsPrograms(ctx context.Context) ([]StatisticsProgram, error) {
	rows, err := s.q.StatisticsProgramCodes(ctx, auth.ScopeAccountID(ctx))
	if err != nil {
		return nil, err
	}
	result := make([]StatisticsProgram, 0, len(rows))
	for _, row := range rows {
		result = append(result, StatisticsProgram{row.Code, int(row.Students)})
	}
	return result, nil
}

// StatisticsReport aggregates a term and scope into distinct-student metrics (SPEC 12).
func (s *Service) StatisticsReport(ctx context.Context, params StatisticsParams) (StatisticsReport, error) {
	result, entries, courses, names, err := s.loadStatistics(ctx, params)
	if err != nil {
		return result, err
	}
	buildStatistics(&result, entries, courses, names)
	return result, nil
}

func buildStatistics(result *StatisticsReport, entries []statisticsEntry, courses map[string]*UnfinishedCourse, specializationNames map[string]string) {
	counts := map[string]int{}
	for _, e := range entries {
		for metric := range e.metrics {
			counts[metric]++
		}
	}
	bucket := func(metric, key, label string) StatisticsBucket {
		return StatisticsBucket{Key: key, Label: label, Metric: metric, Students: counts[metric]}
	}
	// Buckets of a prefix that are not in the fixed list, sorted by label.
	extra := func(prefix string, known map[string]bool) []StatisticsBucket {
		items := []StatisticsBucket{}
		for metric := range counts {
			key, ok := strings.CutPrefix(metric, prefix)
			if ok && !known[key] {
				items = append(items, bucket(metric, key, key))
			}
		}
		sort.Slice(items, func(a, b int) bool { return items[a].Label < items[b].Label })
		return items
	}
	e := &result.Enrollment
	e.Total, e.Active, e.Inactive = bucket("enrollment:all", "ALL", "Tổng sinh viên"), bucket("enrollment:active", "ACTIVE", "Hiện còn học"), bucket("enrollment:inactive", "INACTIVE", "Không còn học")
	e.Statuses = extra("status:", nil)
	e.Specializations = extra("specialization:", map[string]bool{statisticsNone: true})
	for i, b := range e.Specializations {
		if name := specializationNames[b.Key]; name != "" {
			e.Specializations[i].Label = name
		}
	}
	e.Specializations = append(e.Specializations, bucket("specialization:"+statisticsNone, statisticsNone, "Chưa phân chuyên ngành"))

	known := map[string]bool{statisticsNone: true}
	result.Academic.Classifications = []StatisticsBucket{}
	for _, label := range standardClassifications {
		known[label] = true
		result.Academic.Classifications = append(result.Academic.Classifications, bucket("classification:"+label, label, label))
	}
	result.Academic.Classifications = append(result.Academic.Classifications, extra("classification:", known)...)
	result.Academic.Classifications = append(result.Academic.Classifications, bucket("classification:"+statisticsNone, statisticsNone, "Chưa có kết quả"))
	bands := func(prefix string, list []statisticsBand, none string) []StatisticsBucket {
		items := []StatisticsBucket{}
		for _, band := range list {
			items = append(items, bucket(prefix+band.Key, band.Key, band.Label))
		}
		return append(items, bucket(prefix+statisticsNone, statisticsNone, none))
	}
	result.Academic.TermGPABands = bands("term_gpa:", gpaBands, "Chưa có GPA học kỳ")
	result.Academic.CumulativeGPABands = bands("cumulative_gpa:", gpaBands, "Chưa có GPA tích lũy")
	result.Academic.CreditBands = bands("credits:", creditBands, "Chưa có TC tích lũy")

	result.Conduct.Ranks = []StatisticsBucket{}
	for _, rank := range conductRanks {
		result.Conduct.Ranks = append(result.Conduct.Ranks, bucket("conduct:"+rank.Key, rank.Key, rank.Label))
	}
	result.Conduct.Ranks = append(result.Conduct.Ranks, bucket("conduct:NONE", "NONE", "Chưa có điểm"))

	result.Registration.Statuses = []StatisticsBucket{}
	for _, status := range registrationStatuses {
		result.Registration.Statuses = append(result.Registration.Statuses, bucket("registration:"+status.Key, status.Key, status.Label))
	}
	result.Warning.Levels, result.Warning.Reviews = []StatisticsBucket{}, []StatisticsBucket{}
	result.Warning.Criteria, result.Warning.Decisions = []StatisticsWarningCriterion{}, []StatisticsBucket{}
	if result.Warning.Run != nil {
		for _, c := range academicwarning.CriterionTypes {
			level := func(l int) StatisticsBucket {
				key := c.Type + ":" + strconv.Itoa(l)
				return bucket("warning_criterion:"+key, key, c.Name+": "+academicwarning.LevelLabels[l])
			}
			levels := []StatisticsBucket{}
			for l := academicwarning.MaxLevel; l >= 1; l-- {
				levels = append(levels, level(l))
			}
			result.Warning.Criteria = append(result.Warning.Criteria, StatisticsWarningCriterion{c.Type, c.Name, level(academicwarning.MaxLevel), level(academicwarning.AtRiskLevel), levels})
		}
		for _, decision := range warningDecisions {
			result.Warning.Decisions = append(result.Warning.Decisions, bucket("warning_decision:"+decision.Key, decision.Key, decision.Label))
		}
		for _, level := range warningLevels {
			result.Warning.Levels = append(result.Warning.Levels, bucket("warning:"+level.Key, level.Key, level.Label))
		}
		for _, review := range warningReviews {
			result.Warning.Reviews = append(result.Warning.Reviews, bucket("review:"+review.Key, review.Key, review.Label))
		}
	}
	result.Warning.OfficialWarnings = bucket("official_warning", "OFFICIAL", "Có quyết định cảnh báo học vụ")
	for _, issue := range dataIssues {
		result.DataIssues = append(result.DataIssues, bucket("issue:"+issue.Key, issue.Key, issue.Label))
	}

	var termGPAs, cumulativeGPAs, conductScores []float64
	classes := map[string]*ClassStatistics{}
	classValues := map[string]*struct{ gpa, conduct []float64 }{}
	for _, entry := range entries {
		r := entry.row
		class := classes[r.ClassCode]
		if class == nil {
			class = &ClassStatistics{StudentClassID: r.Student.StudentClassID.Int64, ClassCode: r.ClassCode}
			classes[r.ClassCode] = class
			classValues[r.ClassCode] = &struct{ gpa, conduct []float64 }{}
		}
		class.Total++
		if !entry.active {
			continue
		}
		class.Active++
		values := classValues[r.ClassCode]
		if r.HasTermResult {
			result.Academic.WithResult++
			class.WithResult++
		}
		if v := numberValue(numericText(r.TermGpa4)); v != nil {
			termGPAs = append(termGPAs, *v)
			values.gpa = append(values.gpa, *v)
		}
		if v := numberValue(numericText(r.CumulativeGpa4)); v != nil {
			cumulativeGPAs = append(cumulativeGPAs, *v)
		}
		if v := numberValue(numericText(r.ConductScore)); v != nil {
			result.Conduct.WithScore++
			conductScores = append(conductScores, *v)
			values.conduct = append(values.conduct, *v)
		}
		result.Registration.RegisteredCredits += r.RegisteredCredits
		if result.ScoresFinalized {
			result.Registration.PassedCredits += r.PassedCredits
			result.Registration.UnfinishedCredits += r.UnfinishedCredits
		}
		if _, ok := entry.metrics["registration:NOT_REGISTERED"]; ok {
			class.NotRegistered++
		}
		if _, ok := entry.metrics["registration:UNFINISHED"]; ok {
			class.Unfinished++
		}
		if _, ok := entry.metrics["warning:"+strconv.Itoa(academicwarning.MaxLevel)]; ok {
			class.Violation++
		}
		if _, ok := entry.metrics["warning:"+strconv.Itoa(academicwarning.AtRiskLevel)]; ok {
			class.AtRisk++
		}
	}
	result.Academic.AverageTermGPA4, result.Academic.AverageCumulativeGPA4 = average(termGPAs), average(cumulativeGPAs)
	result.Conduct.AverageScore = average(conductScores)
	for code, class := range classes {
		class.AverageTermGPA, class.AverageConduct = average(classValues[code].gpa), average(classValues[code].conduct)
		result.ByClass = append(result.ByClass, *class)
	}
	sort.Slice(result.ByClass, func(a, b int) bool { return result.ByClass[a].ClassCode < result.ByClass[b].ClassCode })

	result.Registration.TopUnfinished = []UnfinishedCourse{}
	for _, course := range courses {
		result.Registration.TopUnfinished = append(result.Registration.TopUnfinished, *course)
	}
	sort.Slice(result.Registration.TopUnfinished, func(a, b int) bool {
		x, y := result.Registration.TopUnfinished[a], result.Registration.TopUnfinished[b]
		if x.Students != y.Students {
			return x.Students > y.Students
		}
		return x.CourseCode < y.CourseCode
	})
	if len(result.Registration.TopUnfinished) > 10 {
		result.Registration.TopUnfinished = result.Registration.TopUnfinished[:10]
	}
}

var statisticsMetricPrefixes = []string{"enrollment:", "status:", "specialization:", "classification:", "term_gpa:", "cumulative_gpa:", "credits:", "conduct:", "registration:", "course:", "warning:", "warning_criterion:", "warning_decision:", "review:", "issue:"}

func validStatisticsMetric(metric string) bool {
	valid := metric == "official_warning"
	for _, prefix := range statisticsMetricPrefixes {
		valid = valid || strings.HasPrefix(metric, prefix) && len(metric) > len(prefix)
	}
	return valid
}

// StatisticsStudents lists the students of one report metric, in the same scope as the report.
func (s *Service) StatisticsStudents(ctx context.Context, params StatisticsParams, metric string) (StatisticsStudentList, error) {
	result := StatisticsStudentList{Metric: metric, Items: []StatisticsStudent{}}
	if !validStatisticsMetric(metric) {
		return result, invalid("Chỉ số báo cáo không hợp lệ.")
	}
	_, entries, _, _, err := s.loadStatistics(ctx, params)
	if err != nil {
		return result, err
	}
	for _, entry := range entries {
		if detail, ok := entry.metrics[metric]; ok {
			result.Items = append(result.Items, entry.student(detail))
		}
	}
	return result, nil
}
