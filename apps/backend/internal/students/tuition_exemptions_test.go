package students

import (
	"encoding/json"
	"strings"
	"testing"
)

func exemptionFixture(student string, id int64) TuitionExemptionSource {
	return TuitionExemptionSource{StudentID: student, FeeObjectID: id, YearStudy: "2025-2026", TermID: "HK02", FeeObjectDicID: "TT", FeeObjectDicName: "Tàn tật", Coefficient: "100 %", DecisionNumber: "282/QÐ-ÐHÐL_31032026"}
}
func exemptionRows(values ...TuitionExemptionSource) []json.RawMessage {
	rows := make([]json.RawMessage, 0, len(values))
	for _, v := range values {
		raw, _ := json.Marshal(v)
		rows = append(rows, raw)
	}
	return rows
}
func TestTuitionSourceValidation(t *testing.T) {
	source := exemptionFixture(" 001 ", 8930)
	parsed, err := parseTuitionExemption(exemptionRows(source)[0])
	if err != nil || parsed != source {
		t.Fatalf("source=%+v err=%v", parsed, err)
	}
	for _, change := range []func(map[string]any){
		func(m map[string]any) { delete(m, "StudentID") }, func(m map[string]any) { m["extra"] = "x" },
		func(m map[string]any) { m["FeeObjectID"] = nil }, func(m map[string]any) { m["FeeObjectID"] = "8930" }, func(m map[string]any) { m["FeeObjectID"] = 1.5 }, func(m map[string]any) { m["FeeObjectID"] = 0 }, func(m map[string]any) { m["FeeObjectID"] = 9007199254740992 },
		func(m map[string]any) { m["YearStudy"] = "2025-2027" }, func(m map[string]any) { m["YearStudy"] = "0000-0001" },
		func(m map[string]any) { m["Coefficient"] = "101 %" }, func(m map[string]any) { m["Coefficient"] = 100 }, func(m map[string]any) { m["TermID"] = nil },
		func(m map[string]any) { m["FeeObjectDicName"] = " " }, func(m map[string]any) { m["FeeObjectDicName"] = strings.Repeat("á", 501) }, func(m map[string]any) { m["DecisionNumber"] = "a\x00b" },
	} {
		var fields map[string]any
		_ = json.Unmarshal(exemptionRows(source)[0], &fields)
		change(fields)
		raw, _ := json.Marshal(fields)
		if _, err := parseTuitionExemption(raw); err == nil {
			t.Fatalf("accepted %s", raw)
		}
	}
	for value, want := range map[string]int32{"0 %": 0, "100%": 10000, " 70.5 % ": 7050, "12.34%": 1234, "00.01 %": 1} {
		got, err := tuitionBasisPoints(value)
		if err != nil || got != want {
			t.Fatalf("%q: %d %v", value, got, err)
		}
	}
	for _, value := range []string{"-1 %", "100.01%", "12,5%", "12.345%", "NaN %", "100", "1e2%", "999999999999999%"} {
		if _, err := tuitionBasisPoints(value); err == nil {
			t.Fatalf("accepted %q", value)
		}
	}
}
