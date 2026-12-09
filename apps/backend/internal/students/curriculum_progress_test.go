package students

import (
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
)

func credits(v float64) *float64 { return &v }

// A small framework: block A (R1, R2, R9 required), A2 non-accumulating (GD), block B choosing 6 of
// E1–E3, S1 required for the SOFTWARE_ENGINEERING track and T1 for the NETWORK track. R9 has no row
// in the applied curriculum yet.
func progressProgram() curriculum.ProgressProgram {
	return curriculum.ProgressProgram{
		Status: curriculum.ProgramFound, Scope: curriculum.ScopeTrack, Track: "SOFTWARE_ENGINEERING", Parts: []string{"CT-PM"},
		Framework: curriculum.Document{
			GraduationCredits: credits(15),
			Blocks: []curriculum.Block{
				{Code: "A", Name: "Đại cương", Credits: credits(9)}, {Code: "A2", Parent: "A", Name: "GDTC", Credits: credits(1), NonAccumulating: true},
				{Code: "B", Name: "Chuyên nghiệp", Credits: credits(6)},
			},
			Items: []curriculum.Item{
				{Code: "R1", Name: "Nhập môn", Credits: 3, Requirement: "REQUIRED", Block: "A"},
				{Code: "R2", Name: "Toán", Credits: 4, Requirement: "REQUIRED", Block: "A"},
				{Code: "R9", Name: "Thiếu trong CTĐT", Credits: 2, Requirement: "REQUIRED", Block: "A"},
				{Code: "GD", Name: "Thể chất", Credits: 1, Requirement: "REQUIRED", Block: "A2", NonAccumulating: true},
				{Code: "E1", Name: "Tự chọn 1", Credits: 3, Requirement: "ELECTIVE", Block: "B"},
				{Code: "E2", Name: "Tự chọn 2", Credits: 3, Requirement: "ELECTIVE", Block: "B"},
				{Code: "E3", Name: "Tự chọn 3", Credits: 3, Requirement: "ELECTIVE", Block: "B"},
				{Code: "S1", Name: "Phần mềm", Credits: 3, Requirement: "REQUIRED", Block: "B", Track: "SOFTWARE_ENGINEERING"},
				{Code: "T1", Name: "Mạng", Credits: 3, Requirement: "REQUIRED", Block: "B", Track: "NETWORK"},
			},
			Selections: []curriculum.Selection{{Code: "B", Block: "B", Minimum: credits(6), Eligible: []string{"E1", "E2", "E3"}}},
		},
		Courses: map[string]curriculum.ProgramCourse{
			"R1": {FrameworkCode: "R1", Semester: 1}, "X2": {FrameworkCode: "R2", Semester: 2},
			"G1": {FrameworkCode: "GD", Semester: 1}, "G2": {FrameworkCode: "GD", Semester: 1},
			"E1": {FrameworkCode: "E1", Semester: 2}, "E2": {FrameworkCode: "E2", Semester: 3}, "E3": {FrameworkCode: "E3", Semester: 3},
			"S1": {FrameworkCode: "S1", Semester: 3}, "T1": {FrameworkCode: "T1", Semester: 3},
		},
		Schedule: []curriculum.ScheduledTerm{
			{AcademicTermID: 1, YearCode: "2022-2023", TermCode: "HK01", Semester: 1, Credits: 3},
			{AcademicTermID: 2, YearCode: "2022-2023", TermCode: "HK02", Semester: 2, Credits: 7},
			{AcademicTermID: 4, YearCode: "2023-2024", TermCode: "HK01", Semester: 3, Credits: 6},
		},
	}
}

func attempt(code string, credits float64, year, term, result string) CourseRegistration {
	return CourseRegistration{CourseCode: code, CourseName: code, Credits: credits, YearStudy: year, TermCode: term, ResultStatus: result}
}

func progressRows() []CourseRegistration {
	gd := attempt("G2D", 1, "2022-2023", "HK02", ResultPassed)
	gd.IsNonAccumulating = true
	civic := attempt("SHCD-1", 0, "2022-2023", "HK01", ResultPending)
	civic.IsCivicActivity = true
	return []CourseRegistration{
		attempt("R1D", 3, "2022-2023", "HK01", ResultPassed), civic,
		attempt("X2", 4, "2022-2023", "HK02", ResultFailed), gd, attempt("E1", 3, "2022-2023", "HK02", ResultPassed),
		attempt("E2", 3, "2023-2024", "HK01", ResultPending), attempt("T1", 3, "2023-2024", "HK01", ResultPassed), attempt("Z9", 3, "2023-2024", "HK01", ResultPassed),
		attempt("S1", 3, "2023-2024", "HK01", ResultPassed),
		attempt("X2", 4, "2023-2024", "HK02", ResultPassed),
	}
}

func evaluateProgress(program curriculum.ProgressProgram, rows []CourseRegistration, year, term string) CurriculumProgressDetail {
	item := CurriculumProgressDetail{CurriculumProgressSummary: CurriculumProgressSummary{Active: true}}
	evaluateCurriculumProgress(&item, program, rows, year, term)
	return item
}

func requirementByCode(t *testing.T, item CurriculumProgressDetail, code string) CurriculumRequirement {
	t.Helper()
	for _, r := range item.Requirements {
		if r.CourseCode == code {
			return r
		}
	}
	t.Fatalf("requirement %s not found in %+v", code, item.Requirements)
	return CurriculumRequirement{}
}

func TestCurriculumProgressAgainstFramework(t *testing.T) {
	item := evaluateProgress(progressProgram(), progressRows(), "2023-2024", "HK01")
	if item.EvaluationSemester == nil || *item.EvaluationSemester != 3 {
		t.Fatalf("semester %v", item.EvaluationSemester)
	}
	// A course with another code reaches the framework through its mapping; the later pass is ignored.
	if r := requirementByCode(t, item, "R2"); r.Status != RequirementNotPassed || len(r.Attempts) != 1 || r.Semester != 2 || r.Track != "" {
		t.Fatalf("R2: %+v", r)
	}
	if r := requirementByCode(t, item, "R1"); r.Status != RequirementCompleted || r.Attempts[0].CourseCode != "R1D" {
		t.Fatalf("R1: %+v", r)
	}
	if r := requirementByCode(t, item, "GD"); r.Status != RequirementCompleted || !r.NonAccumulating {
		t.Fatalf("GD: %+v", r)
	}
	// The applied curriculum is checked toward the framework only: a framework course it does not offer
	// yet is not taken, not a data issue.
	if r := requirementByCode(t, item, "R9"); r.Status != RequirementNotTaken || r.Semester != 0 {
		t.Fatalf("R9: %+v", r)
	}
	if r := requirementByCode(t, item, "S1"); r.Status != RequirementCompleted || r.Track != "SOFTWARE_ENGINEERING" {
		t.Fatalf("S1: %+v", r)
	}
	group := item.Groups[0]
	if group.Status != GroupShort || group.EarnedCredits != 3 || group.InProgressCredits != 3 || group.OfferedCredits != 9 {
		t.Fatalf("group: %+v", group)
	}
	// The common part requires R1, R2, R9 and the group minimum; the track requires S1.
	if item.CommonCountedCredits != 6 || item.CommonRequiredCredits != 15 || item.TrackCountedCredits != 3 || item.TrackRequiredCredits != 3 || item.CountedCredits != 9 {
		t.Fatalf("parts: %+v", item.CurriculumProgressSummary)
	}
	if item.PassedCredits != 15 || item.InProgressCredits != 3 || *item.GraduationCredits != 15 {
		t.Fatalf("credits passed %v in progress %v", item.PassedCredits, item.InProgressCredits)
	}
	if len(item.OutsideProgram) != 1 || item.OutsideProgram[0].CourseCode != "Z9" || len(item.OutsideTrack) != 1 || item.OutsideTrack[0].FrameworkCode != "T1" {
		t.Fatalf("outside: %+v %+v", item.OutsideProgram, item.OutsideTrack)
	}
	if item.RemainingRequired != 2 || item.RemainingGroups != 1 || item.DataIssues != 0 || item.Status != CurriculumInProgress {
		t.Fatalf("summary: %+v issues %+v", item.CurriculumProgressSummary, item.Issues)
	}
	// The non-accumulating GDTC block stays out of its parent's credits; an unnamed group takes its block's name.
	if item.Groups[0].Name != "Chuyên nghiệp" || item.Blocks[0].CountedCredits != 3 || item.Blocks[0].Completed || item.Blocks[1].CountedCredits != 1 || !item.Blocks[1].Completed || item.Blocks[2].CountedCredits != 6 || item.Blocks[2].Completed {
		t.Fatalf("blocks: %+v", item.Blocks)
	}
}

// A common curriculum is compared with the common part only: track rows are neither required nor
// counted, and courses mapped to them stay outside.
func TestCurriculumProgressCommonScope(t *testing.T) {
	program := progressProgram()
	program.Scope, program.Track = curriculum.ScopeCommon, ""
	item := evaluateProgress(program, progressRows(), "2023-2024", "HK01")
	for _, r := range item.Requirements {
		if r.Track != "" {
			t.Fatalf("track requirement in the common scope: %+v", r)
		}
	}
	if item.Scope != curriculum.ScopeCommon || item.CommonCountedCredits != 6 || item.CommonRequiredCredits != 15 || item.TrackCountedCredits != 0 || item.TrackRequiredCredits != 0 || item.CountedCredits != 6 {
		t.Fatalf("common scope: %+v", item.CurriculumProgressSummary)
	}
	if len(item.OutsideTrack) != 2 || item.Status != CurriculumInProgress {
		t.Fatalf("outside track %+v status %s", item.OutsideTrack, item.Status)
	}
}

func TestCurriculumProgressAtEarlierTerm(t *testing.T) {
	item := evaluateProgress(progressProgram(), progressRows(), "2022-2023", "HK01")
	if r := requirementByCode(t, item, "R2"); r.Status != RequirementNotTaken {
		t.Fatalf("R2: %+v", r)
	}
	// GD passed only in the next term.
	if r := requirementByCode(t, item, "GD"); r.Status != RequirementNotTaken {
		t.Fatalf("GD: %+v", r)
	}
	if *item.EvaluationSemester != 1 || item.Status != CurriculumInProgress || item.PassedCredits != 3 || item.CountedCredits != 3 {
		t.Fatalf("summary: %+v", item.CurriculumProgressSummary)
	}
}

func TestCurriculumProgressCompleted(t *testing.T) {
	gd := attempt("G1D", 1, "2022-2023", "HK01", ResultPassed)
	gd.IsNonAccumulating = true
	program := progressProgram()
	program.Framework.Items = append(program.Framework.Items[:2], program.Framework.Items[3:]...)
	rows := []CourseRegistration{attempt("R1", 3, "2022-2023", "HK01", ResultPassed), gd, attempt("E1", 3, "2022-2023", "HK02", ResultPassed),
		attempt("X2", 4, "2022-2023", "HK02", ResultPassed), attempt("E2", 3, "2023-2024", "HK01", ResultPassed), attempt("E3", 3, "2023-2024", "HK01", ResultPassed),
		attempt("S1", 3, "2023-2024", "HK01", ResultPassed)}
	item := evaluateProgress(program, rows, "2023-2024", "HK01")
	// Electives above the group minimum do not raise credits counted toward the framework.
	if item.Status != CurriculumCompleted || item.CountedCredits != 16 || item.PassedCredits != 19 || item.Groups[0].Status != GroupMet {
		t.Fatalf("completed: %+v", item.CurriculumProgressSummary)
	}
}

// A course added to an elective group counts toward it with the applied curriculum's credits; an
// addition to a group of another track stays outside the track.
func TestCurriculumProgressCountsAddedElective(t *testing.T) {
	program := progressProgram()
	program.Framework.Selections = append(program.Framework.Selections, curriculum.Selection{Code: "B-NET", Block: "B", Track: "NETWORK", Minimum: credits(3)})
	program.Courses["N1"] = curriculum.ProgramCourse{Selection: "B", Code: "N1", Name: "Học phần mới", Credits: 3, Semester: 2}
	program.Courses["N2"] = curriculum.ProgramCourse{Selection: "B-NET", Code: "N2", Name: "Mạng mới", Credits: 3, Semester: 3}
	rows := append(progressRows(), attempt("N1", 3, "2022-2023", "HK02", ResultPassed), attempt("N2", 3, "2023-2024", "HK01", ResultPassed))
	item := evaluateProgress(program, rows, "2023-2024", "HK01")
	if len(item.Groups) != 1 {
		t.Fatalf("groups: %+v", item.Groups)
	}
	group := item.Groups[0]
	added := group.Courses[len(group.Courses)-1]
	if added.CourseCode != "N1" || added.Status != RequirementCompleted || added.Semester != 2 || len(added.Attempts) != 1 {
		t.Fatalf("added course: %+v", added)
	}
	if group.Status != GroupMet || group.EarnedCredits != 6 || group.OfferedCredits != 12 {
		t.Fatalf("group: %+v", group)
	}
	if len(item.OutsideTrack) != 2 || item.OutsideTrack[1].CourseCode != "N2" || item.OutsideTrack[1].FrameworkCode != "B-NET" {
		t.Fatalf("outside track: %+v", item.OutsideTrack)
	}
	for _, c := range item.OutsideProgram {
		if c.CourseCode == "N1" {
			t.Fatal("added course reported outside the program")
		}
	}
}

func TestCurriculumProgressUndeterminedCases(t *testing.T) {
	item := evaluateProgress(curriculum.ProgressProgram{Status: curriculum.ProgramNotFound}, progressRows(), "2023-2024", "HK01")
	if item.Status != CurriculumUndetermined || item.PassedCredits != 15 || item.Issues[0].Kind != curriculum.ProgramNotFound {
		t.Fatalf("no program: %+v %+v", item.CurriculumProgressSummary, item.Issues)
	}
	if item := evaluateProgress(progressProgram(), nil, "2023-2024", "HK01"); item.Status != CurriculumNoData {
		t.Fatalf("no data: %s", item.Status)
	}
	program := progressProgram()
	program.Schedule = nil
	item = evaluateProgress(program, progressRows(), "2023-2024", "HK01")
	if item.EvaluationSemester != nil || item.Status != CurriculumInProgress || item.Issues[len(item.Issues)-1].Kind != "NO_SCHEDULE" {
		t.Fatalf("no schedule: %+v %+v", item.CurriculumProgressSummary, item.Issues)
	}
}
