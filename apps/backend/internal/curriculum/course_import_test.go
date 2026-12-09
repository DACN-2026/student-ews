package curriculum

import (
	"encoding/json"
	"os"
	"testing"
)

func TestStandardCoursesFromK44DeduplicateAcrossTracks(t *testing.T) {
	data, err := os.ReadFile("../../../../import-data/cntt-academic-360-k44.json")
	if err != nil {
		t.Fatal(err)
	}
	rows, skipped, err := parseStandardCourses(data)
	if err != nil {
		t.Fatal(err)
	}
	courses, issues := collectStandardCourses(rows)
	if len(rows) != 110 || len(courses) != 95 || len(issues) != 0 || skipped != 0 {
		t.Fatalf("rows=%d unique=%d errors=%v skipped=%d", len(rows), len(courses), issues, skipped)
	}
	for _, course := range courses {
		if course.Code == "20CT3202" && *course.Credits != 3 {
			t.Fatal("track component difference changed canonical credits")
		}
	}
}
func TestStandardCourseImportRejectsConflictingDuplicatesAndMissingCredits(t *testing.T) {
	three, four := 3.0, 4.0
	cases := [][]StandardCourse{{{Code: "X", Name: "Name", Credits: &three}, {Code: "X", Name: "Other", Credits: &three}}, {{Code: "X", Name: "Name", Credits: &three}, {Code: "X", Name: "Name", Credits: &four}}, {{Code: "X", Name: "Name"}}, {{Code: "A/B", Name: "Group", Credits: &three}}}
	for _, rows := range cases {
		_, issues := collectStandardCourses(rows)
		if len(issues) == 0 {
			t.Fatal("accepted invalid standard courses", rows)
		}
	}
}
func TestStandardCourseFilesAndFrameworkPlaceholders(t *testing.T) {
	for _, source := range []string{`[{"canonical_code":" X ","canonical_name":" Name ","credits":3}]`, `{"schema_version":"standard-courses.v1","courses":[{"canonical_code":"X","canonical_name":"Name","credits":3}]}`} {
		rows, _, err := parseStandardCourses([]byte(source))
		if err != nil {
			t.Fatal(err)
		}
		courses, issues := collectStandardCourses(rows)
		if len(courses) != 1 || len(issues) != 0 || courses[0].Code != "X" {
			t.Fatal(courses, issues)
		}
	}
	if _, _, err := parseStandardCourses(fixture(t, "applied-curriculum-cq22ct-import.json")); err == nil {
		t.Fatal("applied curriculum accepted as canonical source")
	}
	rows, skipped, err := parseStandardCourses([]byte(`{"schema_version":"curriculum.v1","kind":"FRAMEWORK","items":[{"course_code":"A/B","course_name":"Group","credits":1},{"course_code":"X","course_name":"Missing credits"}]}`))
	if err != nil || skipped != 1 {
		t.Fatal(skipped, err)
	}
	_, issues := collectStandardCourses(rows)
	if len(issues) != 1 {
		encoded, _ := json.Marshal(rows)
		t.Fatal("missing credits silently accepted", string(encoded))
	}
}
