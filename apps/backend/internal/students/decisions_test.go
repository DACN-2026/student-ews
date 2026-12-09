package students

import (
	"encoding/json"
	"strings"
	"testing"
)

func decisionFixture(student, number string) DecisionSource {
	return DecisionSource{YearStudy: "2025-2026", TermID: "HK02", StudentID: student, DecisionNumber: number, DecisionAlias: number, SignDate: "03/04/2026", DecisionTypeID: 16, DecisionName: "Quyết định khác", FullText: "Cảnh báo học vụ(HK1, 2025-2026)", UpdateDate: "06/04/2026"}
}
func decisionRows(values ...DecisionSource) []json.RawMessage {
	rows := make([]json.RawMessage, 0, len(values))
	for _, v := range values {
		raw, _ := json.Marshal(v)
		rows = append(rows, raw)
	}
	return rows
}
func TestDecisionValidationPreservesSourceAndRejectsInvalidFields(t *testing.T) {
	source := decisionFixture("001", "1353/QÐ-ÐHÐL_28092026")
	source.DecisionAlias = "alias độc lập"
	rows := decisionRows(source)
	parsed, err := parseDecision(rows[0])
	if err != nil || parsed.StudentID != "001" || parsed.DecisionAlias != source.DecisionAlias || parsed.UpdateStaff != nil || parsed.TermID != "HK02" {
		t.Fatalf("source=%+v %v", parsed, err)
	}
	for _, change := range []func(map[string]any){
		func(m map[string]any) { delete(m, "Reason") }, func(m map[string]any) { m["extra"] = "x" },
		func(m map[string]any) { m["StudentID"] = 123 }, func(m map[string]any) { m["StudentID"] = " " },
		func(m map[string]any) { m["SignStaff"] = nil }, func(m map[string]any) { m["UpdateStaff"] = 123 },
		func(m map[string]any) { m["SignDate"] = "31/02/2026" }, func(m map[string]any) { m["SignDate"] = "3/04/2026" },
		func(m map[string]any) { m["UpdateDate"] = "1900-01-01" }, func(m map[string]any) { m["DecisionTypeID"] = nil },
		func(m map[string]any) { m["DecisionTypeID"] = 1.5 }, func(m map[string]any) { m["DecisionTypeID"] = 2147483648 },
		func(m map[string]any) { m["YearStudy"] = "2025-2027" }, func(m map[string]any) { m["Reason"] = strings.Repeat("á", 10001) },
		func(m map[string]any) { m["FullText"] = "a\x00b" },
	} {
		var fields map[string]any
		_ = json.Unmarshal(rows[0], &fields)
		change(fields)
		raw, _ := json.Marshal(fields)
		if _, err := parseDecision(raw); err == nil {
			t.Fatalf("accepted %s", raw)
		}
	}
	for _, raw := range []string{"null", "[]", "1", "{bad}"} {
		if _, err := parseDecision(json.RawMessage(raw)); err == nil {
			t.Fatalf("accepted %s", raw)
		}
	}
	source.DecisionTypeID = 999
	source.FullText = ""
	staff := ""
	source.UpdateStaff = &staff
	if _, err := parseDecision(decisionRows(source)[0]); err != nil {
		t.Fatal(err)
	}
}
