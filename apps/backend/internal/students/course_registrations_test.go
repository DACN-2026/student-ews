package students

import (
	"errors"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
)

func registrationRowJSON(overrides string) string {
	base := `"StudentID":"900001","StudentName":"SINH VIÊN MẪU","ClassStudentID":"CTK46A","StudyProgramID":"CQ22CT-PM","YearStudy":"2022-2023","TermID":"HK01","StudyUnitID":"22120CT1101","ScheduleStudyUnitID":"22120CT110102","CurriculumID":"20CT1101","CurriculumName":"Nhập môn","Credits":"3","CurriculumGroupID":"nc","NotScore":"0","NotComputeAverageScore":false`
	if overrides != "" {
		base += "," + overrides
	}
	return "{" + base + "}"
}

func registrationFileJSON(rows ...string) string {
	return `[{"NamHoc":"2022-2023","DanhSachDiem":[{"HocKy":"HK01","DanhSachDiemHK":[` + strings.Join(rows, ",") + `]}]}]`
}

func TestReadCourseRegistrationFileRejectsUnusableFiles(t *testing.T) {
	for name, contents := range map[string]string{
		"empty":     "",
		"blank":     "  \n",
		"not array": `{"NamHoc":"2022-2023"}`,
		"no rows":   `[]`,
		"no terms":  `[{"NamHoc":"2022-2023","DanhSachDiem":[]}]`,
		"broken":    `[{`,
	} {
		if _, _, err := readCourseRegistrationFile([]byte(contents)); !errors.Is(err, ErrInvalid) {
			t.Fatalf("%s: %v", name, err)
		}
	}
}

func TestReadCourseRegistrationFileReportsRowIssues(t *testing.T) {
	for name, row := range map[string]string{
		"missing field": `{"StudentID":"900001"}`,
		"other year":    registrationRowJSON(`"YearStudy":"2023-2024"`),
		"other term":    registrationRowJSON(`"TermID":"HK02"`),
		"bad credits":   registrationRowJSON(`"Credits":"ba"`),
		"negative":      registrationRowJSON(`"Credits":"-1"`),
		"bad not score": registrationRowJSON(`"NotScore":"2"`),
		"no flag":       strings.Replace(registrationRowJSON(""), `,"NotComputeAverageScore":false`, "", 1),
		"wrong type":    registrationRowJSON(`"Credits":3`),
	} {
		sources, issues, err := readCourseRegistrationFile([]byte(registrationFileJSON(registrationRowJSON(""), row)))
		if err != nil || len(sources) != 1 || len(issues) != 1 || issues[0].Row != 2 {
			t.Fatalf("%s: %v %v %v", name, sources, issues, err)
		}
	}
}

func TestReadCourseRegistrationFileIgnoresOtherSourceFields(t *testing.T) {
	row := registrationRowJSON(`"MobilePhone":"0900000000","DiemTK_10":"8.8","Dat_HK":13,"NamHoc":"1","HocKy":"1"`)
	sources, issues, err := readCourseRegistrationFile([]byte(registrationFileJSON(row)))
	if err != nil || len(issues) != 0 || len(sources) != 1 {
		t.Fatal(sources, issues, err)
	}
}

func TestCourseRegistrationResult(t *testing.T) {
	for _, test := range []struct {
		notScore, isPass, grade, want string
		recognized                    bool
	}{
		{"1", "", "", ResultPending, true},
		{"0", "x", "D", ResultPassed, true},
		{"0", "", "F", ResultFailed, true},
		{"0", "", "VT", ResultAbsent, true},
		{"0", "", "", ResultNoResult, true},
		{"0", "", "M", ResultNoResult, false},
	} {
		got, recognized := courseRegistrationResult(courseRegistrationSource{NotScore: test.notScore, IsPass: test.isPass, Grade: test.grade})
		if got != test.want || recognized != test.recognized {
			t.Fatalf("%+v: %s %v", test, got, recognized)
		}
	}
}

func TestCompareRegistrationsMarksRepeats(t *testing.T) {
	attempt := func(unit, code, year, status string) CourseRegistration {
		return CourseRegistration{StudyUnitID: unit, CourseCode: code, YearStudy: year, TermCode: "HK01", ResultStatus: status}
	}
	term := []CourseRegistration{
		attempt("24A", "20CT2203", "2024-2025", ResultFailed),
		attempt("24B", "20CT2102D", "2024-2025", ResultPassed),
		attempt("24C", "20CT8888", "2024-2025", ResultPassed),
		{StudyUnitID: "24D", CourseCode: "SHCD-CK2", YearStudy: "2024-2025", TermCode: "HK01", IsCivicActivity: true},
	}
	other := []CourseRegistration{
		attempt("25A", "20CT2203", "2025-2026", ResultPassed),
		attempt("23A", "20CT2203", "2023-2024", ResultAbsent),
		attempt("23B", "20CT2102", "2023-2024", ResultPassed),
		{StudyUnitID: "23D", CourseCode: "SHCD-CK2", YearStudy: "2023-2024", TermCode: "HK01", IsCivicActivity: true},
	}
	items := CompareRegistrations(curriculum.Document{}, term, other).Items
	if got := items[0]; got.Attempt != 2 || got.AttemptTotal != 3 || got.AttemptKind != AttemptRetake || got.PlanStatus != RegistrationRepeat {
		t.Fatalf("retake: %+v", got)
	}
	if got := items[1]; got.Attempt != 2 || got.AttemptKind != AttemptImprovement || got.PlanStatus != RegistrationRepeat {
		t.Fatalf("improvement across the D suffix: %+v", got)
	}
	if got := items[2]; got.Attempt != 1 || got.AttemptKind != "" || got.PlanStatus != RegistrationOutOfPlan {
		t.Fatalf("first attempt stays out of plan: %+v", got)
	}
	if got := items[3]; got.Attempt != 0 || got.PlanStatus != RegistrationActivity {
		t.Fatalf("civic activity is never an attempt: %+v", got)
	}
}

func TestNotPassedCourses(t *testing.T) {
	row := func(code, year, status string) CourseRegistration {
		return CourseRegistration{CourseCode: code, CourseName: code, Credits: 3, YearStudy: year, TermCode: "HK01", ResultStatus: status}
	}
	plans := []curriculum.Document{
		{Items: []curriculum.Item{{Code: "20CT0002", RegistrationRule: curriculum.RuleGroupChoice}, {Code: "20CT0006", RegistrationRule: curriculum.RuleMandatory}}},
		{Items: []curriculum.Item{{Code: "20CT0006", RegistrationRule: curriculum.RuleGroupChoice}, {Code: "GROUP", RowType: "GROUP_PLACEHOLDER", Members: []string{"20CT0007"}, RegistrationRule: curriculum.RuleGroupChoice}}},
	}
	got := NotPassedCourses([]CourseRegistration{
		row("20CT0001", "2023-2024", ResultFailed), row("20CT0001", "2024-2025", ResultPassed),
		row("20CT0002", "2024-2025", ResultFailed), row("20CT0002", "2023-2024", ResultAbsent),
		row("20CT0003D", "2023-2024", ResultAbsent), row("20CT0003D", "2026-2027", ResultPending),
		row("20CT0004", "2026-2027", ResultPending),
		row("20CT0005", "2023-2024", ResultUnrecorded), row("20CT0005", "2024-2025", ResultFailed),
		row("20CT0006D", "2023-2024", ResultNoResult),
		row("20CT0007", "2023-2024", ResultFailed),
		{CourseCode: "SHCD-CK1", IsCivicActivity: true, ResultStatus: ResultNoResult},
	}, plans)
	codes := []string{}
	for _, course := range got {
		codes = append(codes, course.CourseCode)
	}
	if strings.Join(codes, " ") != "20CT0006D 20CT0002 20CT0003D 20CT0007" {
		t.Fatal(codes)
	}
	if got[0].PlanRule != curriculum.RuleMandatory || got[1].PlanRule != curriculum.RuleGroupChoice || got[2].PlanRule != "" || got[3].PlanRule != curriculum.RuleGroupChoice {
		t.Fatalf("rules: %+v", got)
	}
	if got[1].Attempts[0].ResultStatus != ResultAbsent || got[1].Retaking || !got[2].Retaking {
		t.Fatalf("attempts: %+v", got)
	}
}

func TestCleanCourseName(t *testing.T) {
	got := cleanCourseName(`Giáo dục thể chất 1 (Thực hành) <span style="color:red">*</span>`)
	if got != "Giáo dục thể chất 1 (Thực hành)" {
		t.Fatal(got)
	}
}

func TestCourseRegistrationUnitRule(t *testing.T) {
	if !courseRegistrationUnitFollowsRule("22120CT1101", "2022-2023", "HK01", "20CT1101") || courseRegistrationUnitFollowsRule("23120CT1101", "2022-2023", "HK01", "20CT1101") {
		t.Fatal("unit rule")
	}
}

func comparisonPlan() curriculum.Document {
	six, unknownMinimum := 3.0, (*float64)(nil)
	one := 1.0
	return curriculum.Document{
		Items: []curriculum.Item{
			{Code: "20CT3101", Name: "Bắt buộc có D", Credits: 3, RegistrationRule: curriculum.RuleMandatory},
			{Code: "QP2103D", Name: "Khác tín chỉ", Credits: 1.5, RegistrationRule: curriculum.RuleMandatory},
			{Code: "20CT9000", Name: "Bắt buộc chưa đăng ký", Credits: 3, RegistrationRule: curriculum.RuleMandatory},
			{Code: "TC1002D/TC1004D", Name: "GDTC", RowType: "GROUP_PLACEHOLDER", Members: []string{"TC1002D", "TC1004D"}, Credits: 1, SelectionGroup: "PHYSICAL", RegistrationRule: curriculum.RuleGroupChoice},
			{Code: "20CT7001", Name: "Tự chọn đã chọn", Credits: 2, SelectionGroup: "GENERAL", RegistrationRule: curriculum.RuleGroupChoice},
			{Code: "20CT7002", Name: "Tự chọn chưa chọn", Credits: 3, SelectionGroup: "GENERAL", RegistrationRule: curriculum.RuleGroupChoice},
			{Code: "20CT7003", Name: "Nhóm chưa có chỉ tiêu", Credits: 3, SelectionGroup: "OPEN", RegistrationRule: curriculum.RuleGroupChoice},
		},
		Selections: []curriculum.Selection{
			{Code: "PHYSICAL", Name: "GDTC", Minimum: &one},
			{Code: "GENERAL", Name: "Tự chọn", Minimum: &six},
			{Code: "OPEN", Name: "Mở", Minimum: unknownMinimum},
		},
	}
}

func TestCompareRegistrations(t *testing.T) {
	term := []CourseRegistration{
		{CourseCode: "20CT3101D", Credits: 3},
		{CourseCode: "QP2103D", Credits: 2, IsNonAccumulating: true},
		{CourseCode: "TC1004D", Credits: 1, IsNonAccumulating: true},
		{CourseCode: "TC1002D", Credits: 1, IsNonAccumulating: true},
		{CourseCode: "20CT7001", Credits: 2},
		{CourseCode: "SHCD-CK1", IsCivicActivity: true, IsNonAccumulating: true},
		{CourseCode: "20CT8888", Credits: 3},
	}
	other := []CourseRegistration{{CourseCode: "20CT9000D", YearStudy: "2021-2022", TermCode: "HK02"}}
	result := CompareRegistrations(comparisonPlan(), term, other)
	want := []string{RegistrationInPlan, RegistrationInPlan, RegistrationInPlan, RegistrationInPlan, RegistrationInPlan, RegistrationActivity, RegistrationOutOfPlan}
	for n, status := range want {
		if result.Items[n].PlanStatus != status {
			t.Fatalf("item %d: %s want %s", n, result.Items[n].PlanStatus, status)
		}
	}
	if result.Items[0].CreditsDiffer || !result.Items[1].CreditsDiffer || *result.Items[1].PlanCredits != 1.5 {
		t.Fatalf("credits: %+v", result.Items[:2])
	}
	if len(result.MissingMandatory) != 1 || result.MissingMandatory[0].CourseCode != "20CT9000" || len(result.MissingMandatory[0].RegisteredIn) != 1 || result.MissingMandatory[0].RegisteredIn[0] != "2021-2022/HK02" {
		t.Fatalf("missing: %+v", result.MissingMandatory)
	}
	groups := map[string]SelectionGroupProgress{}
	for _, group := range result.Groups {
		groups[group.Code] = group
	}
	// Two PE members registered still count the choice row's credit once.
	if groups["PHYSICAL"].RegisteredCredits != 1 || groups["PHYSICAL"].Status != GroupMet {
		t.Fatalf("physical: %+v", groups["PHYSICAL"])
	}
	if groups["GENERAL"].RegisteredCredits != 2 || groups["GENERAL"].Status != GroupShort {
		t.Fatalf("general: %+v", groups["GENERAL"])
	}
	if groups["OPEN"].Status != GroupUnknown {
		t.Fatalf("open: %+v", groups["OPEN"])
	}
}

func TestRegistrationCreditTotals(t *testing.T) {
	totals := registrationCreditTotals([]CourseRegistration{{Credits: 3}, {Credits: 2, IsNonAccumulating: true}})
	if totals.Total != 5 || totals.Accumulating != 3 || totals.NonAccumulating != 2 {
		t.Fatal(totals)
	}
}

func TestSummarizeComparison(t *testing.T) {
	summary := summarizeComparison(RegistrationComparison{
		Status:           curriculum.TermPlanFound,
		Items:            []ComparedRegistration{{PlanStatus: RegistrationOutOfPlan}, {PlanStatus: RegistrationInPlan, CreditsDiffer: true}, {PlanStatus: RegistrationActivity}},
		MissingMandatory: []MissingPlanCourse{{}},
		Groups:           []SelectionGroupProgress{{Status: GroupShort}, {Status: GroupMet}, {Status: GroupUnknown}},
	})
	if summary.OutOfPlan != 1 || summary.CreditsDiffer != 1 || summary.MissingMandatory != 1 || summary.ShortGroups != 1 || summary.ReviewCount != 4 {
		t.Fatalf("%+v", summary)
	}
	if none := summarizeComparison(RegistrationComparison{Status: curriculum.TermPlanNoPlan, Items: []ComparedRegistration{{}}}); none.ReviewCount != 0 || none.Status != curriculum.TermPlanNoPlan {
		t.Fatalf("%+v", none)
	}
}
