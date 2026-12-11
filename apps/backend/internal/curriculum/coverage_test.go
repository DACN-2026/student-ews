package curriculum

import (
	"fmt"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5/pgtype"
	"strconv"
	"strings"
	"testing"
)

func TestPartialCurriculumMappingIssues(t *testing.T) {
	d, err := Parse(fixture(t, "applied-curriculum-cq22ct-import.json"), "APPLIED", "")
	if err != nil {
		t.Fatal(err)
	}
	targets := []db.CurriculumItem{{ID: 10}, {ID: 20}}
	mappings := []db.CurriculumMapping{}
	for index := range d.Items {
		mappings = append(mappings, db.CurriculumMapping{ItemIndex: int32(index), FrameworkItemID: pgtype.Int8{Int64: 10, Valid: true}, Status: "CONFIRMED_EQUIVALENT", Evidence: "Decision"})
	}
	if got := MappingIssues(d, targets, nil, mappings); len(got) != 0 {
		t.Fatalf("fully mapped partial program blocked: %+v", got)
	}
	mappings[0].Status = "POSSIBLE_MATCH"
	mappings[1].Status = "REJECTED"
	mappings[2].FrameworkItemID = pgtype.Int8{Int64: 999, Valid: true}
	// Evidence is optional: an approved decision without it still counts.
	mappings[3].Evidence = " "
	issues := MappingIssues(d, targets, nil, mappings)
	if len(issues) != 3 {
		t.Fatalf("invalid mapping accepted: %+v", issues)
	}
	for index, i := range issues {
		if i.Index != index || i.Severity != "BLOCKER" {
			t.Fatalf("unexpected issue: %+v", i)
		}
	}
}

func TestAppliedValidationIgnoresFrameworkAndSourceTotals(t *testing.T) {
	d, err := Parse(fixture(t, "applied-curriculum-cq22ct-import.json"), "APPLIED", "")
	if err != nil {
		t.Fatal(err)
	}
	d.Selections = []Selection{{Code: "UNVERIFIED"}}
	d.Blocks = []Block{{Code: "INVALID", Parent: "UNKNOWN"}}
	d.Summaries = []SemesterSummary{{Semester: 1, Total: 999}}
	for _, i := range Validate(d) {
		if i.Key == "selection:UNVERIFIED" || i.Key == "parent:INVALID" || i.Key == "summary:0" {
			t.Fatalf("partial program blocked by framework/source totals: %+v", i)
		}
	}
	d.Items[0].Credits = -1
	found := false
	for _, i := range Validate(d) {
		if i.Key == "row:0:invalid" {
			found = true
		}
	}
	if !found {
		t.Fatal("invalid row data accepted")
	}
}

func TestAdditionMappingTargetsElectiveGroup(t *testing.T) {
	d := Document{Items: []Item{{Code: "25BC0001"}, {Code: "25BC0002"}}}
	selections := []Selection{{Code: "A7"}}
	mappings := []db.CurriculumMapping{
		{ItemIndex: 0, MappingType: MappingAddition, FrameworkSelectionCode: pgtype.Text{String: "A7", Valid: true}, Status: "CONFIRMED_EQUIVALENT"},
		{ItemIndex: 1, MappingType: MappingAddition, FrameworkSelectionCode: pgtype.Text{String: "B9", Valid: true}, Status: "CONFIRMED_EQUIVALENT"},
	}
	issues := MappingIssues(d, nil, selections, mappings)
	if len(issues) != 1 || issues[0].Index != 1 {
		t.Fatalf("addition to a missing group accepted or valid one blocked: %+v", issues)
	}
}

func coverageTarget(id int64, code, block, track, requirement string, credits float64) db.CurriculumItem {
	var n pgtype.Numeric
	_ = n.Scan(strconv.FormatFloat(credits, 'f', -1, 64))
	return db.CurriculumItem{ID: id, CourseCode: code, CourseName: code, Credits: n, Requirement: requirement,
		BlockCode: pgtype.Text{String: block, Valid: true}, Track: pgtype.Text{String: track, Valid: track != ""}}
}

func coverageMapping(index int, target int64, status string) db.CurriculumMapping {
	return db.CurriculumMapping{ItemIndex: int32(index), FrameworkItemID: pgtype.Int8{Int64: target, Valid: true}, MappingType: "SAME", Status: status}
}

func TestBuildCoverage(t *testing.T) {
	f := func(v float64) *float64 { return &v }
	framework := Document{
		Blocks: []Block{
			{Code: "A", Name: "Đại cương", Credits: f(7)},
			{Code: "A1", Parent: "A", Credits: f(4)},
			{Code: "A2", Parent: "A", Credits: f(1), NonAccumulating: true},
			{Code: "A6", Parent: "A", Credits: f(3)},
			{Code: "B", Credits: f(6)},
			{Code: "B2", Parent: "B", Credits: f(6)},
		},
		Selections: []Selection{
			{Code: "A6", Block: "A6", Minimum: f(3), Eligible: []string{"E1", "E2"}},
			{Code: "B2-NETWORK", Block: "B2", Track: "NETWORK", Minimum: f(3), Eligible: []string{"N2"}},
		},
	}
	targets := []db.CurriculumItem{
		coverageTarget(1, "R1", "A1", "", "REQUIRED", 2),
		coverageTarget(2, "R2", "A1", "", "REQUIRED", 2),
		coverageTarget(3, "TC1", "A2", "", "REQUIRED", 1),
		coverageTarget(4, "E1", "A6", "", "ELECTIVE", 2),
		coverageTarget(5, "E2", "A6", "", "ELECTIVE", 2),
		coverageTarget(6, "N1", "B2", "NETWORK", "REQUIRED", 3),
		coverageTarget(7, "N2", "B2", "NETWORK", "ELECTIVE", 3),
		coverageTarget(8, "S1", "B2", "SOFTWARE_ENGINEERING", "REQUIRED", 3),
	}
	commonItems := []Item{
		{Semester: 1, Code: "R1D", Name: "R1", Credits: 2},
		{Semester: 1, Code: "TC1", Name: "TC1", Credits: 1},
		{Semester: 2, Code: "E1", Name: "E1", Credits: 2},
		{Semester: 2, Code: "R2", Name: "R2", Credits: 2},
	}
	commonMappings := []db.CurriculumMapping{
		coverageMapping(0, 1, "CONFIRMED_EQUIVALENT"),
		coverageMapping(1, 3, "CONFIRMED_EQUIVALENT"),
		coverageMapping(2, 4, "CONFIRMED_EQUIVALENT"),
		coverageMapping(3, 2, "POSSIBLE_MATCH"),
	}
	// The network curriculum is a clone: the common rows first, then its own (SPEC 18).
	clone, _ := CloneItems(commonItems, []Item{
		{Semester: 5, Code: "N1D", Name: "N1", Credits: 3},
		{Semester: 5, Code: "NEW", Name: "Mới", Credits: 3, Requirement: "ELECTIVE"},
		{Semester: 6, Code: "X", Name: "X", Credits: 3},
		{Semester: 6, Code: "S1", Name: "S1", Credits: 3},
	})
	network := Document{Items: clone}
	networkMappings := append(append([]db.CurriculumMapping{}, commonMappings...),
		coverageMapping(4, 6, "CONFIRMED_EQUIVALENT"),
		db.CurriculumMapping{ItemIndex: 5, MappingType: MappingAddition, FrameworkSelectionCode: pgtype.Text{String: "B2-NETWORK", Valid: true}, Status: "CONFIRMED_EQUIVALENT"},
		coverageMapping(6, 999, "CONFIRMED_EQUIVALENT"),
		coverageMapping(7, 8, "CONFIRMED_EQUIVALENT"),
	)

	r := BuildCoverage(framework, targets, "NETWORK", network, networkMappings)
	s := r.Summary
	// Required: R1, R2, N1 accumulating (S1 is another branch); TC1 is non-accumulating.
	if s.RequiredCourses != 3 || s.RequiredCovered != 2 || s.RequiredCredits != 7 || s.RequiredCoveredCredits != 5 {
		t.Fatalf("required: %+v", s)
	}
	if s.NonAccumulatingCourses != 1 || s.NonAccumulatingCovered != 1 {
		t.Fatalf("non-accumulating: %+v", s)
	}
	// Target 7 required + 3 + 3 group minima; A6 has 2/3 and B2-NETWORK 3/3 through the addition.
	if s.TargetCredits != 13 || s.CoveredCredits != 10 || s.PotentialCredits != 12 || s.Selections != 2 || s.SelectionsMet != 1 {
		t.Fatalf("credits: %+v", s)
	}
	blocks := map[string]BlockProgress{}
	for _, b := range r.Blocks {
		blocks[b.Code] = b
	}
	if a := blocks["A"]; a.Target != 7 || a.Covered != 4 || a.Potential != 6 || a.RequiredCourses != 2 {
		t.Fatalf("block A: %+v", a)
	}
	if b := blocks["B2"]; b.Target != 6 || b.Covered != 6 || b.OutOfScope {
		t.Fatalf("block B2: %+v", b)
	}
	if !blocks["A2"].NonAccumulating || blocks["A2"].Covered != 1 {
		t.Fatalf("block A2: %+v", blocks["A2"])
	}
	// A block lists its own courses: what the framework requires of it and the electives counted in it.
	listed := func(code string) string {
		out := []string{}
		for _, c := range blocks[code].Courses {
			out = append(out, fmt.Sprintf("%s elective=%t covered=%t proposed=%t addition=%t", c.Code, c.Elective, c.Covered, c.Proposed, c.Addition))
		}
		return strings.Join(out, "; ")
	}
	for code, want := range map[string]string{
		"A":  "",
		"A1": "R1 elective=false covered=true proposed=false addition=false; R2 elective=false covered=false proposed=true addition=false",
		"A6": "E1 elective=true covered=true proposed=false addition=false",
		"B2": "N1 elective=false covered=true proposed=false addition=false; NEW elective=true covered=true proposed=false addition=true",
	} {
		if got := listed(code); got != want {
			t.Fatalf("courses of %s: %q", code, got)
		}
	}
	missing := map[string]MissingCourse{}
	for _, m := range r.Missing {
		missing[m.Code] = m
	}
	if len(missing) != 2 || !missing["R2"].Proposed || missing["E2"].Selection != "A6" || missing["E2"].Credits != 2 {
		t.Fatalf("missing: %+v", r.Missing)
	}
	rec := r.Reconciliation
	if rec.Total != 8 || rec.Approved != 6 || rec.Stale != 1 || rec.Proposed != 1 || rec.ByType["ADDITION"] != 1 {
		t.Fatalf("reconciliation: %+v", rec)
	}
	// N1D↔N1 differs only by the D suffix; S1 is mapped to its own code.
	if len(rec.Differences) != 0 {
		t.Fatalf("differences: %+v", rec.Differences)
	}
	outside := map[string]bool{}
	for _, o := range r.Outside {
		outside[o.Code] = true
	}
	if !outside["NEW"] || !outside["X"] || !outside["R2"] || len(r.Outside) != 3 {
		t.Fatalf("outside: %+v", r.Outside)
	}
	if r.Origins[OriginInherited] != 4 || r.Origins[OriginOwn] != 4 {
		t.Fatalf("origins: %+v", r.Origins)
	}

	// A common part is compared with common rows only; the branch-only block leaves its parent.
	r = BuildCoverage(framework, targets, "", Document{Items: commonItems}, commonMappings)
	blocks = map[string]BlockProgress{}
	for _, b := range r.Blocks {
		blocks[b.Code] = b
	}
	if !blocks["B2"].OutOfScope || !blocks["B"].OutOfScope || r.Summary.TargetCredits != 7 || r.Summary.Selections != 1 {
		t.Fatalf("common scope: %+v %+v", r.Summary, r.Blocks)
	}
}

func TestReconcileDifferences(t *testing.T) {
	targets := []db.CurriculumItem{coverageTarget(1, "LC1101", "A1", "", "REQUIRED", 3), coverageTarget(2, "QP2103", "A3", "", "REQUIRED", 1.5)}
	targets[0].CourseName = "Triết học Mác – Lê nin"
	targets[1].CourseName = "Giáo dục quốc phòng và an ninh 3"
	d := Document{Items: []Item{
		{Code: "LC1101D", Name: "Triết học Mác - Lênin", Credits: 3},
		{Code: "QP2103D", Name: "Giáo dục quốc phòng và an ninh 3", Credits: 2},
		{Code: "LC1102D", Name: "Kinh tế Chính trị Mác - Lênin", Credits: 2},
	}}
	mappings := []db.CurriculumMapping{coverageMapping(0, 1, "CONFIRMED_EQUIVALENT"), coverageMapping(1, 2, "CONFIRMED_EQUIVALENT"), coverageMapping(2, 1, "CONFIRMED_EQUIVALENT")}
	got := Reconcile(d, targets, nil, mappings).Differences
	if len(got) != 2 || got[0].Code != "QP2103D" || !got[0].CreditsDiffer || got[0].NameDiffers {
		t.Fatalf("credits difference: %+v", got)
	}
	if !got[1].CodeDiffers || !got[1].NameDiffers || !got[1].CreditsDiffer {
		t.Fatalf("mapping to another course: %+v", got[1])
	}
}
