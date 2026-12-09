package students

import (
	"errors"
	"testing"
)

func scoreSource(score10, score4, letter string) courseScoreSource {
	return courseScoreSource{Score10: &score10, Score4: &score4, Letter: &letter}
}

func TestParseCourseScore(t *testing.T) {
	graded := courseRegistrationSource{NotScore: "0"}
	for name, test := range map[string]struct {
		source courseRegistrationSource
		score  courseScoreSource
		want   courseScoreData
	}{
		"graded":   {graded, scoreSource("7.50", "3.0", "B"), courseScoreData{"7.5", "3", "B"}},
		"absent":   {graded, scoreSource("VT", "vt", "VT"), courseScoreData{LetterGrade: "VT"}},
		"no value": {courseRegistrationSource{NotScore: "1"}, courseScoreSource{}, courseScoreData{}},
		"zero":     {graded, scoreSource("0", "0.0", "F"), courseScoreData{"0", "0", "F"}},
	} {
		got, err := parseCourseScore(test.source, test.score)
		if err != nil || got != test.want {
			t.Fatalf("%s: %+v %v", name, got, err)
		}
	}
	for name, test := range map[string]struct {
		source courseRegistrationSource
		score  courseScoreSource
	}{
		"partial absence": {graded, scoreSource("VT", "0.0", "F")},
		"above 10":        {graded, scoreSource("10.5", "4.0", "A")},
		"above 4":         {graded, scoreSource("9.0", "4.5", "A")},
		"not a number":    {graded, scoreSource("chín", "4.0", "A")},
		"pending scored":  {courseRegistrationSource{NotScore: "1"}, scoreSource("9.0", "4.0", "A")},
		"pending absent":  {courseRegistrationSource{NotScore: "1"}, scoreSource("VT", "VT", "VT")},
	} {
		if _, err := parseCourseScore(test.source, test.score); !errors.Is(err, ErrInvalid) {
			t.Fatalf("%s: %v", name, err)
		}
	}
}

func TestParseTermResult(t *testing.T) {
	text := func(value string) *string { return &value }
	summary := courseScoreSource{
		TermGPA: text("2.77"), TermGPA4: text("2.77"), TermGPA10: text("6.98"), TermPassed: text("13"),
		CumulativeGPA: text("2.77"), CumulativeGPA4: text("2.77"), CumulativeGPA10: text("6.98"),
		CumulativePassed: text("13"), CumulativeStudied: text("13"), Classification: text(" Khá "),
	}
	got, err := parseTermResult(summary)
	want := termResultData{TermGPA4: "2.77", TermGPA10: "6.98", TermPassedCredits: "13", CumulativeGPA4: "2.77", CumulativeGPA10: "6.98", CumulativePassedCredits: "13", CumulativeStudiedCredits: "13", Classification: "Khá"}
	if err != nil || got != want {
		t.Fatalf("%+v %v", got, err)
	}
	// The current term has no term figures yet; empty stays empty rather than zero.
	current := summary
	current.TermGPA, current.TermGPA4, current.TermGPA10, current.TermPassed = nil, nil, nil, nil
	if got, err = parseTermResult(current); err != nil || got.TermGPA4 != "" || got.TermPassedCredits != "" || got.CumulativeGPA4 != "2.77" {
		t.Fatalf("%+v %v", got, err)
	}
	for name, change := range map[string]func(*courseScoreSource){
		"duplicate differs": func(s *courseScoreSource) { s.TermGPA = text("2.70") },
		"gpa above 4":       func(s *courseScoreSource) { s.TermGPA, s.TermGPA4 = text("4.2"), text("4.2") },
		"negative credits":  func(s *courseScoreSource) { s.CumulativePassed = text("-1") },
	} {
		broken := summary
		change(&broken)
		if _, err := parseTermResult(broken); !errors.Is(err, ErrInvalid) {
			t.Fatalf("%s: %v", name, err)
		}
	}
}
