package curriculum

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func fixture(t *testing.T, name string) []byte {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("../../../../docs/applied-curriculum", name))
	if err != nil {
		t.Fatal(err)
	}
	return b
}
func TestK46Composition(t *testing.T) {
	base, err := Parse(fixture(t, "applied-curriculum-cq22ct-import.json"), "APPLIED", "")
	if err != nil {
		t.Fatal(err)
	}
	if len(base.Items) != 48 {
		t.Fatal(len(base.Items))
	}
	for _, branch := range []struct {
		name    string
		credits float64
	}{{"pm", 192}, {"mmt", 194}} {
		t.Run(branch.name, func(t *testing.T) {
			d, err := Parse(fixture(t, "applied-curriculum-cq22ct-"+branch.name+"-import.json"), "APPLIED", "")
			if err != nil {
				t.Fatal(err)
			}
			items, err := Compose(base.Items, d.Items, d.Replacement, 9)
			if err != nil {
				t.Fatal(err)
			}
			if len(items) != 64 {
				t.Fatalf("got %d rows", len(items))
			}
			origins := map[string]int{}
			total := 0.0
			for _, r := range items {
				origins[r.Origin]++
				total += r.Credits
				if r.Semester <= 4 && r.Origin != "INHERITED" {
					t.Fatal(r)
				}
			}
			if origins["INHERITED"] != 35 || origins["REPLACED"] != 29 || total != branch.credits {
				t.Fatalf("%v %.2f", origins, total)
			}
		})
	}
}
func TestCompositionRejectsInvalidRanges(t *testing.T) {
	for _, scope := range [][]int{{}, {0}, {10}, {5, 5}} {
		if _, err := Compose(nil, nil, scope, 9); err == nil {
			t.Fatal(scope)
		}
	}
	if _, err := Compose(nil, []Item{{Semester: 4}}, []int{5}, 9); err == nil {
		t.Fatal("accepted out of scope replacement")
	}
}
func TestNonAccumulatingAndSelectionTotals(t *testing.T) {
	six := 6.0
	d := Document{Items: []Item{{Credits: 3, Requirement: "REQUIRED"}, {Credits: 9, Requirement: "ELECTIVE"}, {Credits: 1.5, Requirement: "REQUIRED", NonAccumulating: true}}, Selections: []Selection{{Minimum: &six}}}
	got := Summarize(d)
	if got.Required != 3 || got.ElectiveOffered != 9 || got.NonAccumulating != 1.5 || *got.RequiredToSelect != 6 {
		t.Fatal(got)
	}
}
func TestCodeCollisionAndBlockCycles(t *testing.T) {
	d := Document{Kind: "FRAMEWORK", Code: "test", Name: "test", SemesterCount: 8, Blocks: []Block{{Code: "A", Parent: "B"}, {Code: "B", Parent: "A"}}, Items: []Item{{Code: "20CT1202", Name: "OOP", Credits: 4, Requirement: "REQUIRED"}, {Code: "20CT1202", Name: "Architecture", Credits: 3, Requirement: "REQUIRED", Track: "OTHER"}}}
	issues := Validate(d)
	cycle, collision := false, false
	for _, i := range issues {
		if i.Key == "cycle:A" {
			cycle = true
		}
		if i.Key == "row:1:identity" {
			collision = true
		}
	}
	if !cycle || !collision {
		t.Fatal(issues)
	}
}

func TestCompositionDeduplicatesOnlyIdenticalRows(t *testing.T) {
	row := Item{Semester: 5, Code: "TEST", Name: "Test", Credits: 3, Requirement: "REQUIRED"}
	same := row
	same.Index = 1
	items, err := Compose(nil, []Item{row, same}, []int{5}, 9)
	if err != nil || len(items) != 1 {
		t.Fatalf("identical rows not deduplicated: %v %v", items, err)
	}
	same.Credits = 4
	items, err = Compose(nil, []Item{row, same}, []int{5}, 9)
	if err != nil || len(items) != 2 {
		t.Fatal("conflicting rows discarded")
	}
}
func TestPlaceholderIsSeparateFromCanonicalCourse(t *testing.T) {
	documents, _, err := SplitPlanSource(fixture(t, "K46_ke_hoach_giang_day_chi_tiet.json"))
	if err != nil {
		t.Fatal(err)
	}
	for _, d := range documents {
		for _, r := range d.Items {
			if r.RowType == "GROUP_PLACEHOLDER" {
				if len(r.Members) != 4 || r.Credits != 1 || !r.NonAccumulating {
					t.Fatal(r)
				}
				return
			}
		}
	}
	t.Fatal("placeholder not normalized")
}

func TestVersionJSONEmbedsDocumentInsteadOfBase64(t *testing.T) {
	var row VersionView
	row.CurriculumVersion.Document = []byte(`{"schema_version":"curriculum.v1","kind":"FRAMEWORK","items":[]}`)
	row = versionView(row.CurriculumVersion)
	raw, err := json.Marshal(row)
	if err != nil {
		t.Fatal(err)
	}
	var decoded struct {
		Document map[string]any `json:"document"`
	}
	if err = json.Unmarshal(raw, &decoded); err != nil || decoded.Document["schema_version"] != "curriculum.v1" {
		t.Fatalf("invalid JSON document contract: %s, %v", raw, err)
	}
}

func TestImportsRetainAcademicFieldsWithoutMetadata(t *testing.T) {
	d, err := Parse(fixture(t, "applied-curriculum-cq22ct-import.json"), "APPLIED", "")
	if err != nil {
		t.Fatal(err)
	}
	first := d.Items[0]
	if first.TheoryPeriods == nil || *first.TheoryPeriods != 30 || first.PracticePeriods == nil || *first.PracticePeriods != 30 {
		t.Fatal("lost LT/TH periods", first)
	}
	encoded, _ := json.Marshal(d)
	for _, key := range []string{`"raw"`, `"source_index"`, `"source_document_id"`, `"source_file"`, `"TS"`} {
		if strings.Contains(string(encoded), key) {
			t.Fatal("retained metadata", key)
		}
	}
}
func TestLegacyNormalizedImportKeepsComponentsAndDropsProvenance(t *testing.T) {
	input := []byte(`{"schema_version":"curriculum.v1","kind":"FRAMEWORK","code":"K44","name":"K44","semester_count":8,"strategy":"SINGLE_SOURCE","source_notes":"not retained","items":[{"course_code":"20CT3202","course_name":"Test","credits":3,"requirement":"REQUIRED","source_index":7,"source_document_id":123,"raw":{"source_file":"original.pdf","course":{"lt":1,"bt":0,"th":2},"relationship":{"lt_bt_th":[2,0,1],"source_pdf_page":26}}}]}`)
	d, err := Parse(input, "FRAMEWORK", "")
	if err != nil {
		t.Fatal(err)
	}
	item := d.Items[0]
	if item.Index != 0 || item.TheoryCredits == nil || *item.TheoryCredits != 2 || item.PracticeCredits == nil || *item.PracticeCredits != 1 {
		t.Fatal(item)
	}
	encoded, _ := json.Marshal(d)
	if strings.Contains(string(encoded), "source_") || strings.Contains(string(encoded), `"raw"`) {
		t.Fatal(string(encoded))
	}
}
