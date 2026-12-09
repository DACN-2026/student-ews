package curriculum

import (
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5/pgtype"
	"testing"
)

func TestQuickMappingCandidates(t *testing.T) {
	d := Document{FrameworkTrack: "PM", Items: []Item{{Code: "A"}, {Code: "B"}, {Code: "C"}, {Code: "D"}, {Code: "E"}, {Code: "F"}, {Code: ""}, {Code: "G", RowType: "GROUP_PLACEHOLDER"}}}
	targets := []db.CurriculumItem{
		{ID: 1, CourseCode: "A"},
		{ID: 2, CourseCode: "B", Track: pgtype.Text{String: "PM", Valid: true}},
		{ID: 3, CourseCode: "B", Track: pgtype.Text{String: "DS", Valid: true}},
		{ID: 4, CourseCode: "C"}, {ID: 5, CourseCode: "C"},
		{ID: 6, CourseCode: "D"}, {ID: 7, CourseCode: "E"},
		{ID: 8, CourseCode: "F", Track: pgtype.Text{String: "DS", Valid: true}},
		{ID: 9, CourseCode: ""}, {ID: 10, CourseCode: "G"},
	}
	mappings := []db.CurriculumMapping{{ItemIndex: 0, Status: "POSSIBLE_MATCH"}, {ItemIndex: 3, Status: "CONFIRMED_EQUIVALENT"}, {ItemIndex: 4, Status: "REJECTED"}}
	got := quickMappingCandidates(d, targets, mappings)
	if len(got) != 2 || got[0] != 1 || got[5] != 8 {
		t.Fatalf("unexpected candidates: %v", got)
	}
}

func TestDeployedSuffixIdentifiesSameCourse(t *testing.T) {
	for code, want := range map[string]string{"20CT3101D": "20CT3101", "20CT3101": "20CT3101", "D": "D", "ABCD": "ABCD", "": ""} {
		if got := courseBaseCode(code); got != want {
			t.Fatalf("%s: %s", code, got)
		}
	}
	d := Document{Items: []Item{{Code: "20CT3101D"}, {Code: "20CT3103D"}, {Code: "20CT9999D"}}}
	targets := []db.CurriculumItem{{ID: 1, CourseCode: "20CT3101"}, {ID: 2, CourseCode: "20CT3103"}, {ID: 3, CourseCode: "20CT3103"}}
	got := quickMappingCandidates(d, targets, nil)
	if len(got) != 1 || got[0] != 1 {
		t.Fatalf("unexpected candidates: %v", got)
	}
}
