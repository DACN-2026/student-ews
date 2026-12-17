package academicwarning

import (
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
)

func TestProgramElectiveGroups(t *testing.T) {
	six := 6.0
	program := curriculum.ProgressProgram{
		Status: curriculum.ProgramFound,
		Track:  "SOFTWARE_ENGINEERING",
		Framework: curriculum.Document{
			Items: []curriculum.Item{
				{Code: "F1", Requirement: "ELECTIVE"}, {Code: "F2", Requirement: "ELECTIVE"},
				{Code: "F3", Requirement: "REQUIRED"}, {Code: "F4", Requirement: "ELECTIVE", Track: "NETWORK"},
			},
			Selections: []curriculum.Selection{
				{Code: "G1", Name: "Tự chọn 1", Minimum: &six, Eligible: []string{"F1", "F2", "F3"}},
				{Code: "G2", Track: "NETWORK", Eligible: []string{"F1", "F4"}},
			},
		},
		Courses: map[string]curriculum.ProgramCourse{
			"CT1": {FrameworkCode: "F1"}, "CT2": {FrameworkCode: "F2"}, "CT3": {FrameworkCode: "F3"}, "CT9": {Selection: "G1"},
		},
	}
	groups := ProgramElectiveGroups(program)
	// The network group is outside the track, and a course required for the track is no choice.
	for base, want := range map[string]int{"CT1": 1, "CT2": 1, "CT3": 0, "CT9": 1} {
		if got := len(groups.Of[base]); got != want {
			t.Fatalf("%s groups %v, want %d", base, groups.Of[base], want)
		}
	}
	if minimum, set := groups.Minimum["G1"]; !set || minimum != 6 {
		t.Fatalf("minimum: %v", groups.Minimum)
	}
	if groups.Names["G1"] != "Tự chọn 1" {
		t.Fatalf("names: %v", groups.Names)
	}
	if missing := ProgramElectiveGroups(curriculum.ProgressProgram{Status: curriculum.ProgramNotFound}); missing.Of != nil {
		t.Fatalf("unknown program: %+v", missing)
	}
	// A common part without a track keeps the groups outside any track, named after their block.
	program.Status, program.Track = curriculum.ProgramNoTrack, ""
	program.Framework.Blocks = []curriculum.Block{{Code: "B", Name: "Tự chọn cơ sở"}}
	program.Framework.Selections = append(program.Framework.Selections, curriculum.Selection{Code: "G3", Block: "B", Eligible: []string{"F2"}})
	common := ProgramElectiveGroups(program)
	if len(common.Of["CT1"]) != 1 || len(common.Of["CT2"]) != 2 || common.Names["G3"] != "Tự chọn cơ sở" {
		t.Fatalf("common part: %+v", common)
	}
}

func TestDebtCourses(t *testing.T) {
	groups := ElectiveGroups{Of: map[string][]string{"CT1": {"G1"}, "CT2": {"G1"}, "CT5": {"G2"}}, Names: map[string]string{"G1": "Tự chọn 1", "G2": "Tự chọn 2"}}
	attempts := []DebtAttempt{
		{"CT1", "Môn 1", "FAILED", 3}, {"CT2", "Môn 2", "PASSED", 3},
		{"CT3", "Môn 3", "ABSENT", 2}, {"CT4", "Môn 4", "FAILED", 4},
		{"CT5", "Môn 5", "FAILED", 3}, {"CT6", "Môn 6", "FAILED", 3}, {"CT6D", "Môn 6", "PASSED", 3},
	}
	debts := debtCourses(attempts, []Recognition{{"EXEMPT", "CT3D", "Môn 3", 2}}, groups)
	want := map[string]string{"CT1": DebtReplaced, "CT3": DebtRecognized, "CT4": DebtOutstanding, "CT5": DebtOutstanding}
	if len(debts) != len(want) {
		t.Fatalf("debts: %+v", debts)
	}
	for _, d := range debts {
		if want[d.Code] != d.Status {
			t.Fatalf("%s: %+v", d.Code, d)
		}
	}
	if debts[0].Note != "Thay bằng CT2 Môn 2 (đạt), cùng nhóm tự chọn Tự chọn 1." || debts[1].Note != "Miễn CT3D." {
		t.Fatalf("notes: %+v", debts)
	}
	// A recognized course in the same group also replaces a failed elective.
	debts = debtCourses([]DebtAttempt{{"CT5", "Môn 5", "FAILED", 3}}, []Recognition{{"TRANSFER", "CT7", "Môn 7", 3}}, ElectiveGroups{Of: map[string][]string{"CT5": {"G2"}, "CT7": {"G2"}}, Names: map[string]string{"G2": "Tự chọn 2"}})
	if len(debts) != 1 || debts[0].Status != DebtReplaced || debts[0].Note != "Thay bằng CT7 Môn 7 (Chuyển điểm), cùng nhóm tự chọn Tự chọn 2." {
		t.Fatalf("recognized replacement: %+v", debts)
	}
}

// A group short of its minimum is not made up for by one passed course: what is short stays owed.
func TestDebtCoursesGroupMinimum(t *testing.T) {
	groups := ElectiveGroups{Of: map[string][]string{"CT1": {"G1"}, "CT2": {"G1"}, "CT8": {"G1"}, "CT9": {"G1"}}, Names: map[string]string{"G1": "Tự chọn 1"}}
	failed := []DebtAttempt{{"CT1", "Môn 1", "FAILED", 3}, {"CT8", "Môn 8", "ABSENT", 3}}
	passed := DebtAttempt{"CT2", "Môn 2", "PASSED", 3}
	owed := func(minimum float64, attempts []DebtAttempt, recognitions []Recognition) (total float64) {
		groups.Minimum = map[string]float64{"G1": minimum}
		for _, d := range debtCourses(attempts, recognitions, groups) {
			if d.Status == DebtOutstanding {
				total += d.Credits
			}
		}
		return total
	}
	with := append([]DebtAttempt{passed}, failed...)
	for name, got := range map[string][2]float64{
		"group met":                   {owed(3, with, nil), 0},
		"one course short":            {owed(6, with, nil), 3},
		"part of a course short":      {owed(5, with, nil), 3},
		"both short":                  {owed(12, with, nil), 6},
		"a recognition fills it":      {owed(6, with, []Recognition{{"EXEMPT", "CT9", "Môn 9", 3}}), 0},
		"nothing passed in the group": {owed(3, failed, nil), 6},
		"a retake counts once":        {owed(6, append(with, DebtAttempt{"CT2D", "Môn 2", "PASSED", 3}), nil), 3},
	} {
		if got[0] != got[1] {
			t.Errorf("%s: owed %v, want %v", name, got[0], got[1])
		}
	}
}

func TestOutstandingEvidenceListsCourses(t *testing.T) {
	f := Facts{TermCode: "HK01", IsActive: true, RegistrationCount: 1, RegisteredCredits: 3, OutstandingCredits: 4, NoProgram: true,
		DebtCourses: []DebtCourse{{Code: "CT3", Credits: 2, Status: DebtRecognized}, {Code: "CT4", Credits: 4, Status: DebtOutstanding}}}
	for _, e := range Evaluate(f, defaultConfig()).Evidence {
		if e.Type != OutstandingFailedCredits {
			continue
		}
		if len(e.Courses) != 2 || e.Detail != "Nợ đọng 4 TC, ngưỡng trên 24 TC. Đã xóa nợ 1 học phần (miễn, chuyển điểm hoặc thay bằng học phần cùng nhóm tự chọn). Chưa xác định được CTĐT áp dụng nên chưa xét thay thế học phần tự chọn." {
			t.Fatalf("evidence: %+v", e)
		}
		return
	}
	t.Fatal("missing outstanding evidence")
}
