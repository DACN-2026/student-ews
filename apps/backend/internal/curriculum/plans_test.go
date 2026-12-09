package curriculum

import (
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5/pgtype"
	"testing"
)

func TestPlanReconciliationInheritsApprovedMappings(t *testing.T) {
	base := Document{Items: []Item{{Code: "A", Name: "Course A", Credits: 3}, {Code: "B", Name: "Course B", Credits: 3}}}
	items := []db.CurriculumItem{{ID: 10, Position: 0, CourseCode: "A", CourseName: "Course A"}, {ID: 11, Position: 1, CourseCode: "B", CourseName: "Course B"}}
	mappings := []db.CurriculumMapping{{ItemIndex: 0, FrameworkItemID: pgtype.Int8{Int64: 100, Valid: true}, MappingType: "EQUIVALENT", Status: "CONFIRMED_EQUIVALENT", Evidence: "Decision"}}
	framework := []db.CurriculumItem{{ID: 100}}
	plan := Document{Items: []Item{{Code: "A", Name: "Course A", Credits: 3}, {Code: "A", Name: "Another name", Credits: 3}, {Code: "A", Name: "Course A", Credits: 4}, {Code: "B", Name: "Course B", Credits: 3}, {Code: "MISSING", Name: "Unknown", Credits: 3}}}
	got := ReconcilePlan(plan, base, items, mappings, framework, nil, nil)
	expected := []string{"CONFIRMED", "CHANGED", "CHANGED", "UNAPPROVED", "NOT_FOUND"}
	for i, status := range expected {
		if got[i].Status != status {
			t.Fatalf("row%d: %+v", i, got[i])
		}
	}
	if got[0].MappingTypes[0] != "EQUIVALENT" || got[0].AppliedItemIDs[0] != 10 {
		t.Fatal("lost inherited decision")
	}
	decisions := []db.CurriculumPlanMapping{{ItemIndex: 1, AppliedItemID: 10, Evidence: "Confirmed alias"}}
	got = ReconcilePlan(plan, base, items, mappings, framework, nil, decisions)
	if got[1].Status != "CONFIRMED" || got[1].Method != "MANUAL" {
		t.Fatal("manual alias was not accepted", got[1])
	}
	got = ReconcilePlan(plan, base, items, mappings, nil, nil, decisions)
	if got[0].Status != "UNAPPROVED" || got[1].Status != "UNAPPROVED" {
		t.Fatal("reused a mapping outside the linked framework")
	}
}

func TestPlanChoiceGroupChecksEveryMemberWithoutMultiplyingCredits(t *testing.T) {
	base := Document{Items: []Item{{Code: "P1", Name: "Sport1", Credits: 1}, {Code: "P2", Name: "Sport2", Credits: 1}}}
	items := []db.CurriculumItem{{ID: 1, Position: 0, CourseCode: "P1"}, {ID: 2, Position: 1, CourseCode: "P2"}}
	mappings := []db.CurriculumMapping{{ItemIndex: 0, FrameworkItemID: pgtype.Int8{Int64: 100, Valid: true}, Status: "CONFIRMED_EQUIVALENT", Evidence: "Decision"}, {ItemIndex: 1, FrameworkItemID: pgtype.Int8{Int64: 100, Valid: true}, Status: "CONFIRMED_EQUIVALENT", Evidence: "Decision"}}
	plan := Document{Items: []Item{{Code: "P1/P2", Name: "Physical education", RowType: "GROUP_PLACEHOLDER", Members: []string{"P1", "P2"}, Credits: 1, NonAccumulating: true}}}
	got := ReconcilePlan(plan, base, items, mappings, []db.CurriculumItem{{ID: 100}}, nil, nil)
	if got[0].Status != "CONFIRMED" || len(got[0].AppliedItemIDs) != 2 || Summarize(plan).Offered != 1 {
		t.Fatal("incorrect group reconciliation", got)
	}
	got = ReconcilePlan(plan, base, items, mappings[:1], []db.CurriculumItem{{ID: 100}}, nil, nil)
	if got[0].Status != "UNAPPROVED" {
		t.Fatal("group accepted without approving every member")
	}
	decisions := []db.CurriculumPlanMapping{{ItemIndex: 0, AppliedItemID: 1, Evidence: "Decision"}}
	got = ReconcilePlan(plan, base, items, mappings, []db.CurriculumItem{{ID: 100}}, nil, decisions)
	if got[0].Status == "CONFIRMED" {
		t.Fatal("incomplete manual group accepted")
	}
}

func TestPlanReconciliationIgnoresDeployedSuffix(t *testing.T) {
	base := Document{Items: []Item{{Code: "20CT3101D", Name: "A", Credits: 3}, {Code: "20CT3102", Name: "B", Credits: 3}, {Code: "20CT3102D", Name: "B", Credits: 3}, {Code: "20CT3103D", Name: "C", Credits: 3}}}
	items := []db.CurriculumItem{{ID: 1, Position: 0, CourseCode: "20CT3101D"}, {ID: 2, Position: 1, CourseCode: "20CT3102"}, {ID: 3, Position: 2, CourseCode: "20CT3102D"}, {ID: 4, Position: 3, CourseCode: "20CT3103D"}}
	mappings := []db.CurriculumMapping{}
	for position := range items {
		mappings = append(mappings, db.CurriculumMapping{ItemIndex: int32(position), FrameworkItemID: pgtype.Int8{Int64: 100, Valid: true}, Status: "CONFIRMED_EQUIVALENT", Evidence: "Decision"})
	}
	plan := Document{Items: []Item{{Code: "20CT3101", Name: "A", Credits: 3}, {Code: "20CT3102", Name: "B", Credits: 3}, {Code: "20CT3103", Name: "C", Credits: 4}}}
	got := ReconcilePlan(plan, base, items, mappings, []db.CurriculumItem{{ID: 100}}, nil, nil)
	if got[0].Status != "CONFIRMED" || got[0].AppliedItemIDs[0] != 1 {
		t.Fatal("suffix variant not matched", got[0])
	}
	if got[1].Status != "CONFIRMED" || got[1].AppliedItemIDs[0] != 2 {
		t.Fatal("exact code must win over its variant", got[1])
	}
	if got[2].Status != "CHANGED" {
		t.Fatal("credit difference must stay visible", got[2])
	}
}

func TestPlanReconciliationAcceptsDecisionsWithoutEvidence(t *testing.T) {
	base := Document{Items: []Item{{Code: "A", Name: "Course A", Credits: 3}}}
	items := []db.CurriculumItem{{ID: 10, Position: 0, CourseCode: "A"}}
	mappings := []db.CurriculumMapping{{ItemIndex: 0, FrameworkItemID: pgtype.Int8{Int64: 100, Valid: true}, Status: "CONFIRMED_EQUIVALENT"}}
	plan := Document{Items: []Item{{Code: "A", Name: "Course A", Credits: 3}, {Code: "OLD", Name: "Old name", Credits: 3}}}
	decisions := []db.CurriculumPlanMapping{{ItemIndex: 1, AppliedItemID: 10}}
	got := ReconcilePlan(plan, base, items, mappings, []db.CurriculumItem{{ID: 100}}, nil, decisions)
	if got[0].Status != "CONFIRMED" || got[1].Status != "CONFIRMED" || got[1].Method != "MANUAL" {
		t.Fatal("decision without evidence rejected", got)
	}
}
