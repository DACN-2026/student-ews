package academicwarning

import (
	"encoding/json"
	"errors"
	"reflect"
	"strconv"
	"strings"
	"testing"
)

func conductConfig(margins string, round bool, averageOf string, consecutive bool) Config {
	score := `{"min":50,"level_margins":` + margins
	return Config{Criteria: []Criterion{
		{Type: TermConductScore, Params: json.RawMessage(score + `}`), IsEnabled: true, SortOrder: 1},
		{Type: YearConductScore, Params: json.RawMessage(score + `,"round":` + strconv.FormatBool(round) + `}`), IsEnabled: true, SortOrder: 2},
		{Type: CumulativeConductScore, Params: json.RawMessage(score + `,"round":` + strconv.FormatBool(round) + `,"average_of":"` + averageOf + `"}`), IsEnabled: true, SortOrder: 3},
		{Type: ConsecutiveWeakConduct, Params: json.RawMessage(`{"min":50}`), IsEnabled: consecutive, SortOrder: 4},
	}}
}

func qd99() Config { return conductConfig("[15,10,5]", true, "TERMS", true) }
func tt40() Config { return conductConfig("[20,10,5]", false, "YEARS", false) }

// only keeps one criterion enabled, so a level comes from it alone.
func only(config Config, criterion string) Config {
	for i := range config.Criteria {
		config.Criteria[i].IsEnabled = config.Criteria[i].Type == criterion
	}
	return config
}

// terms builds facts from "year/term:score"; "-" is a missing score, a final L a term on leave.
func terms(entries ...string) ConductFacts {
	var f ConductFacts
	for _, entry := range entries {
		key, score, _ := strings.Cut(entry, ":")
		term := ConductTerm{Key: key, OnLeave: strings.HasSuffix(score, "L")}
		if v, err := strconv.ParseFloat(strings.TrimSuffix(score, "L"), 64); err == nil {
			term.Score = &v
		}
		f.Terms = append(f.Terms, term)
	}
	return f
}

func levelOf(t *testing.T, r Result) int {
	t.Helper()
	if r.Level == nil {
		t.Fatalf("level is nil: %+v", r)
	}
	return *r.Level
}

func TestConductTermLevels(t *testing.T) {
	for name, c := range map[string]struct {
		config Config
		levels map[float64]int
	}{
		"qd99": {qd99(), map[float64]int{100: 0, 65: 0, 64: 1, 60: 1, 59: 2, 55: 2, 54: 3, 50: 3, 49: 4, 0: 4}},
		"tt40": {tt40(), map[float64]int{100: 0, 70: 0, 69: 1, 60: 1, 59: 2, 55: 2, 54: 3, 50: 3, 49: 4, 0: 4}},
	} {
		for score, want := range c.levels {
			facts := terms("2025-2026/HK01:" + strconv.FormatFloat(score, 'f', -1, 64))
			if got := levelOf(t, EvaluateConduct(facts, only(c.config, TermConductScore))); got != want {
				t.Errorf("%s: score %v: level %d, want %d", name, score, got, want)
			}
		}
	}
}

func TestConductRounding(t *testing.T) {
	facts := terms("2025-2026/HK01:49", "2025-2026/HK02:50")
	old := EvaluateConduct(facts, only(qd99(), YearConductScore))
	if levelOf(t, old) != 3 || *old.Evidence[0].Value != 50 {
		t.Errorf("qd99 rounds 49.5 to 50: %+v", old.Evidence[0])
	}
	current := EvaluateConduct(facts, only(tt40(), YearConductScore))
	if levelOf(t, current) != 4 || *current.Evidence[0].Value != 49.5 {
		t.Errorf("tt40 keeps 49.5: %+v", current.Evidence[0])
	}
}

func TestConductCumulativeMethods(t *testing.T) {
	facts := terms("2024-2025/HK01:80", "2024-2025/HK02:80", "2025-2026/HK01:50")
	old := EvaluateConduct(facts, only(qd99(), CumulativeConductScore)).Evidence[0]
	if *old.Value != 70 || !strings.Contains(old.Detail, "3 kỳ") {
		t.Errorf("qd99 averages every term: %+v", old)
	}
	current := EvaluateConduct(facts, only(tt40(), CumulativeConductScore)).Evidence[0]
	if *current.Value != 65 || !strings.Contains(current.Detail, "2 năm học") {
		t.Errorf("tt40 averages the year means: %+v", current)
	}
}

func TestConductSummerIgnored(t *testing.T) {
	with := terms("2024-2025/HK02:80", "2024-2025/HK03:10", "2025-2026/HK01:45")
	without := terms("2024-2025/HK02:80", "2025-2026/HK01:45")
	if a, b := EvaluateConduct(with, qd99()), EvaluateConduct(without, qd99()); !reflect.DeepEqual(a, b) {
		t.Errorf("summer changed the result: %+v != %+v", a, b)
	}
}

func TestConsecutiveWeak(t *testing.T) {
	for _, c := range []struct {
		facts    ConductFacts
		level    int
		count    float64
		contains string
	}{
		// One weak term is left to the score criteria; only a streak is judged here.
		{terms("2024-2025/HK01:45"), 0, 1, "từ 2 học kỳ liên tiếp mới xếp Loại yếu"},
		{terms("2024-2025/HK01:45", "2024-2025/HK02:48"), 4, 2, "diện tạm ngừng học"},
		{terms("2024-2025/HK01:45", "2024-2025/HK02:-L", "2025-2026/HK01:48"), 4, 2, "diện tạm ngừng học"},
		{terms("2024-2025/HK01:45", "2024-2025/HK02:-", "2025-2026/HK01:48"), 0, 1, "Thiếu điểm kỳ HK02 2024-2025"},
		{terms("2024-2025/HK01:45", "2024-2025/HK02:48", "2025-2026/HK01:80"), 0, 0, "buộc thôi học"},
		{terms("2024-2025/HK01:80", "2024-2025/HK02:45", "2025-2026/HK01:48"), 4, 2, "diện tạm ngừng học"},
		// A missing score ends the earlier streak as well as the count.
		{terms("2024-2025/HK01:45", "2024-2025/HK02:48", "2025-2026/HK01:-", "2025-2026/HK02:40"), 0, 1, "buộc thôi học"},
	} {
		r := EvaluateConduct(c.facts, only(qd99(), ConsecutiveWeakConduct))
		e := r.Evidence[0]
		if levelOf(t, r) != c.level || *e.Value != c.count || !strings.Contains(e.Detail, c.contains) {
			t.Errorf("%+v: level %d value %v detail %q, want %d %v %q", c.facts, *r.Level, *e.Value, e.Detail, c.level, c.count, c.contains)
		}
	}
	// One streak still running is not yet the second time.
	running := EvaluateConduct(terms("2024-2025/HK01:45", "2024-2025/HK02:48", "2025-2026/HK01:40"), only(qd99(), ConsecutiveWeakConduct))
	if strings.Contains(running.Evidence[0].Detail, "buộc thôi học") {
		t.Errorf("a running streak is the first time: %q", running.Evidence[0].Detail)
	}
}

func TestConductNoTermScore(t *testing.T) {
	r := EvaluateConduct(terms("2024-2025/HK02:45", "2025-2026/HK01:-"), qd99())
	if r.Level != nil || r.Score != nil || len(r.Evidence) != 4 {
		t.Fatalf("no score of the term: %+v", r)
	}
	for _, e := range r.Evidence {
		if e.Status != StatusNoData || e.Level != nil {
			t.Errorf("%s: %+v", e.Type, e)
		}
	}
}

func TestConductDetail(t *testing.T) {
	e := EvaluateConduct(terms("2025-2026/HK01:58"), only(tt40(), TermConductScore)).Evidence[0]
	if *e.Level != 2 || *e.Value != 58 || *e.Threshold != 50 || e.Status != StatusMet {
		t.Errorf("evidence: %+v", e)
	}
	if want := "Điểm rèn luyện học kỳ 58, loại yếu khi dưới 50. Xếp Chú ý vì còn dưới 60."; e.Detail != want {
		t.Errorf("detail %q, want %q", e.Detail, want)
	}
}

// Score stays in the band of its level: [0, 0.2] for level 0, (0.2·k, 0.2·(k+1)] for level k ≥ 1.
func TestConductScoreBands(t *testing.T) {
	for _, config := range []Config{qd99(), tt40()} {
		for half := 0; half <= 200; half++ {
			score := float64(half) / 2
			r := EvaluateConduct(terms("2025-2026/HK01:"+strconv.FormatFloat(score, 'f', -1, 64)), only(config, TermConductScore))
			k, s := levelOf(t, r), *r.Score
			low, high := 0.2*float64(k), 0.2*float64(k+1)
			if s > high+1e-9 || (k > 0 && s <= low+1e-9) || s < 0 {
				t.Errorf("score %v: level %d has band score %v", score, k, s)
			}
		}
	}
}

func TestConductParams(t *testing.T) {
	for _, c := range []Criterion{
		{Type: TermConductScore, Params: json.RawMessage(`{"min":101,"level_margins":[0,0,0]}`), IsEnabled: true},
		{Type: TermConductScore, Params: json.RawMessage(`{"min":50,"level_margins":[5,10,15]}`), IsEnabled: true},
		{Type: TermConductScore, Params: json.RawMessage(`{"min":90,"level_margins":[20,10,5]}`), IsEnabled: true},
		{Type: YearConductScore, Params: json.RawMessage(`{"min":50,"level_margins":[20,10,5]}`), IsEnabled: true},
		{Type: CumulativeConductScore, Params: json.RawMessage(`{"min":50,"level_margins":[20,10,5],"round":false,"average_of":"X"}`), IsEnabled: true},
		{Type: ConsecutiveWeakConduct, Params: json.RawMessage(`{"min":0}`), IsEnabled: true},
		{Type: TermGPA, Params: json.RawMessage(`{"min":1}`), IsEnabled: true},
	} {
		if _, err := normalizeConductCriteria([]Criterion{c}); !errors.Is(err, ErrInvalid) {
			t.Errorf("%s %s: error %v, want ErrInvalid", c.Type, c.Params, err)
		}
	}
	if _, err := normalizeConductCriteria(tt40().Criteria); err != nil {
		t.Errorf("tt40: %v", err)
	}
	if _, err := normalizeConductCriteria(only(tt40(), "").Criteria); !errors.Is(err, ErrInvalid) {
		t.Errorf("no criterion enabled: %v", err)
	}
	for _, c := range ConductCriterionTypes {
		if _, err := normalizeConductCriteria([]Criterion{{Type: c.Type, Params: c.DefaultParams, IsEnabled: true}}); err != nil {
			t.Errorf("default of %s: %v", c.Type, err)
		}
	}
}
