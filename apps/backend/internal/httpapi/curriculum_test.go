package httpapi

import "testing"

func TestCurriculumCSVFormulaEscaping(t *testing.T) {
	for _, input := range []string{"=HYPERLINK(\"url\")", "+1", "-1", "@SUM(A1)", "  =1", "\t=1", "\r=1"} {
		if got := safeCSV(input); got != "'"+input {
			t.Fatalf("%q was not escaped: %q", input, got)
		}
	}
	for _, input := range []string{"", "20CT1101", "Nhập môn CNTT", "3.5", "  "} {
		if got := safeCSV(input); got != input {
			t.Fatalf("changed safe cell %q", input)
		}
	}
}
