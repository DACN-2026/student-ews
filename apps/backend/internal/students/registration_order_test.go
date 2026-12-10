package students

import (
	"slices"
	"testing"
)

func TestRegistrationSummariesPutMostToReviewFirstInsideTheTerm(t *testing.T) {
	row := func(id, term string, review int) CourseRegistrationTermSummary {
		return CourseRegistrationTermSummary{StudentID: id, YearStudy: "2025-2026", TermCode: term, Comparison: RegistrationComparisonSummary{ReviewCount: review}}
	}
	// As the query returns them: newest term first, then class, specialization and name.
	items := []CourseRegistrationTermSummary{row("a", "HK02", 0), row("b", "HK02", 5), row("c", "HK02", 2), row("d", "HK02", 5), row("a", "HK01", 9)}
	byReviewCount(items)
	var got []string
	for _, item := range items {
		got = append(got, item.TermCode+" "+item.StudentID)
	}
	// Equal counts keep the query's order, and a larger count in an older term does not jump ahead.
	if want := []string{"HK02 b", "HK02 d", "HK02 c", "HK02 a", "HK01 a"}; !slices.Equal(got, want) {
		t.Fatalf("order = %q, want %q", got, want)
	}
}
