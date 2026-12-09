package students

import (
	"context"
	"errors"
	"strings"
	"testing"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5/pgtype"
)

// statisticsTestEntry classifies one student like loadStatistics does.
func statisticsTestEntry(studentID string, cohortID int64, cohortCode string, classID int64, active bool, row db.StudentsForStatisticsRow) statisticsEntry {
	row.Student.CohortID = pgtype.Int8{Int64: cohortID, Valid: cohortID > 0}
	row.Student.StudentClassID = pgtype.Int8{Int64: classID, Valid: classID > 0}
	row.CohortCode = cohortCode
	e := statisticsEntry{row: row, profile: Profile{StudentID: studentID, ProgramCode: "CQ23CT-PM"}, active: active, specialization: statisticsNone, metrics: map[string]string{}}
	classifyStatistics(&e, true, true, true)
	return e
}

// SPEC 14 §4.4–4.5: GPAs and accumulated credits fall into the band whose minimum they reach.
func TestGPAAndCreditBands(t *testing.T) {
	value := func(v float64) *float64 { return &v }
	for i, c := range []struct {
		value *float64
		bands []statisticsBand
		want  string
	}{
		{value(4), gpaBands, "EXCELLENT"}, {value(3.6), gpaBands, "EXCELLENT"}, {value(3.59), gpaBands, "GOOD"}, {value(3.2), gpaBands, "GOOD"},
		{value(3.19), gpaBands, "FAIR"}, {value(2.5), gpaBands, "FAIR"}, {value(2.49), gpaBands, "AVERAGE"}, {value(2), gpaBands, "AVERAGE"},
		{value(1.99), gpaBands, "WEAK"}, {value(1), gpaBands, "WEAK"}, {value(0.99), gpaBands, "POOR"}, {value(0), gpaBands, "POOR"}, {nil, gpaBands, statisticsNone},
		{value(0), creditBands, "Y1"}, {value(34.5), creditBands, "Y1"}, {value(35), creditBands, "Y2"}, {value(69.5), creditBands, "Y2"},
		{value(70), creditBands, "Y3"}, {value(104), creditBands, "Y3"}, {value(105), creditBands, "Y4"}, {value(150), creditBands, "Y4"}, {nil, creditBands, statisticsNone},
	} {
		if got := bandOf(c.value, c.bands); got != c.want {
			t.Errorf("case %d: bandOf = %s, want %s", i, got, c.want)
		}
	}
}

// The bands of a report count active students only, with a bucket for students without a value.
func TestReportBandsAndCriterionLevels(t *testing.T) {
	entries := []statisticsEntry{
		statisticsTestEntry("1", 1, "DHCQ2023", 10, true, db.StudentsForStatisticsRow{HasTermResult: true, TermGpa4: numeric(t, "3.59"), CumulativeGpa4: numeric(t, "3.6"), CumulativePassedCredits: numeric(t, "70"),
			WarningEvaluated: true, WarningLevel: pgtype.Int2{Int16: 4, Valid: true}, WarningCriteria: []string{"OUTSTANDING_FAILED_CREDITS:4", "TERM_GPA:1"}}),
		statisticsTestEntry("2", 1, "DHCQ2023", 10, true, db.StudentsForStatisticsRow{WarningEvaluated: true, WarningLevel: pgtype.Int2{Int16: 2, Valid: true}, WarningCriteria: []string{"OUTSTANDING_FAILED_CREDITS:2"}}),
		statisticsTestEntry("3", 1, "DHCQ2023", 10, false, db.StudentsForStatisticsRow{TermGpa4: numeric(t, "1")}),
	}
	report := StatisticsReport{DataIssues: []StatisticsBucket{}, ByClass: []ClassStatistics{}}
	report.Warning.Run = &StatisticsWarningRun{ID: 1, ScoresFinalized: true}
	buildStatistics(&report, entries, nil, nil)
	count := func(buckets []StatisticsBucket) map[string]int {
		result := map[string]int{}
		for _, b := range buckets {
			result[b.Key] = b.Students
		}
		return result
	}
	if got := count(report.Academic.TermGPABands); got["GOOD"] != 1 || got[statisticsNone] != 1 || got["WEAK"] != 0 || len(report.Academic.TermGPABands) != 7 {
		t.Errorf("term bands = %+v", report.Academic.TermGPABands)
	}
	if got := count(report.Academic.CumulativeGPABands); got["EXCELLENT"] != 1 || got[statisticsNone] != 1 {
		t.Errorf("cumulative bands = %+v", report.Academic.CumulativeGPABands)
	}
	if b := report.Academic.CreditBands; len(b) != 5 || b[0].Key != "Y1" || b[2].Key != "Y3" || b[2].Students != 1 || b[2].Metric != "credits:Y3" || b[4].Students != 1 {
		t.Errorf("credit bands = %+v", b)
	}
	for _, c := range report.Warning.Criteria {
		if c.Type != "OUTSTANDING_FAILED_CREDITS" {
			continue
		}
		if l := c.Levels; len(l) != 4 || l[0].Students != 1 || l[0].Metric != "warning_criterion:OUTSTANDING_FAILED_CREDITS:4" || l[2].Students != 1 || l[3].Students != 0 || c.Violated.Students != 1 {
			t.Errorf("criterion levels = %+v", c)
		}
	}
}

// SPEC 15 §4: reasons read the warning term (W), the snapshot term (T) and the result term (R).
func TestClassDashboardStudentReasons(t *testing.T) {
	stat := statisticsTestEntry("1", 1, "DHCQ2023", 10, true, db.StudentsForStatisticsRow{RegistrationCount: 3, RegisteredCredits: 15})
	result := statisticsTestEntry("1", 1, "DHCQ2023", 10, true, db.StudentsForStatisticsRow{HasTermResult: true, TermGpa4: numeric(t, "1.5"), CumulativeGpa4: numeric(t, "1.99"),
		CumulativePassedCredits: numeric(t, "40"), ConductScore: numeric(t, "30"), RegistrationCount: 3, UnfinishedCount: 1, UnfinishedCredits: 3})
	warning := statisticsTestEntry("1", 1, "DHCQ2023", 10, true, db.StudentsForStatisticsRow{HasOfficialWarning: true, WarningEvaluated: true, WarningLevel: pgtype.Int2{Int16: 3, Valid: true}, WarningReviewStatus: "PENDING"})
	minimum := 6.0
	plan := &StudentRegistrationProgress{Status: ProgressNeedsAttention, MissingMandatory: []MissingPlanCourse{{CourseCode: "CT1"}, {CourseCode: "CT2"}},
		ShortGroups: []ShortSelectionGroup{{SelectionGroupProgress: SelectionGroupProgress{Code: "A6", RegisteredCredits: 3, MinimumCredits: &minimum}}}, OutstandingDebts: []NotPassedCourse{{CourseCode: "CT0"}}}
	progress := &curriculumEntry{item: CurriculumProgressDetail{CurriculumProgressSummary: CurriculumProgressSummary{Status: CurriculumInProgress}}}
	got := classDashboardStudent(stat, &result, &warning, plan, progress)
	want := []AttentionReason{
		{"OFFICIAL_WARNING", "Có quyết định cảnh báo học vụ", ""},
		{"WARNING", "Mức cảnh báo học tập từ Nguy cơ", "mức nguy cơ, chờ xem xét"},
		{"MISSING_MANDATORY", "Thiếu học phần bắt buộc theo kế hoạch", "CT1, CT2"},
		{"SHORT_GROUP", "Thiếu tín chỉ nhóm tự chọn", "A6 3/6 TC"},
		{"OUTSTANDING_DEBT", "Nợ học phần bắt buộc chưa đăng ký lại", "CT0"},
		{"WEAK_ACADEMIC", "GPA tích lũy dưới 2,0", "GPA TL 1,99"},
		{"WEAK_CONDUCT", "Rèn luyện Yếu/Kém", "30 điểm"},
		{"UNFINISHED", "Có học phần chưa đạt", "1 học phần, 3 TC"},
	}
	if len(got.Reasons) != len(want) {
		t.Fatalf("reasons = %+v", got.Reasons)
	}
	for i := range want {
		if got.Reasons[i] != want[i] {
			t.Errorf("reason %d = %+v, want %+v", i, got.Reasons[i], want[i])
		}
	}
	if got.Tier != TierUrgent || got.PlanStatus != ProgressNeedsAttention || got.CurriculumStatus != CurriculumInProgress || *got.CumulativeCredits != 40 || *got.WarningLevel != 3 || got.RegisteredCredits != 15 {
		t.Errorf("student = %+v", got)
	}
	// A student who did not register misses the whole plan: the status alone says so.
	absent := classDashboardStudent(stat, nil, nil, &StudentRegistrationProgress{Status: ProgressNotRegistered, MissingMandatory: plan.MissingMandatory, ShortGroups: plan.ShortGroups, OutstandingDebts: plan.OutstandingDebts}, nil)
	if keys := reasonKeys(absent); keys != "NOT_REGISTERED OUTSTANDING_DEBT" || absent.Tier != TierUrgent {
		t.Errorf("not registered = %s (%s)", keys, absent.Tier)
	}
	// GPA 2.0 is not weak; level 2 of the warning term is watched.
	watched := statisticsTestEntry("2", 1, "DHCQ2023", 10, true, db.StudentsForStatisticsRow{HasTermResult: true, CumulativeGpa4: numeric(t, "2")})
	attention := statisticsTestEntry("2", 1, "DHCQ2023", 10, true, db.StudentsForStatisticsRow{WarningEvaluated: true, WarningLevel: pgtype.Int2{Int16: 2, Valid: true}})
	if got := classDashboardStudent(stat, &watched, &attention, nil, nil); reasonKeys(got) != "WARNING_ATTENTION" || got.Tier != TierWatch {
		t.Errorf("watched = %+v", got)
	}
	// Without data a student has no reason.
	quiet := classDashboardStudent(statisticsTestEntry("3", 1, "DHCQ2023", 10, true, db.StudentsForStatisticsRow{}), nil, nil, &StudentRegistrationProgress{Status: ProgressNoData}, nil)
	if len(quiet.Reasons) != 0 || quiet.Tier != "" || quiet.PlanStatus != ProgressNoData || quiet.CurriculumStatus != "" {
		t.Errorf("quiet = %+v", quiet)
	}
}

func reasonKeys(st ClassDashboardStudent) string {
	keys := []string{}
	for _, r := range st.Reasons {
		keys = append(keys, r.Key)
	}
	return strings.Join(keys, " ")
}

// A single official warning ranks before several reminders; groups come first, then severity.
func TestClassDashboardPriorityOrder(t *testing.T) {
	reason := func(keys ...string) []AttentionReason {
		list := []AttentionReason{}
		for _, key := range keys {
			list = append(list, AttentionReason{Key: key})
		}
		return list
	}
	students := []ClassDashboardStudent{
		{StudentID: "5"},
		{StudentID: "4", Tier: TierWatch, Reasons: reason("UNFINISHED")},
		{StudentID: "3", Tier: TierRemind, Reasons: reason("MISSING_MANDATORY", "SHORT_GROUP", "OUTSTANDING_DEBT")},
		{StudentID: "2", Tier: TierUrgent, Reasons: reason("NOT_REGISTERED")},
		{StudentID: "1", Tier: TierUrgent, Reasons: reason("OFFICIAL_WARNING")},
		{StudentID: "0", Tier: TierRemind, Reasons: reason("MISSING_MANDATORY")},
	}
	sortByPriority(students)
	order := []string{}
	for _, st := range students {
		order = append(order, st.StudentID)
	}
	if got := strings.Join(order, ","); got != "1,2,3,0,4,5" {
		t.Errorf("order = %s", got)
	}
}

func TestDashboardPlanCountsCheckedAndShort(t *testing.T) {
	plan := newDashboardPlan()
	for status, n := range map[string]int{ProgressNotRegistered: 2, ProgressNeedsAttention: 3, ProgressUndetermined: 1, ProgressOnTrack: 4, ProgressNotRequired: 1, ProgressNoData: 5, ProgressInactive: 6} {
		plan.add(status, n)
	}
	if plan.Checked != 11 || plan.Short != 5 || plan.Counts[ProgressInactive] != 6 {
		t.Errorf("plan = %+v", plan)
	}
}

func TestTrendPointsAverageLikeSnapshot(t *testing.T) {
	points := buildTrendPoints([]db.DashboardTermTrendsRow{
		{AcademicTermID: 11, AcademicYearID: 4, YearCode: "2025-2026", TermCode: "HK02", Students: 547, WithTermResult: 4, WithTermGpa: 4, TermGpaSum: 13.29, WithCumulativeGpa: 2, CumulativeGpaSum: 5, WithConductScore: 54, ConductScoreSum: 3156, HasWarningRun: true},
		{AcademicTermID: 13, AcademicYearID: 5, YearCode: "2026-2027", TermCode: "HK01", Students: 716, WithTermResult: 4},
	})
	if len(points) != 2 {
		t.Fatalf("got %+v", points)
	}
	if p := points[0]; *p.AverageTermGPA4 != *average([]float64{3.3, 3.3, 3.3, 3.39}) || *p.AverageCumulativeGPA4 != 2.5 || *p.AverageConductScore != 58.44 || !p.WarningRun {
		t.Errorf("point = %+v", p)
	}
	// A term with results but no GPA has no average, not 0.
	if p := points[1]; p.AverageTermGPA4 != nil || p.AverageCumulativeGPA4 != nil || p.AverageConductScore != nil || p.WithTermResult != 4 {
		t.Errorf("point = %+v", p)
	}
}

// Reasons count students who registered under a checked status, once per reason.
func TestDashboardRegistrationReasons(t *testing.T) {
	reasons := DashboardRegistrationReasons{}
	for _, item := range []StudentRegistrationProgress{
		{Status: ProgressNeedsAttention, MissingMandatory: []MissingPlanCourse{{CourseCode: "CT1"}, {CourseCode: "CT2"}}, ShortGroups: []ShortSelectionGroup{{}}, OutOfPlan: 2},
		{Status: ProgressNeedsAttention, OutstandingDebts: []NotPassedCourse{{CourseCode: "CT0"}}},
		{Status: ProgressOnTrack, OutOfPlan: 1},
		// A student without registrations misses every mandatory course; the status says so already.
		{Status: ProgressNotRegistered, MissingMandatory: []MissingPlanCourse{{CourseCode: "CT1"}}},
		{Status: ProgressInactive, OutOfPlan: 1},
	} {
		reasons.add(item)
	}
	if want := (DashboardRegistrationReasons{MissingMandatory: 1, ShortGroups: 1, OutstandingDebts: 1, OutOfPlan: 2}); reasons != want {
		t.Errorf("reasons = %+v, want %+v", reasons, want)
	}
}

func TestDashboardRejectsTermCountBeforeQuerying(t *testing.T) {
	service := NewService(nil)
	for _, terms := range []int{-1, 13} {
		if _, err := service.Dashboard(context.Background(), DashboardParams{AcademicTermID: 1, Terms: terms}); !errors.Is(err, ErrInvalid) {
			t.Errorf("terms %d: %v", terms, err)
		}
	}
}
