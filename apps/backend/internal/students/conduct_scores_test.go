package students

import (
	"context"
	"encoding/json"
	"os"
	"strings"
	"testing"
)

func conductFixture(t *testing.T) ConductScoreImportInput {
	t.Helper()
	sample, err := os.ReadFile("../../../../docs/import-json-structures/09-quan-ly-diem-ren-luyen.md")
	if err != nil {
		t.Fatal(err)
	}
	blocks := strings.Split(string(sample), "```json")
	var input ConductScoreImportInput
	if err = json.Unmarshal([]byte(strings.Split(blocks[1], "```")[0]), &input.Metadata); err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal([]byte(strings.Split(blocks[2], "```")[0]), &input.Rows); err != nil {
		t.Fatal(err)
	}
	return input
}
func TestConductSourceValidation(t *testing.T) {
	input := conductFixture(t)
	for _, raw := range input.Rows {
		s, err := parseConductScore(raw, input.Metadata)
		if err != nil || s.LastScore == nil || s.ClassScore == nil || s.LastName == strings.TrimSpace(s.LastName) {
			t.Fatalf("source=%+v err=%v", s, err)
		}
	}
	for _, change := range []func(map[string]any){
		func(m map[string]any) { delete(m, "LastScore") }, func(m map[string]any) { m["LastScore"] = "74" },
		func(m map[string]any) { m["StudentScore"] = true }, func(m map[string]any) { m["ClassStudentID"] = "OTHER" },
		func(m map[string]any) { m["StudentID"] = " " }, func(m map[string]any) { m["Orders"] = nil },
		func(m map[string]any) { m["StatusID"] = "1" }, func(m map[string]any) { m["BirthDay"] = "31/02/2006" },
		func(m map[string]any) { m["UpdateStaff"] = "a\x00b" }, func(m map[string]any) { delete(m, "StatusID"); m["extra"] = 1 },
	} {
		var fields map[string]any
		_ = json.Unmarshal(input.Rows[0], &fields)
		change(fields)
		raw, _ := json.Marshal(fields)
		if _, err := parseConductScore(raw, input.Metadata); err == nil {
			t.Fatalf("accepted %s", raw)
		}
	}
	var fields map[string]any
	_ = json.Unmarshal(input.Rows[0], &fields)
	fields["StudentScore"] = nil
	fields["ClassScore"] = 0
	fields["DepartmentScore"] = 123.456
	fields["LastScore"] = nil
	fields["BirthDay"] = nil
	fields["UpdateDay"] = nil
	fields["UpdateStaff"] = nil
	fields["StatusID"] = nil
	raw, _ := json.Marshal(fields)
	got, err := parseConductScore(raw, input.Metadata)
	if err != nil || got.StudentScore != nil || got.LastScore != nil || got.ClassScore.String() != "0" || got.DepartmentScore.String() != "123.456" {
		t.Fatalf("null/zero/scale: %+v %v", got, err)
	}
	for _, meta := range []ConductScoreMetadata{{}, {YearStudy: "2024-2026", TermID: "HK02", ClassID: "A"}, {YearStudy: "2024-2025", TermID: " ", ClassID: "A"}} {
		if validateConductMetadata(meta) == nil {
			t.Fatalf("accepted metadata %+v", meta)
		}
	}
}
func TestConductInvalidRowsNeverOpenDatabase(t *testing.T) {
	input := conductFixture(t)
	input.Rows = append(input.Rows, input.Rows[0])
	result, err := NewService(nil).ImportConductScores(context.Background(), input, true, "", "", 1)
	if err != nil || len(result.Errors) != 1 || result.Errors[0].Row != 3 || result.Confirmed {
		t.Fatalf("%+v %v", result, err)
	}
}
