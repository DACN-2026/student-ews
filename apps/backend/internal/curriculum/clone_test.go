package curriculum

import (
	"context"
	"reflect"
	"testing"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5/pgtype"
)

func cloneCodes(items []Item) []string {
	codes := []string{}
	for _, item := range items {
		codes = append(codes, item.Code+"/"+item.Origin)
	}
	return codes
}

func TestCloneItems(t *testing.T) {
	common := []Item{
		{Semester: 1, Code: "LC1101D", Origin: "DIRECT"},
		{Semester: 3, Code: "20CT3204", Origin: "DIRECT"},
		{Semester: 5, Code: "20CT2101", Origin: "DIRECT"},
		{Semester: 6, Code: "20CT3112D", Origin: "DIRECT"},
	}
	// K47: the specialization repeats HK5, so the common HK5 is not copied; K46: the Data Science
	// rows of the common HK6 are left out with it.
	got, replacement := CloneItems(common, []Item{
		{Semester: 5, Code: "20CT2101", Origin: "DIRECT"},
		{Semester: 6, Code: "20CT3101", Origin: "DIRECT"},
	})
	if want := []string{"LC1101D/INHERITED", "20CT3204/INHERITED", "20CT2101/REPLACED", "20CT3101/REPLACED"}; !reflect.DeepEqual(cloneCodes(got), want) {
		t.Fatalf("clone: %v", cloneCodes(got))
	}
	if !reflect.DeepEqual(replacement, []int{5, 6}) {
		t.Fatalf("replacement: %v", replacement)
	}
	for n, item := range got {
		if item.Index != n {
			t.Fatalf("positions: %+v", got)
		}
	}

	// Cloning again keeps own and adjusted rows; an adjusted row replaces only its own course.
	got[1].Origin, got[1].Credits = OriginAdjusted, 2
	own := []Item{}
	for _, item := range got {
		if item.Origin != OriginInherited {
			own = append(own, item)
		}
	}
	again, replacement := CloneItems(append(common, Item{Semester: 3, Code: "20CT2102"}), own)
	if want := []string{"LC1101D/INHERITED", "20CT2102/INHERITED", "20CT3204/ADJUSTED", "20CT2101/REPLACED", "20CT3101/REPLACED"}; !reflect.DeepEqual(cloneCodes(again), want) {
		t.Fatalf("clone again: %v", cloneCodes(again))
	}
	if again[2].Credits != 2 || !reflect.DeepEqual(replacement, []int{5, 6}) {
		t.Fatalf("adjusted row lost: %+v %v", again[2], replacement)
	}
}

func TestCloneIssues(t *testing.T) {
	targets := []db.CurriculumItem{coverageTarget(150, "20CT3204", "B2", "NETWORK", "REQUIRED", 1), coverageTarget(151, "20CT3204", "B2", "SOFTWARE_ENGINEERING", "REQUIRED", 1)}
	selections := []Selection{{Code: "B2-SOFTWARE_ENGINEERING", Track: "SOFTWARE_ENGINEERING"}}
	d := Document{Items: []Item{{Code: "20CT3204"}, {Code: "20CT3204"}, {Code: "25NEW", Requirement: "ELECTIVE"}}}
	mappings := []db.CurriculumMapping{
		coverageMapping(0, 150, "CONFIRMED_EQUIVALENT"),
		coverageMapping(1, 151, "CONFIRMED_EQUIVALENT"),
		{ItemIndex: 2, MappingType: MappingAddition, FrameworkSelectionCode: pgtype.Text{String: "B2-SOFTWARE_ENGINEERING", Valid: true}, Status: "CONFIRMED_EQUIVALENT"},
	}
	specialized := db.CurriculumVersion{SpecializationID: pgtype.Int8{Int64: 2, Valid: true}}
	issues, err := cloneIssues(context.Background(), nil, specialized, d, "NETWORK", targets, selections, mappings)
	if err != nil {
		t.Fatal(err)
	}
	keys := []string{}
	for _, i := range issues {
		if i.Severity != "WARNING" {
			t.Fatalf("clone issues never block: %+v", i)
		}
		keys = append(keys, i.Key)
	}
	if want := []string{"base:missing", "mapping-track:1", "mapping-track:2"}; !reflect.DeepEqual(keys, want) {
		t.Fatalf("issues: %v", keys)
	}
	// A common part has no common part to clone and no branch.
	issues, _ = cloneIssues(context.Background(), nil, db.CurriculumVersion{}, d, "", targets, selections, mappings)
	if len(issues) != 0 {
		t.Fatalf("common part: %+v", issues)
	}
}
