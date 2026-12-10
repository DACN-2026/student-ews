package students

import (
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
	"slices"
	"testing"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestConductRankThresholds(t *testing.T) {
	for score, want := range map[float64]string{100: "EXCELLENT", 90: "EXCELLENT", 89.5: "GOOD", 80: "GOOD", 79: "FAIR", 65: "FAIR", 64: "AVERAGE", 50: "AVERAGE", 49: "WEAK", 35: "WEAK", 34: "POOR", 0: "POOR"} {
		if got := conductRank(score); got != want {
			t.Errorf("conductRank(%g) = %s, want %s", score, got, want)
		}
	}
}

func TestSpecializationOf(t *testing.T) {
	applied := map[string]string{"CQ22CT-PM": "PM"}
	codes := map[string]bool{"PM": true, "MMT": true}
	for program, want := range map[string]string{"CQ22CT-PM": "PM", "CQ23CT-MMT": "MMT", "CQ24CT": statisticsNone, "CQ23CT-XYZ": statisticsNone, "": statisticsNone} {
		if got := specializationOf(program, applied, codes); got != want {
			t.Errorf("%q: %s, want %s", program, got, want)
		}
	}
}

func numeric(t *testing.T, value string) pgtype.Numeric {
	t.Helper()
	n, err := numericParam(value)
	if err != nil {
		t.Fatal(err)
	}
	return n
}

func statisticsStudent(t *testing.T, id string, active bool, row db.StudentsForStatisticsRow) statisticsEntry {
	t.Helper()
	row.Student = db.Student{ID: int64(len(id)), StudentID: id, IsInClass: active, OverviewData: []byte(`{"StudyProgramID":"CQ22CT-PM"}`), DetailData: []byte(`{}`)}
	row.ClassCode = "CTK46A"
	e := statisticsEntry{row: row, profile: profile(row.Student, false), active: active, specialization: "PM", metrics: map[string]string{}}
	classifyStatistics(&e, true, true, true)
	return e
}

// Every distribution is a partition of the active students: each lands in exactly one bucket.
func TestStatisticsBucketsPartitionStudents(t *testing.T) {
	entries := []statisticsEntry{
		statisticsStudent(t, "1", true, db.StudentsForStatisticsRow{RegistrationCount: 5, PassedCredits: 15, HasTermResult: true, Classification: "Giỏi", TermGpa4: numeric(t, "3.4"), ConductScore: numeric(t, "85"), WarningEvaluated: true}),
		statisticsStudent(t, "22", true, db.StudentsForStatisticsRow{RegistrationCount: 4, UnfinishedCount: 2, UnfinishedCredits: 6, HasTermResult: true, Classification: "Yếu", TermGpa4: numeric(t, "1.6"), WarningEvaluated: true, WarningLevel: pgtype.Int2{Int16: 4, Valid: true}, WarningReviewStatus: "PENDING", HasOfficialWarning: true}),
		statisticsStudent(t, "333", true, db.StudentsForStatisticsRow{}),
		statisticsStudent(t, "4444", false, db.StudentsForStatisticsRow{RegistrationCount: 3}),
	}
	report := StatisticsReport{Warning: StatisticsWarning{Run: &StatisticsWarningRun{ID: 1}}, DataIssues: []StatisticsBucket{}, ByClass: []ClassStatistics{}}
	buildStatistics(&report, entries, map[string]*UnfinishedCourse{}, map[string]string{"PM": "Kỹ thuật phần mềm"})
	if report.Enrollment.Total.Students != 4 || report.Enrollment.Active.Students != 3 || report.Enrollment.Inactive.Students != 1 {
		t.Fatalf("enrollment %+v", report.Enrollment)
	}
	// Active follows the newest profile, so the label must not read as the status in the term.
	if label := report.Enrollment.Active.Label; label != "Hiện còn học" {
		t.Errorf("active label %q", label)
	}
	for name, buckets := range map[string][]StatisticsBucket{"classifications": report.Academic.Classifications, "ranks": report.Conduct.Ranks, "registration": report.Registration.Statuses, "levels": report.Warning.Levels, "specializations": report.Enrollment.Specializations} {
		total := 0
		for _, b := range buckets {
			total += b.Students
		}
		if total != 3 {
			t.Errorf("%s sum %d, want 3: %+v", name, total, buckets)
		}
	}
	counts := map[string]int{}
	for _, b := range append(append(report.Registration.Statuses, report.Conduct.Ranks...), report.DataIssues...) {
		counts[b.Metric] = b.Students
	}
	if counts["registration:NOT_REGISTERED"] != 1 || counts["registration:UNFINISHED"] != 1 || counts["registration:COMPLETED"] != 1 {
		t.Errorf("registration %v", counts)
	}
	if counts["conduct:GOOD"] != 1 || counts["conduct:NONE"] != 2 {
		t.Errorf("conduct %v", counts)
	}
	// Only the registered student without a conduct score is an issue; unregistered students are not.
	if counts["issue:NO_CONDUCT_SCORE"] != 1 {
		t.Errorf("issues %v", counts)
	}
	if report.Warning.OfficialWarnings.Students != 1 || report.Academic.WithResult != 2 || *report.Academic.AverageTermGPA4 != 2.5 {
		t.Errorf("warning/academic %+v %+v", report.Warning, report.Academic)
	}
	if len(report.ByClass) != 1 || report.ByClass[0].Total != 4 || report.ByClass[0].Active != 3 || report.ByClass[0].NotRegistered != 1 || report.ByClass[0].Violation != 1 || report.ByClass[0].AtRisk != 0 {
		t.Errorf("by class %+v", report.ByClass)
	}
}

// The class table counts the two top warning levels apart, as the warning chart does.
func TestStatisticsClassWarningLevels(t *testing.T) {
	entries := []statisticsEntry{
		statisticsStudent(t, "1", true, db.StudentsForStatisticsRow{WarningEvaluated: true, WarningLevel: pgtype.Int2{Int16: 3, Valid: true}}),
	}
	report := StatisticsReport{Warning: StatisticsWarning{Run: &StatisticsWarningRun{ID: 1}}, DataIssues: []StatisticsBucket{}, ByClass: []ClassStatistics{}}
	buildStatistics(&report, entries, map[string]*UnfinishedCourse{}, map[string]string{})
	if len(report.ByClass) != 1 || report.ByClass[0].AtRisk != 1 || report.ByClass[0].Violation != 0 {
		t.Errorf("by class %+v", report.ByClass)
	}
}

func TestCreditBand(t *testing.T) {
	for counted, want := range map[float64]string{0: "0", 29.5: "0", 30: "30", 119: "90", 120: "120", 149.9: "120", 150: "120", 152: "120"} {
		if got := creditBand(counted, 150); got != want {
			t.Errorf("creditBand(%g) = %s, want %s", counted, got, want)
		}
	}
}

func curriculumStudent(id, framework, status string, counted float64, requirements []CurriculumRequirement, groups []CurriculumGroup) curriculumEntry {
	graduation := 150.0
	item := CurriculumProgressDetail{CurriculumProgressSummary: CurriculumProgressSummary{StudentID: id, Status: status, Scope: curriculum.ScopeTrack, Track: "SOFTWARE_ENGINEERING", CountedCredits: counted, GraduationCredits: &graduation}, FrameworkCode: framework, FrameworkName: "Khung " + framework,
		Blocks:       []CurriculumBlock{{Code: "A", Name: "Đại cương"}, {Code: "A1", Parent: "A", Name: "Lý luận chính trị", Completed: status == CurriculumCompleted}},
		Requirements: requirements, Groups: groups,
		OutsideProgram: []OutsideCourse{{RequirementAttempt: RequirementAttempt{CourseCode: "ZZ001D", CourseName: "Ngoài CTĐT"}}, {RequirementAttempt: RequirementAttempt{CourseCode: "ZZ001", CourseName: "Ngoài CTĐT"}}}}
	return curriculumEntry{profile: Profile{StudentID: id}, specialization: "PM", item: item, metrics: map[string]string{"progress:" + status: ""}}
}

func TestCurriculumStatisticsByFrameworkComponent(t *testing.T) {
	minimum := 9.0
	required := func(status string) []CurriculumRequirement {
		return []CurriculumRequirement{{CourseCode: "LC1101", CourseName: "Triết học", Block: "A1", Credits: 3, Semester: 1, Status: status}, {CourseCode: "LC1102", Block: "A1", Status: RequirementNotTaken}}
	}
	group := func(earned float64, met bool, choice string) []CurriculumGroup {
		status := GroupShort
		if met {
			status = GroupMet
		}
		return []CurriculumGroup{{Code: "A6", Block: "A1", MinimumCredits: &minimum, EarnedCredits: earned, Status: status, Courses: []CurriculumRequirement{{CourseCode: choice, Status: RequirementCompleted, Credits: 3}}}}
	}
	entries := []curriculumEntry{
		curriculumStudent("1", "K44", CurriculumCompleted, 130, required(RequirementCompleted), group(9, true, "20TN1002")),
		curriculumStudent("2", "K44", CurriculumInProgress, 95, required(RequirementNotPassed), group(3, false, "20TN1002")),
		curriculumStudent("3", "K50", CurriculumInProgress, 40, nil, nil),
		curriculumStudent("4", "", CurriculumNoData, 0, nil, nil),
	}
	options, code, err := selectFramework(entries, "")
	if err != nil || code != "K44" || len(options) != 2 || options[0].Students != 2 {
		t.Fatalf("frameworks %v %s %v", options, code, err)
	}
	if _, _, err := selectFramework(entries, "OTHER"); err == nil {
		t.Fatal("unknown framework accepted")
	}
	report := CurriculumStatisticsReport{}
	buildCurriculumStatistics(&report, entries)
	if report.Active != 4 || report.Evaluated != 2 || *report.AverageCountedCredits != 112.5 {
		t.Fatalf("totals %d %d %v", report.Active, report.Evaluated, report.AverageCountedCredits)
	}
	sum := func(buckets []StatisticsBucket) (total int) {
		for _, b := range buckets {
			total += b.Students
		}
		return
	}
	if sum(report.Statuses) != 4 || sum(report.CreditBands) != 2 || sum(report.Scopes) != 2 || sum(report.Tracks) != 2 {
		t.Errorf("partitions %v %v %v", report.Statuses, report.CreditBands, report.Scopes)
	}
	r := report.Requirements[0]
	if r.CourseCode != "LC1101" || r.Students != 2 || r.Statuses[RequirementCompleted] != 1 || r.Statuses[RequirementNotPassed] != 1 || r.Semester != 1 {
		t.Errorf("requirement %+v", r)
	}
	g := report.Groups[0]
	if g.Students != 2 || g.Met != 1 || g.Short != 1 || *g.AverageEarned != 6 || len(g.Choices) != 1 || g.Choices[0].Passed != 2 {
		t.Errorf("group %+v", g)
	}
	if report.Blocks[0].Code != "A" || report.Blocks[1].Completed != 1 {
		t.Errorf("blocks %+v", report.Blocks)
	}
	// Codes differing only by the D suffix are one course, counted once per student.
	if len(report.OutsideProgram) != 1 || report.OutsideProgram[0].CourseCode != "ZZ001" || report.OutsideProgram[0].Students != 2 {
		t.Errorf("outside program %+v", report.OutsideProgram)
	}
	if _, ok := entries[2].metrics["track:SOFTWARE_ENGINEERING"]; ok {
		t.Error("student of another framework was classified")
	}
}

// While a term's scores are not finalized, a registered student is studying, never unfinished or
// missing a term summary, and no score figure is summed (SPEC 08 §6).
func TestStatisticsPendingScores(t *testing.T) {
	row := db.StudentsForStatisticsRow{RegistrationCount: 4, PendingCount: 3, UnfinishedCount: 1, UnfinishedCredits: 3, PassedCredits: 2, RegisteredCredits: 15}
	row.Student = db.Student{ID: 1, StudentID: "1", IsInClass: true, OverviewData: []byte(`{}`), DetailData: []byte(`{}`)}
	e := statisticsEntry{row: row, profile: profile(row.Student, false), active: true, specialization: "PM", metrics: map[string]string{}}
	classifyStatistics(&e, true, false, false)
	if _, ok := e.metrics["registration:PENDING"]; !ok || e.metrics["classification:NONE"] != "" {
		t.Fatalf("metrics: %v", e.metrics)
	}
	for _, metric := range []string{"registration:UNFINISHED", "issue:NO_TERM_RESULT"} {
		if _, ok := e.metrics[metric]; ok {
			t.Fatalf("%s while scores are pending", metric)
		}
	}
	report := StatisticsReport{DataIssues: []StatisticsBucket{}, ByClass: []ClassStatistics{}}
	buildStatistics(&report, []statisticsEntry{e}, map[string]*UnfinishedCourse{}, map[string]string{})
	if report.Registration.RegisteredCredits != 15 || report.Registration.PassedCredits != 0 || report.Registration.UnfinishedCredits != 0 || report.ByClass[0].Unfinished != 0 {
		t.Fatalf("registration: %+v %+v", report.Registration, report.ByClass)
	}
}

// Criteria count every criterion a student reaches from the at-risk level; decisions compare the
// violated level with the official warnings (SPEC 09 §7.3).
func TestStatisticsWarningCriteriaAndDecisions(t *testing.T) {
	level := func(l int16) pgtype.Int2 { return pgtype.Int2{Int16: l, Valid: true} }
	entries := []statisticsEntry{
		statisticsStudent(t, "1", true, db.StudentsForStatisticsRow{WarningEvaluated: true, WarningLevel: level(4), HasOfficialWarning: true, WarningCriteria: []string{"TERM_GPA:4", "TERM_FAILED_CREDIT_RATIO:3"}}),
		statisticsStudent(t, "22", true, db.StudentsForStatisticsRow{WarningEvaluated: true, WarningLevel: level(4), WarningCriteria: []string{"TERM_GPA:4"}}),
		statisticsStudent(t, "333", true, db.StudentsForStatisticsRow{WarningEvaluated: true, WarningLevel: level(2), HasOfficialWarning: true}),
		statisticsStudent(t, "4444", true, db.StudentsForStatisticsRow{HasOfficialWarning: true}),
		statisticsStudent(t, "55555", false, db.StudentsForStatisticsRow{WarningEvaluated: true, WarningLevel: level(4), WarningCriteria: []string{"TERM_GPA:4"}}),
	}
	report := StatisticsReport{Warning: StatisticsWarning{Run: &StatisticsWarningRun{ID: 1}}, DataIssues: []StatisticsBucket{}, ByClass: []ClassStatistics{}}
	buildStatistics(&report, entries, map[string]*UnfinishedCourse{}, map[string]string{})
	counts := map[string]int{}
	for _, c := range report.Warning.Criteria {
		counts[c.Violated.Metric], counts[c.AtRisk.Metric] = c.Violated.Students, c.AtRisk.Students
	}
	for _, b := range report.Warning.Decisions {
		counts[b.Metric] = b.Students
	}
	want := map[string]int{
		"warning_criterion:TERM_GPA:4": 2, "warning_criterion:TERM_FAILED_CREDIT_RATIO:3": 1, "warning_criterion:NO_REGISTRATION:4": 0,
		"warning_decision:VIOLATED_DECIDED": 1, "warning_decision:VIOLATED_UNDECIDED": 1, "warning_decision:DECIDED_BELOW": 1, "warning_decision:DECIDED_NOT_EVALUATED": 1,
	}
	for metric, n := range want {
		if counts[metric] != n {
			t.Errorf("%s = %d, want %d", metric, counts[metric], n)
		}
	}
	if len(report.Warning.Criteria) != 5 || report.Warning.Criteria[0].Violated.Label != "TC không đạt trong kỳ: Vi phạm" {
		t.Errorf("criteria %+v", report.Warning.Criteria)
	}
}

// SPEC 14 §10: cohorts are split by the part compared with, a block outside that part has no cell,
// and the courses rank by students who failed them.
func TestDashboardFrameworkBlocks(t *testing.T) {
	graduation := 150.0
	student := func(cohort, scope, status string, counted float64, requirements []CurriculumRequirement, blocks []CurriculumBlock, issues int, evaluated bool) curriculumEntry {
		item := CurriculumProgressDetail{CurriculumProgressSummary: CurriculumProgressSummary{Status: status, Scope: scope, CountedCredits: counted, GraduationCredits: &graduation, DataIssues: issues}, Requirements: requirements, Blocks: blocks}
		return curriculumEntry{cohortCode: cohort, item: item, evaluated: evaluated}
	}
	blocks := func(a6, b2 bool) []CurriculumBlock {
		a6Credits, required := 9.0, 20.0
		if a6 {
			a6Credits = 24
		}
		return []CurriculumBlock{{Code: "A", Name: "Đại cương"}, {Code: "A6", Parent: "A", Name: "Toán", RequiredCredits: &required, CountedCredits: a6Credits, Completed: a6}, {Code: "B", Name: "Chuyên nghiệp"}, {Code: "B2", Parent: "B", Name: "Chuyên ngành", Completed: b2}}
	}
	common := []CurriculumRequirement{{CourseCode: "20TN0002", CourseName: "Toán rời rạc", Block: "A6", Semester: 2, Status: RequirementNotPassed}}
	track := append([]CurriculumRequirement{{CourseCode: "20CT3101", CourseName: "Chuyên ngành", Block: "B2", Semester: 5, Status: RequirementNotTaken}}, common...)
	entries := []curriculumEntry{
		student("DHCQ2022", curriculum.ScopeTrack, CurriculumInProgress, 125, track, blocks(true, false), 1, true),
		student("DHCQ2022", curriculum.ScopeCommon, CurriculumInProgress, 40, common, blocks(false, false), 0, true),
		student("DHCQ2024", curriculum.ScopeCommon, CurriculumInProgress, 50, common, blocks(true, false), 0, true),
		student("DHCQ2024", "", CurriculumNotRun, 0, nil, nil, 0, false),
	}
	result := DashboardFramework{}
	frameworkBlocks(&result, entries)
	if c := result.Coverage; c.Active != 4 || c.Evaluated != 3 || c.NotRun != 1 || c.DataIssueStudents != 1 {
		t.Fatalf("coverage %+v", c)
	}
	if len(result.Cohorts) != 3 || result.Cohorts[0].CohortCode != "DHCQ2024" || result.Cohorts[1].Scope != curriculum.ScopeTrack || result.Cohorts[1].Bands["120"] != 1 || result.Cohorts[2].Bands["30"] != 1 {
		t.Fatalf("cohorts %+v", result.Cohorts)
	}
	if len(result.Blocks) != 2 || result.Blocks[0].Code != "A6" {
		t.Fatalf("blocks %+v", result.Blocks)
	}
	for _, cell := range result.Heatmap {
		if cell.Scope == curriculum.ScopeCommon && cell.BlockCode == "B2" {
			t.Fatalf("B2 is outside the common part: %+v", cell)
		}
	}
	if len(result.Heatmap) != 4 {
		t.Fatalf("heatmap %+v", result.Heatmap)
	}
	// Each student's progress is capped at the block's credits: 24 of 20 TC counts as 100%.
	for _, cell := range result.Heatmap {
		switch {
		case cell.BlockCode == "B2" && cell.AverageProgress != nil:
			t.Fatalf("B2 has no credits: %+v", cell)
		case cell.CohortCode == "DHCQ2022" && cell.Scope == curriculum.ScopeCommon && cell.BlockCode == "A6" && (cell.AverageProgress == nil || *cell.AverageProgress != 0.45):
			t.Fatalf("progress of 9/20 TC %+v", cell)
		case cell.CohortCode == "DHCQ2024" && cell.BlockCode == "A6" && (cell.AverageProgress == nil || *cell.AverageProgress != 1 || cell.AverageCountedCredits != 24):
			t.Fatalf("capped progress %+v", cell)
		}
	}
	if len(result.TopNotPassed) != 1 || result.TopNotPassed[0].CourseCode != "20TN0002" || result.TopNotPassed[0].NotPassed != 3 {
		t.Fatalf("courses %+v", result.TopNotPassed)
	}
}

// A warning list names the criteria behind each student's level.
func TestStatisticsStudentNamesWarningCriteria(t *testing.T) {
	entry := statisticsStudent(t, "1", true, db.StudentsForStatisticsRow{WarningCriteria: []string{"TERM_GPA:4"}})
	if got := entry.student(""); !slices.Equal(got.WarningCriteria, []string{"TERM_GPA:4"}) {
		t.Fatalf("criteria = %q", got.WarningCriteria)
	}
	if got := statisticsStudent(t, "2", true, db.StudentsForStatisticsRow{}).student(""); got.WarningCriteria == nil {
		t.Fatal("no criteria must be an empty list, not null")
	}
}
