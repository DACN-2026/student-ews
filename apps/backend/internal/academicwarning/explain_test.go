package academicwarning

import (
	"encoding/json"
	"testing"
)

// A level under "Vi phạm" says which bound the value crossed, so it does not read as contradicting
// the regulation threshold printed beside it.
func TestExplainLevelsNamesTheBoundCrossed(t *testing.T) {
	config := Config{}
	for _, c := range CriterionTypes {
		config.Criteria = append(config.Criteria, Criterion{Type: c.Type, Params: json.RawMessage(c.DefaultParams), IsEnabled: true})
	}
	number := func(v float64) *float64 { return &v }
	for _, c := range []struct {
		name string
		in   Evidence
		want string
	}{
		{"debt", Evidence{Type: OutstandingFailedCredits, Level: level(3), Value: number(19), Threshold: number(24), Detail: "Nợ đọng 19 TC, ngưỡng trên 24 TC."},
			"Nợ đọng 19 TC, vi phạm khi trên 24 TC. Xếp Nguy cơ vì đã trên 16 TC."},
		{"ratio", Evidence{Type: TermFailedCreditRatio, Level: level(2), Value: number(0.25), Threshold: number(0.5), Detail: "Không đạt 4/16 TC (25%), ngưỡng trên 50%."},
			"Không đạt 4/16 TC (25%), vi phạm khi trên 50%. Xếp Chú ý vì đã trên 20%."},
		{"term gpa", Evidence{Type: TermGPA, Level: level(3), Value: number(1.1), Threshold: number(1), Detail: "TB học kỳ 1.1, ngưỡng dưới 1."},
			"TB học kỳ 1.1, vi phạm khi dưới 1. Xếp Nguy cơ vì còn dưới 1.2."},
		{"violated is already clear", Evidence{Type: OutstandingFailedCredits, Level: level(4), Value: number(30), Threshold: number(24), Detail: "Nợ đọng 30 TC, ngưỡng trên 24 TC."},
			"Nợ đọng 30 TC, ngưỡng trên 24 TC."},
		{"bounds that do not give the stored level are left out", Evidence{Type: OutstandingFailedCredits, Level: level(1), Value: number(19), Threshold: number(24), Detail: "Nợ đọng 19 TC, ngưỡng trên 24 TC."},
			"Nợ đọng 19 TC, ngưỡng trên 24 TC."},
	} {
		evidence := []Evidence{c.in}
		explainLevels(evidence, config)
		if evidence[0].Detail != c.want {
			t.Errorf("%s: %q, want %q", c.name, evidence[0].Detail, c.want)
		}
	}
}
