package students

import "testing"

// The column is headed by terms; a course code in it reads as part of the term.
func TestAttemptsDetailListsTermsOnly(t *testing.T) {
	got := attemptsDetail([]RequirementAttempt{
		{CourseCode: "20TN1202", YearStudy: "2022-2023", TermCode: "HK02"},
		{CourseCode: "20TN1202", YearStudy: "2024-2025", TermCode: "HK03"},
		{CourseCode: "20TN0002", RecognitionKind: "EXEMPT"},
	})
	if want := "2022-2023/HK02; 2024-2025/HK03; " + recognitionLabels["EXEMPT"]; got != want {
		t.Fatalf("%q, want %q", got, want)
	}
}
