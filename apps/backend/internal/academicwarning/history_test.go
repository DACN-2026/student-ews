package academicwarning

import (
	"strings"
	"testing"
)

// historyTerm builds a main term of 2024-2025 onwards: index 0 is HK01 2024-2025, 1 is HK02, 2 is HK01 2025-2026…
func historyTerm(index int, level int16) HistoryTerm {
	years := []string{"2024-2025", "2025-2026", "2026-2027"}
	l := level
	return HistoryTerm{YearStudy: years[index/2], TermCode: []string{"HK01", "HK02"}[index%2], Level: &l, Evidence: []Evidence{}, ScoresFinalized: true}
}

func withCumulative(t HistoryTerm, gpa, credits, threshold float64) HistoryTerm {
	p := params{CreditMilestones: []float64{35, 70, 105}, MinByYear: []float64{1.2, 1.4, 1.6, 1.8}}
	year := yearLevel(credits, p.CreditMilestones)
	t.CumulativeGPA4, t.CumulativeCredits, t.YearLevel, t.cumulative = &gpa, &credits, &year, &p
	t.Evidence = append(t.Evidence, Evidence{Type: CumulativeGPAByYear, Value: &gpa, Threshold: &threshold})
	return t
}

func withDebt(t HistoryTerm, credits float64) HistoryTerm {
	max := 24.0
	t.Evidence = append(t.Evidence, Evidence{Type: OutstandingFailedCredits, Value: &credits, Threshold: &max})
	return t
}

func observationOf(t *testing.T, observations []Observation, kind string) *Observation {
	t.Helper()
	for i := range observations {
		if observations[i].Kind == kind {
			return &observations[i]
		}
	}
	return nil
}

func TestObserveLevelTrend(t *testing.T) {
	worse := observe([]HistoryTerm{historyTerm(0, 0), historyTerm(1, 1), historyTerm(2, 2), historyTerm(3, 3)})
	o := observationOf(t, worse, "LEVEL_TREND")
	if o == nil || o.Tone != "WORSE" || o.Text != "Mức xấu đi 2 kỳ liên tiếp: Theo dõi (HK02 2024-2025) → Chú ý (HK01 2025-2026) → Nguy cơ (HK02 2025-2026)." {
		t.Fatalf("worse: %+v", o)
	}
	better := observe([]HistoryTerm{historyTerm(0, 4), historyTerm(1, 2), historyTerm(2, 1)})
	if o := observationOf(t, better, "LEVEL_TREND"); o == nil || o.Tone != "BETTER" {
		t.Fatalf("better: %+v", o)
	}
	// One change, or a plateau, is not a trend.
	for _, levels := range [][]int16{{0, 0, 2}, {1, 3}, {2, 3, 3}} {
		terms := []HistoryTerm{}
		for i, l := range levels {
			terms = append(terms, historyTerm(i, l))
		}
		if o := observationOf(t, observe(terms), "LEVEL_TREND"); o != nil {
			t.Fatalf("%v: %+v", levels, o)
		}
	}
	// An early run of a term not finalized misses the score criteria and is left out of the trend.
	early := historyTerm(3, 0)
	early.ScoresFinalized = false
	if o := observationOf(t, observe([]HistoryTerm{historyTerm(0, 0), historyTerm(1, 1), historyTerm(2, 2), early}), "LEVEL_TREND"); o == nil || o.Tone != "WORSE" || strings.Contains(o.Text, "HK02 2025-2026") {
		t.Fatalf("early run: %+v", o)
	}
	// A summer term between two main terms is left out.
	summer := historyTerm(1, 4)
	summer.TermCode = summerTerm
	if o := observationOf(t, observe([]HistoryTerm{historyTerm(0, 0), historyTerm(1, 1), summer, historyTerm(2, 2)}), "LEVEL_TREND"); o == nil || strings.Contains(o.Text, "HK03") {
		t.Fatalf("summer: %+v", o)
	}
}

func TestObserveCumulativeDecline(t *testing.T) {
	terms := []HistoryTerm{withCumulative(historyTerm(0, 0), 2.1, 30, 1.2), withCumulative(historyTerm(1, 0), 1.95, 45, 1.4),
		withCumulative(historyTerm(2, 1), 1.8, 55, 1.4), withCumulative(historyTerm(3, 3), 1.52, 60, 1.4)}
	o := observationOf(t, observe(terms), "CUMULATIVE_DECLINE")
	if o == nil || o.Text != "TB tích lũy giảm 3 kỳ liên tiếp: 2.1 → 1.95 → 1.8 → 1.52 (đến HK02 2025-2026), còn cách ngưỡng 1.4 là 0.12." {
		t.Fatalf("decline: %+v", o)
	}
	terms[3] = withCumulative(historyTerm(3, 4), 1.3, 60, 1.4)
	if o = observationOf(t, observe(terms), "CUMULATIVE_DECLINE"); o == nil || !strings.HasSuffix(o.Text, "đã dưới ngưỡng 1.4.") {
		t.Fatalf("below: %+v", o)
	}
	// Two falls only, or a rise in between, are not a three-term decline.
	terms[2] = withCumulative(historyTerm(2, 1), 2.0, 55, 1.4)
	if o = observationOf(t, observe(terms), "CUMULATIVE_DECLINE"); o != nil {
		t.Fatalf("rise: %+v", o)
	}
}

func TestObserveYearLevel(t *testing.T) {
	near := observe([]HistoryTerm{withCumulative(historyTerm(0, 1), 1.55, 66, 1.4)})
	o := observationOf(t, near, "YEAR_LEVEL")
	if o == nil || o.Tone != "WATCH" || o.Text != "Đã tích lũy 66 TC, còn 4 TC nữa lên trình độ năm thứ 3: ngưỡng TB tích lũy tăng từ 1.4 lên 1.6; TB tích lũy hiện tại 1.55 chưa đạt ngưỡng mới." {
		t.Fatalf("near: %+v", o)
	}
	if o = observationOf(t, observe([]HistoryTerm{withCumulative(historyTerm(0, 0), 2.5, 66, 1.4)}), "YEAR_LEVEL"); o == nil || strings.Contains(o.Text, "chưa đạt") {
		t.Fatalf("above new threshold: %+v", o)
	}
	// Ten or more credits away, or already in the last year, says nothing.
	for _, credits := range []float64{60, 70, 120} {
		if o = observationOf(t, observe([]HistoryTerm{withCumulative(historyTerm(0, 0), 2.5, credits, 1.4)}), "YEAR_LEVEL"); o != nil {
			t.Fatalf("%v credits: %+v", credits, o)
		}
	}
}

func TestObserveDebt(t *testing.T) {
	grown := observe([]HistoryTerm{withDebt(historyTerm(0, 1), 8), withDebt(historyTerm(1, 2), 12), withDebt(historyTerm(2, 3), 20)})
	o := observationOf(t, grown, "DEBT")
	if o == nil || o.Text != "Nợ đọng tăng từ 8 TC (HK01 2024-2025) lên 20 TC (HK01 2025-2026), còn 4 TC là vượt ngưỡng 24 TC." {
		t.Fatalf("grown: %+v", o)
	}
	if o = observationOf(t, observe([]HistoryTerm{withDebt(historyTerm(0, 3), 19)}), "DEBT"); o == nil || o.Text != "Nợ đọng 19 TC (HK01 2024-2025), còn 5 TC là vượt ngưỡng 24 TC." {
		t.Fatalf("near: %+v", o)
	}
	// A rise of 7 credits far from the threshold says nothing.
	if o = observationOf(t, observe([]HistoryTerm{withDebt(historyTerm(0, 0), 0), withDebt(historyTerm(1, 1), 3), withDebt(historyTerm(2, 1), 7)}), "DEBT"); o != nil {
		t.Fatalf("small: %+v", o)
	}
}

func TestObserveOfficialWarning(t *testing.T) {
	a, b := historyTerm(0, 4), historyTerm(1, 4)
	a.HasOfficialWarning, b.HasOfficialWarning = true, true
	o := observationOf(t, observe([]HistoryTerm{a, b}), "OFFICIAL_WARNING")
	if o == nil || o.Text != "Đã có quyết định cảnh báo học vụ 2 kỳ liên tiếp (đến HK02 2024-2025); cần theo dõi sát kỳ tiếp theo." {
		t.Fatalf("streak: %+v", o)
	}
	if o = observationOf(t, observe([]HistoryTerm{a, historyTerm(1, 1)}), "OFFICIAL_WARNING"); o != nil {
		t.Fatalf("earlier term only: %+v", o)
	}
	if len(observe(nil)) != 0 {
		t.Fatal("no terms")
	}
}
