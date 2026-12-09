package students

import (
	"context"
	"fmt"
	"sort"
	"strings"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/academicwarning"
	"github.com/jackc/pgx/v5/pgtype"
)

// ClassDashboardParams selects one class, the term (current term when 0) and how many terms its
// trends cover (none when 0, as the student profile needs no trends) (SPEC 15 §5).
type ClassDashboardParams struct {
	StudentClassID int64
	AcademicTermID int64
	Terms          int
}

// AttentionReason is one reason a student needs the advisor's attention (SPEC 15 §4.1).
type AttentionReason struct {
	Key    string `json:"key"`
	Label  string `json:"label"`
	Detail string `json:"detail"`
}

// Priority groups of the reasons, most urgent first (SPEC 15 §4.2).
const (
	TierUrgent = "URGENT"
	TierRemind = "REMIND"
	TierWatch  = "WATCH"
)

// attentionReasons are listed most severe first; a student shows them in this order. The term each
// reads is the warning term (W), the snapshot term (T) or the result term (R).
var attentionReasons = []struct{ Key, Label, Tier string }{
	{"OFFICIAL_WARNING", "Có quyết định cảnh báo học vụ", TierUrgent},          // W
	{"WARNING", "Mức cảnh báo học tập từ Nguy cơ", TierUrgent},                 // W
	{"NOT_REGISTERED", "Chưa đăng ký học phần", TierUrgent},                    // T
	{"MISSING_MANDATORY", "Thiếu học phần bắt buộc theo kế hoạch", TierRemind}, // T
	{"SHORT_GROUP", "Thiếu tín chỉ nhóm tự chọn", TierRemind},                  // T
	{"OUTSTANDING_DEBT", "Nợ học phần bắt buộc chưa đăng ký lại", TierRemind},  // T
	{"WEAK_ACADEMIC", "GPA tích lũy dưới 2,0", TierRemind},                     // R
	{"WEAK_CONDUCT", "Rèn luyện Yếu/Kém", TierRemind},                          // R
	{"WARNING_ATTENTION", "Mức cảnh báo Chú ý", TierWatch},                     // W
	{"UNFINISHED", "Có học phần chưa đạt", TierWatch},                          // R
}

var reviewLabels = map[string]string{"PENDING": "chờ xem xét", "CONFIRMED": "đã xác nhận", "DISMISSED": "đã bỏ qua"}

type ClassDashboardStudent struct {
	StudentID string `json:"student_id"`
	Name      string `json:"name"`
	// Tier is the most urgent group of the reasons; empty without a reason.
	Tier string `json:"tier"`
	// Results of the result term.
	TermGPA4          *float64 `json:"term_gpa_4"`
	CumulativeGPA4    *float64 `json:"cumulative_gpa_4"`
	CumulativeCredits *float64 `json:"cumulative_credits"`
	ConductScore      *float64 `json:"conduct_score"`
	// Registrations of the snapshot term.
	RegisteredCredits float64 `json:"registered_credits"`
	PlanStatus        string  `json:"plan_status"`
	CurriculumStatus  string  `json:"curriculum_status"`
	// Warning of the warning term.
	WarningLevel  *int16            `json:"warning_level"`
	WarningReview string            `json:"warning_review_status"`
	Reasons       []AttentionReason `json:"reasons"`
}

// ClassDashboard is the advisor's view of one class: the snapshot term, its result and warning terms
// as on the faculty dashboard, and the active students by priority (SPEC 15).
type ClassDashboard struct {
	AcademicYearID int64                        `json:"academic_year_id"`
	Snapshot       StatisticsReport             `json:"snapshot"`
	ResultTerm     *TermRef                     `json:"result_term"`
	Results        *StatisticsReport            `json:"results"`
	WarningTerm    *TermRef                     `json:"warning_term"`
	Warnings       *StatisticsReport            `json:"warnings"`
	Plan           DashboardPlan                `json:"plan"`
	Reasons        DashboardRegistrationReasons `json:"reasons"`
	Curriculum     DashboardCurriculum          `json:"curriculum"`
	Students       []ClassDashboardStudent      `json:"students"`
	Trends         []DashboardTrendPoint        `json:"trends"`
}

func courseCodes[T any](items []T, code func(T) string) string {
	codes := []string{}
	for _, item := range items {
		codes = append(codes, code(item))
	}
	return strings.Join(codes, ", ")
}

// classDashboardStudent lists the reasons of one active student of the snapshot term from its
// entries in the result and warning terms (nil when absent there) and the checks of the term.
func classDashboardStudent(stat statisticsEntry, result, warning *statisticsEntry, plan *StudentRegistrationProgress, progress *curriculumEntry) ClassDashboardStudent {
	item := ClassDashboardStudent{StudentID: stat.profile.StudentID, Name: stat.profile.Name, RegisteredCredits: stat.row.RegisteredCredits, Reasons: []AttentionReason{}}
	found := map[string]string{}
	if warning != nil {
		w := warning.row
		if w.WarningLevel.Valid {
			item.WarningLevel, item.WarningReview = &w.WarningLevel.Int16, w.WarningReviewStatus
		}
		level := func() string { return "mức " + strings.ToLower(academicwarning.LevelLabels[w.WarningLevel.Int16]) }
		if hasMetric(*warning, "official_warning") {
			found["OFFICIAL_WARNING"] = ""
		}
		if atRisk(w) {
			found["WARNING"] = level() + ", " + reviewLabels[w.WarningReviewStatus]
		} else if w.WarningLevel.Valid && w.WarningLevel.Int16 == academicwarning.AtRiskLevel-1 {
			found["WARNING_ATTENTION"] = reviewLabels[w.WarningReviewStatus]
		}
	}
	if result != nil {
		r := result.row
		item.TermGPA4, item.CumulativeGPA4 = numberValue(numericText(r.TermGpa4)), numberValue(numericText(r.CumulativeGpa4))
		item.CumulativeCredits, item.ConductScore = numberValue(numericText(r.CumulativePassedCredits)), numberValue(numericText(r.ConductScore))
		if hasMetric(*result, "cumulative_gpa:WEAK") || hasMetric(*result, "cumulative_gpa:POOR") {
			found["WEAK_ACADEMIC"] = "GPA TL " + strings.ReplaceAll(numericText(r.CumulativeGpa4), ".", ",")
		}
		if hasMetric(*result, "conduct:WEAK") || hasMetric(*result, "conduct:POOR") {
			found["WEAK_CONDUCT"] = fmt.Sprintf("%s điểm", numericText(r.ConductScore))
		}
		if detail, ok := result.metrics["registration:UNFINISHED"]; ok {
			found["UNFINISHED"] = detail
		}
	}
	if plan != nil {
		item.PlanStatus = plan.Status
		// A student without registrations misses the whole plan; the status says so once.
		notRegistered := plan.Status == ProgressNotRegistered
		if notRegistered {
			found["NOT_REGISTERED"] = ""
		}
		if len(plan.MissingMandatory) > 0 && !notRegistered {
			found["MISSING_MANDATORY"] = courseCodes(plan.MissingMandatory, func(c MissingPlanCourse) string { return c.CourseCode })
		}
		if len(plan.ShortGroups) > 0 && !notRegistered {
			found["SHORT_GROUP"] = courseCodes(plan.ShortGroups, func(g ShortSelectionGroup) string {
				return fmt.Sprintf("%s %g/%s TC", g.Code, g.RegisteredCredits, optionalCredits(g.MinimumCredits))
			})
		}
		if len(plan.OutstandingDebts) > 0 {
			found["OUTSTANDING_DEBT"] = courseCodes(plan.OutstandingDebts, func(c NotPassedCourse) string { return c.CourseCode })
		}
	}
	if progress != nil {
		item.CurriculumStatus = progress.item.Status
	}
	for _, reason := range attentionReasons {
		if detail, ok := found[reason.Key]; ok {
			item.Reasons = append(item.Reasons, AttentionReason{Key: reason.Key, Label: reason.Label, Detail: detail})
			if item.Tier == "" {
				item.Tier = reason.Tier
			}
		}
	}
	return item
}

func hasMetric(e statisticsEntry, metric string) bool {
	_, ok := e.metrics[metric]
	return ok
}

// sortByPriority orders students by group, then most severe reason, then reason count, then ID.
func sortByPriority(students []ClassDashboardStudent) {
	severity, tiers := map[string]int{}, map[string]int{TierUrgent: 0, TierRemind: 1, TierWatch: 2, "": 3}
	for i, reason := range attentionReasons {
		severity[reason.Key] = i
	}
	first := func(st ClassDashboardStudent) int {
		if len(st.Reasons) == 0 {
			return len(attentionReasons)
		}
		return severity[st.Reasons[0].Key]
	}
	sort.SliceStable(students, func(a, b int) bool {
		x, y := students[a], students[b]
		if tiers[x.Tier] != tiers[y.Tier] {
			return tiers[x.Tier] < tiers[y.Tier]
		}
		if first(x) != first(y) {
			return first(x) < first(y)
		}
		if len(x.Reasons) != len(y.Reasons) {
			return len(x.Reasons) > len(y.Reasons)
		}
		return x.StudentID < y.StudentID
	})
}

// ClassDashboard combines the class report of the term, its result and warning terms, the SPEC 10
// registration check and SPEC 11 progress into the active students by priority (SPEC 15).
func (s *Service) ClassDashboard(ctx context.Context, params ClassDashboardParams) (ClassDashboard, error) {
	result := ClassDashboard{Plan: newDashboardPlan(), Students: []ClassDashboardStudent{}, Trends: []DashboardTrendPoint{}}
	if params.StudentClassID < 1 {
		return result, invalid("Chọn lớp.")
	}
	if params.Terms < 0 || params.Terms > DashboardMaxTerms {
		return result, invalid("Số học kỳ xu hướng phải từ 1 đến 12.")
	}
	var err error
	if params.AcademicTermID, err = s.resolveDashboardTerm(ctx, params.AcademicTermID); err != nil {
		return result, err
	}
	scope := StatisticsParams{AcademicTermID: params.AcademicTermID, StudentClassID: params.StudentClassID}
	snapshot, entries, _, err := s.statisticsOf(ctx, scope)
	if err != nil {
		return result, err
	}
	result.Snapshot = snapshot
	term, err := s.q.AcademicWarningTerm(ctx, params.AcademicTermID)
	if err != nil {
		return result, err
	}
	result.AcademicYearID = term.AcademicYearID
	// A class outside the scope at the term is empty; nothing of its history is read.
	if snapshot.Enrollment.Total.Students == 0 {
		return result, nil
	}

	if result.ResultTerm, result.WarningTerm, err = s.dashboardTerms(ctx, snapshot, result.AcademicYearID); err != nil {
		return result, err
	}
	// The history of a class in scope at the term reads every earlier term of its students.
	type termReport struct {
		report  StatisticsReport
		entries map[string]*statisticsEntry
	}
	reports := map[int64]*termReport{}
	reportOf := func(ref *TermRef) (*termReport, error) {
		if ref == nil {
			return nil, nil
		}
		if r := reports[ref.AcademicTermID]; r != nil {
			return r, nil
		}
		history := scope
		history.AcademicTermID, history.classHistory = ref.AcademicTermID, true
		report, list, _, err := s.statisticsOf(ctx, history)
		r := &termReport{report, map[string]*statisticsEntry{}}
		for i := range list {
			if list[i].active {
				r.entries[list[i].profile.StudentID] = &list[i]
			}
		}
		reports[ref.AcademicTermID] = r
		return r, err
	}
	results, err := reportOf(result.ResultTerm)
	if err != nil {
		return result, err
	}
	warnings, err := reportOf(result.WarningTerm)
	if err != nil {
		return result, err
	}
	if results != nil {
		result.Results = &results.report
	}
	if warnings != nil {
		result.Warnings = &warnings.report
	}
	if params.Terms > 0 {
		trends := DashboardParams{AcademicTermID: params.AcademicTermID, Terms: params.Terms, StudentClassID: params.StudentClassID}
		if result.Trends, err = s.trendsOf(ctx, trends, "", pgtype.Int2{}); err != nil {
			return result, err
		}
	}

	plans, items, err := s.classPlans(ctx, params.AcademicTermID, []ClassStatistics{{StudentClassID: params.StudentClassID, Active: snapshot.Enrollment.Active.Students}})
	if err != nil {
		return result, err
	}
	planOf := map[string]*StudentRegistrationProgress{}
	if len(plans) > 0 {
		result.Plan.TermHasData = plans[0].TermHasData
		for i := range items[params.StudentClassID] {
			item := &items[params.StudentClassID][i]
			planOf[item.StudentID] = item
		}
	}
	_, curriculumEntries, err := s.loadCurriculumStatistics(ctx, CurriculumStatisticsParams{StatisticsParams: scope})
	if err != nil {
		return result, err
	}
	result.Curriculum = curriculumSummary(curriculumEntries)
	progressOf := map[string]*curriculumEntry{}
	for i := range curriculumEntries {
		progressOf[curriculumEntries[i].profile.StudentID] = &curriculumEntries[i]
	}
	in := func(r *termReport, id string) *statisticsEntry {
		if r == nil {
			return nil
		}
		return r.entries[id]
	}
	for _, entry := range entries {
		if !entry.active {
			continue
		}
		id := entry.profile.StudentID
		// Plan counts and reasons cover the active students, as on the faculty dashboard.
		if plan := planOf[id]; plan != nil {
			result.Plan.add(plan.Status, 1)
			result.Reasons.add(*plan)
		}
		result.Students = append(result.Students, classDashboardStudent(entry, in(results, id), in(warnings, id), planOf[id], progressOf[id]))
	}
	sortByPriority(result.Students)
	return result, nil
}
