package students

import (
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
)

func progressPlan() curriculum.TermPlan {
	two := 2.0
	return curriculum.TermPlan{Status: curriculum.TermPlanFound, Code: "KH-HK3", Document: curriculum.Document{
		Items: []curriculum.Item{
			{Code: "CT3001", Credits: 4, RegistrationRule: curriculum.RuleMandatory},
			{Code: "CT3002", Credits: 4, RegistrationRule: curriculum.RuleMandatory},
			{Code: "CT3003", Credits: 4, RegistrationRule: curriculum.RuleMandatory},
			{Code: "CT3101", Credits: 2, RegistrationRule: curriculum.RuleGroupChoice, SelectionGroup: "OPEN"},
			{Code: "CT3102", Credits: 2, RegistrationRule: curriculum.RuleGroupChoice, SelectionGroup: "OPEN"},
		},
		Selections: []curriculum.Selection{{Code: "OPEN", Minimum: &two}},
	}}
}

func progressRow(code string, credits float64, term, status string) CourseRegistration {
	return CourseRegistration{CourseCode: code, Credits: credits, YearStudy: "2025-2026", TermCode: term, StudyUnitID: term + code, ResultStatus: status}
}

var mainTerm = progressRules{TermCode: "HK01", TermHasData: true}

func evaluate(plan curriculum.TermPlan, term, earlier []CourseRegistration, rules progressRules) StudentRegistrationProgress {
	item := StudentRegistrationProgress{Active: true}
	evaluateRegistrationProgress(&item, plan, term, earlier, nil, []curriculum.Document{progressPlan().Document}, rules)
	return item
}

func TestRegistrationProgressOnTrack(t *testing.T) {
	term := []CourseRegistration{
		progressRow("CT3001", 4, "HK01", ResultPending), progressRow("CT3002", 4, "HK01", ResultPending),
		progressRow("CT3003D", 4, "HK01", ResultPending), progressRow("CT3101", 2, "HK01", ResultPending),
		{CourseCode: "SHCD-1", IsCivicActivity: true, IsNonAccumulating: true, TermCode: "HK01"},
		// Outside the plan: shown in the count, never a shortfall.
		{CourseCode: "QP1", CourseName: "Giáo dục quốc phòng", Credits: 3, IsNonAccumulating: true, TermCode: "HK01"},
	}
	item := evaluate(progressPlan(), term, nil, mainTerm)
	if item.Status != ProgressOnTrack || item.Credits != 14 || item.CourseCount != 5 || item.OutOfPlan != 1 || *item.PlanCredits != 14 {
		t.Fatalf("%+v", item)
	}
	// The lists name the courses outside the plan, not only how many there are.
	if len(item.OutOfPlanCourses) != 1 || item.OutOfPlanCourses[0].CourseCode != "QP1" || item.OutOfPlanCourses[0].CourseName != "Giáo dục quốc phòng" {
		t.Fatalf("out of plan: %+v", item.OutOfPlanCourses)
	}
}

func TestRegistrationProgressSeparatesCoursesPassedEarlier(t *testing.T) {
	term := []CourseRegistration{progressRow("CT3001", 4, "HK01", ResultPending), progressRow("CT3101", 2, "HK01", ResultPending), progressRow("CT9000", 8, "HK01", ResultPending)}
	// CT3002 passed in an earlier term under its D code; CT3003 was never taken.
	earlier := []CourseRegistration{progressRow("CT3002D", 4, "HK00", ResultPassed)}
	earlier[0].YearStudy = "2024-2025"
	item := evaluate(progressPlan(), term, earlier, mainTerm)
	if len(item.CompletedEarlier) != 1 || item.CompletedEarlier[0].CourseCode != "CT3002" {
		t.Fatalf("completed: %+v", item.CompletedEarlier)
	}
	if len(item.MissingMandatory) != 1 || item.MissingMandatory[0].CourseCode != "CT3003" || item.Status != ProgressNeedsAttention {
		t.Fatalf("missing: %+v", item)
	}
}

func TestRegistrationProgressShortGroup(t *testing.T) {
	term := []CourseRegistration{progressRow("CT3001", 4, "HK01", ResultPending), progressRow("CT3002", 4, "HK01", ResultPending), progressRow("CT3003", 6, "HK01", ResultPending)}
	// A choice passed in an earlier term is listed with the group but does not cover this term's minimum.
	earlier := []CourseRegistration{{CourseCode: "CT3102D", CourseName: "Chọn B", Credits: 2, YearStudy: "2024-2025", TermCode: "HK02", StudyUnitID: "a", ResultStatus: ResultPassed}}
	item := evaluate(progressPlan(), term, earlier, mainTerm)
	if len(item.ShortGroups) != 1 || item.ShortGroups[0].Code != "OPEN" || item.ShortGroups[0].RegisteredCredits != 0 || item.Status != ProgressNeedsAttention {
		t.Fatalf("%+v", item)
	}
	if passed := item.ShortGroups[0].PassedEarlier; len(passed) != 1 || passed[0].CourseCode != "CT3102D" || passed[0].RegisteredIn[0] != "2024-2025/HK02" {
		t.Fatalf("%+v", passed)
	}
}

func TestRegistrationProgressOutstandingDebts(t *testing.T) {
	full := []CourseRegistration{
		progressRow("CT3001", 4, "HK01", ResultPending), progressRow("CT3002", 4, "HK01", ResultPending),
		progressRow("CT3003", 4, "HK01", ResultPending), progressRow("CT3101", 2, "HK01", ResultPending),
	}
	earlier := []CourseRegistration{
		{CourseCode: "CT3001D", Credits: 4, YearStudy: "2024-2025", TermCode: "HK02", StudyUnitID: "a", ResultStatus: ResultFailed},
		{CourseCode: "CT2001", Credits: 3, YearStudy: "2024-2025", TermCode: "HK02", StudyUnitID: "b", ResultStatus: ResultAbsent},
		{CourseCode: "CT3102", Credits: 2, YearStudy: "2024-2025", TermCode: "HK02", StudyUnitID: "c", ResultStatus: ResultFailed},
	}
	debtPlan := curriculum.Document{Items: []curriculum.Item{{Code: "CT2001", Credits: 3, RegistrationRule: curriculum.RuleMandatory}}}
	item := StudentRegistrationProgress{Active: true}
	evaluateRegistrationProgress(&item, progressPlan(), full, earlier, nil, []curriculum.Document{debtPlan}, mainTerm)
	// CT3001 is retaken this term; the failed choice CT3102 is not owed.
	if len(item.OutstandingDebts) != 1 || item.OutstandingDebts[0].CourseCode != "CT2001" || item.Status != ProgressNeedsAttention {
		t.Fatalf("%+v", item.OutstandingDebts)
	}
	// An attempt from an earlier term still awaiting its result is a retake in progress.
	earlier = append(earlier, CourseRegistration{CourseCode: "CT2001", Credits: 3, YearStudy: "2025-2026", TermCode: "HK00", StudyUnitID: "d", ResultStatus: ResultPending})
	item = StudentRegistrationProgress{Active: true}
	evaluateRegistrationProgress(&item, progressPlan(), full, earlier, nil, []curriculum.Document{debtPlan}, mainTerm)
	if len(item.OutstandingDebts) != 0 || item.Status != ProgressOnTrack {
		t.Fatalf("%+v", item)
	}
}

// The credit load is only compared with the plan: courses outside it and extra credits are shown, not flagged.
func TestRegistrationProgressComparesOnlyWithPlan(t *testing.T) {
	term := []CourseRegistration{
		progressRow("CT3001", 4, "HK01", ResultPending), progressRow("CT3002", 4, "HK01", ResultPending),
		progressRow("CT3003", 4, "HK01", ResultPending), progressRow("CT3101", 2, "HK01", ResultPending),
		progressRow("CT9001", 3, "HK01", ResultPending), progressRow("CT9002", 12, "HK01", ResultPending),
	}
	item := evaluate(progressPlan(), term, nil, mainTerm)
	if item.Status != ProgressOnTrack || item.OutOfPlan != 2 || item.Credits != 29 || *item.PlanCredits != 14 {
		t.Fatalf("%+v", item)
	}
	noPlan := evaluate(curriculum.TermPlan{Status: curriculum.TermPlanNoPlan}, term[:1], nil, mainTerm)
	if noPlan.Status != ProgressUndetermined || noPlan.PlanCredits != nil || noPlan.OutOfPlan != 0 {
		t.Fatalf("%+v", noPlan)
	}
}

func TestRegistrationProgressWithoutRegistrations(t *testing.T) {
	earlier := []CourseRegistration{{CourseCode: "CT1001", Credits: 3, YearStudy: "2024-2025", TermCode: "HK02", StudyUnitID: "a", ResultStatus: ResultPassed}}
	item := evaluate(progressPlan(), nil, earlier, mainTerm)
	if item.Status != ProgressNotRegistered || item.Registered || len(item.MissingMandatory) != 3 || len(item.ShortGroups) != 1 {
		t.Fatalf("main term: %+v", item)
	}
	// Without any registration the student's file was never imported.
	if item = evaluate(progressPlan(), nil, nil, mainTerm); item.Status != ProgressNoData || len(item.MissingMandatory) != 0 {
		t.Fatalf("never imported: %+v", item)
	}
	summer := mainTerm
	summer.TermCode = "HK03"
	if item = evaluate(progressPlan(), nil, earlier, summer); item.Status != ProgressNotRequired {
		t.Fatalf("summer: %+v", item)
	}
	empty := mainTerm
	empty.TermHasData = false
	if item = evaluate(progressPlan(), nil, nil, empty); item.Status != ProgressNoData || len(item.MissingMandatory) != 0 {
		t.Fatalf("no data: %+v", item)
	}
	inactive := StudentRegistrationProgress{Active: false}
	evaluateRegistrationProgress(&inactive, progressPlan(), nil, nil, nil, nil, mainTerm)
	if inactive.Status != ProgressInactive {
		t.Fatalf("inactive: %+v", inactive)
	}
}
