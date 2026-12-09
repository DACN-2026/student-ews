package academicwarning

import (
	"encoding/json"
	"math"
	"strings"
	"testing"
)

func defaultConfig() Config {
	config := Config{}
	for _, t := range CriterionTypes {
		config.Criteria = append(config.Criteria, Criterion{Type: t.Type, Params: t.DefaultParams, IsEnabled: true})
	}
	return config
}

func f64(v float64) *float64 { return &v }

func evidenceOf(t *testing.T, r Result, criterion string) Evidence {
	t.Helper()
	for _, e := range r.Evidence {
		if e.Type == criterion {
			return e
		}
	}
	t.Fatalf("no evidence for %s", criterion)
	return Evidence{}
}

func statusOf(t *testing.T, r Result, criterion string) string {
	t.Helper()
	return evidenceOf(t, r, criterion).Status
}

func TestEvaluateThresholds(t *testing.T) {
	base := Facts{TermCode: "HK01", IsActive: true, RegistrationCount: 4, RegisteredCredits: 10, HasEarlierRegistration: true, TermGPA4: f64(2), CumulativeGPA4: f64(2), CumulativePassedCredits: f64(40)}
	for _, test := range []struct {
		name, criterion, status string
		change                  func(*Facts)
	}{
		{"CBHT-05 exactly half failed", TermFailedCreditRatio, StatusMet, func(f *Facts) { f.FailedCredits = 5 }},
		{"CBHT-05 over half failed", TermFailedCreditRatio, StatusViolated, func(f *Facts) { f.FailedCredits = 6 }},
		{"no registered credits", TermFailedCreditRatio, StatusNoData, func(f *Facts) { f.RegisteredCredits = 0 }},
		{"CBHT-06 exactly 24 outstanding", OutstandingFailedCredits, StatusMet, func(f *Facts) { f.OutstandingCredits = 24 }},
		{"CBHT-06 25 outstanding", OutstandingFailedCredits, StatusViolated, func(f *Facts) { f.OutstandingCredits = 25 }},
		{"outstanding without registration", OutstandingFailedCredits, StatusNotApplicable, func(f *Facts) { f.OutstandingCredits, f.RegistrationCount = 25, 0 }},
		{"CBHT-07 first term 0.9", TermGPA, StatusMet, func(f *Facts) { f.TermGPA4, f.IsFirstTerm = f64(0.9), true }},
		{"CBHT-07 later term 0.9", TermGPA, StatusViolated, func(f *Facts) { f.TermGPA4 = f64(0.9) }},
		{"term GPA missing", TermGPA, StatusNoData, func(f *Facts) { f.TermGPA4 = nil }},
		{"CBHT-08 year 1 at 1.3", CumulativeGPAByYear, StatusMet, func(f *Facts) { f.CumulativeGPA4, f.CumulativePassedCredits = f64(1.3), f64(20) }},
		{"CBHT-08 year 2 at 1.3", CumulativeGPAByYear, StatusViolated, func(f *Facts) { f.CumulativeGPA4 = f64(1.3) }},
		{"year 4+ at 1.7", CumulativeGPAByYear, StatusViolated, func(f *Facts) { f.CumulativeGPA4, f.CumulativePassedCredits = f64(1.7), f64(120) }},
		{"CBHT-09 no registration", NoRegistration, StatusViolated, func(f *Facts) { f.RegistrationCount = 0 }},
		{"CBHT-09 decision in term is compared after the run", NoRegistration, StatusViolated, func(f *Facts) { f.RegistrationCount, f.HasTermDecision = 0, true }},
		{"CBHT-09 summer term", NoRegistration, StatusNotApplicable, func(f *Facts) { f.RegistrationCount, f.TermCode = 0, "HK03" }},
		{"no earlier registration", NoRegistration, StatusNotApplicable, func(f *Facts) { f.RegistrationCount, f.HasEarlierRegistration = 0, false }},
		{"registered", NoRegistration, StatusMet, func(*Facts) {}},
	} {
		t.Run(test.name, func(t *testing.T) {
			f := base
			test.change(&f)
			if got := statusOf(t, Evaluate(f, defaultConfig()), test.criterion); got != test.status {
				t.Fatalf("status %s, want %s", got, test.status)
			}
		})
	}
}

func TestEvaluateLevels(t *testing.T) {
	base := Facts{TermCode: "HK01", IsActive: true, RegistrationCount: 4, RegisteredCredits: 10, HasEarlierRegistration: true, TermGPA4: f64(3), CumulativeGPA4: f64(3), CumulativePassedCredits: f64(40)}
	none := -1
	for _, test := range []struct {
		name, criterion string
		change          func(*Facts)
		level           int
	}{
		{"ratio 0", TermFailedCreditRatio, func(*Facts) {}, 0},
		{"ratio 0.1", TermFailedCreditRatio, func(f *Facts) { f.FailedCredits = 1 }, 1},
		{"ratio at cut 0.2", TermFailedCreditRatio, func(f *Facts) { f.FailedCredits = 2 }, 1},
		{"ratio 0.3", TermFailedCreditRatio, func(f *Facts) { f.FailedCredits = 3 }, 2},
		{"ratio at cut 0.35", TermFailedCreditRatio, func(f *Facts) { f.FailedCredits = 3.5 }, 2},
		{"ratio at regulation 0.5", TermFailedCreditRatio, func(f *Facts) { f.FailedCredits = 5 }, 3},
		{"ratio over regulation", TermFailedCreditRatio, func(f *Facts) { f.FailedCredits = 6 }, 4},
		{"ratio without credits", TermFailedCreditRatio, func(f *Facts) { f.RegisteredCredits = 0 }, none},
		{"debt 0", OutstandingFailedCredits, func(*Facts) {}, 0},
		{"debt at cut 8", OutstandingFailedCredits, func(f *Facts) { f.OutstandingCredits = 8 }, 1},
		{"debt 9", OutstandingFailedCredits, func(f *Facts) { f.OutstandingCredits = 9 }, 2},
		{"debt 17", OutstandingFailedCredits, func(f *Facts) { f.OutstandingCredits = 17 }, 3},
		{"debt at regulation 24", OutstandingFailedCredits, func(f *Facts) { f.OutstandingCredits = 24 }, 3},
		{"debt 25", OutstandingFailedCredits, func(f *Facts) { f.OutstandingCredits = 25 }, 4},
		{"term GPA 2.0", TermGPA, func(f *Facts) { f.TermGPA4 = f64(2) }, 0},
		{"term GPA 1.99", TermGPA, func(f *Facts) { f.TermGPA4 = f64(1.99) }, 1},
		{"term GPA 1.49", TermGPA, func(f *Facts) { f.TermGPA4 = f64(1.49) }, 2},
		{"term GPA at margin 1.2", TermGPA, func(f *Facts) { f.TermGPA4 = f64(1.2) }, 2},
		{"term GPA 1.19", TermGPA, func(f *Facts) { f.TermGPA4 = f64(1.19) }, 3},
		{"term GPA at regulation 1.0", TermGPA, func(f *Facts) { f.TermGPA4 = f64(1) }, 3},
		{"term GPA 0.99", TermGPA, func(f *Facts) { f.TermGPA4 = f64(0.99) }, 4},
		{"first term GPA 0.9", TermGPA, func(f *Facts) { f.TermGPA4, f.IsFirstTerm = f64(0.9), true }, 3},
		{"first term GPA 0.79", TermGPA, func(f *Facts) { f.TermGPA4, f.IsFirstTerm = f64(0.79), true }, 4},
		{"year 2 cumulative 2.4", CumulativeGPAByYear, func(f *Facts) { f.CumulativeGPA4 = f64(2.4) }, 0},
		{"year 2 cumulative 1.6", CumulativeGPAByYear, func(f *Facts) { f.CumulativeGPA4 = f64(1.6) }, 2},
		{"year 2 cumulative 1.59", CumulativeGPAByYear, func(f *Facts) { f.CumulativeGPA4 = f64(1.59) }, 3},
		{"year 2 cumulative 1.39", CumulativeGPAByYear, func(f *Facts) { f.CumulativeGPA4 = f64(1.39) }, 4},
		{"34 credits is year 1", CumulativeGPAByYear, func(f *Facts) { f.CumulativeGPA4, f.CumulativePassedCredits = f64(1.3), f64(34) }, 3},
		{"35 credits is year 2", CumulativeGPAByYear, func(f *Facts) { f.CumulativeGPA4, f.CumulativePassedCredits = f64(1.3), f64(35) }, 4},
		{"registered", NoRegistration, func(*Facts) {}, 0},
		{"not registered", NoRegistration, func(f *Facts) { f.RegistrationCount = 0 }, 4},
		{"summer term", NoRegistration, func(f *Facts) { f.RegistrationCount, f.TermCode = 0, "HK03" }, none},
	} {
		t.Run(test.name, func(t *testing.T) {
			f := base
			test.change(&f)
			e := evidenceOf(t, Evaluate(f, defaultConfig()), test.criterion)
			switch {
			case test.level == none && e.Level != nil:
				t.Fatalf("level %d, want none", *e.Level)
			case test.level != none && (e.Level == nil || *e.Level != test.level):
				t.Fatalf("level %v, want %d (%s)", e.Level, test.level, e.Detail)
			case (test.level == MaxLevel) != (e.Status == StatusViolated):
				t.Fatalf("status %s at level %d", e.Status, test.level)
			}
		})
	}
}

// While a term's scores are not finalized, only outstanding credits and registration are evaluated.
func TestEvaluatePendingScores(t *testing.T) {
	f := Facts{TermCode: "HK01", ScoresPending: true, IsActive: true, RegistrationCount: 4, RegisteredCredits: 10, FailedCredits: 8, OutstandingCredits: 30, HasEarlierRegistration: true, TermGPA4: f64(0), CumulativeGPA4: f64(0), CumulativePassedCredits: f64(0)}
	r := Evaluate(f, defaultConfig())
	for _, criterion := range []string{TermFailedCreditRatio, TermGPA, CumulativeGPAByYear} {
		if e := evidenceOf(t, r, criterion); e.Status != StatusPendingScores || e.Level != nil || e.Score != nil {
			t.Fatalf("%s: %+v", criterion, e)
		}
	}
	if e := evidenceOf(t, r, OutstandingFailedCredits); *e.Level != 4 || *r.Level != 4 || evidenceOf(t, r, NoRegistration).Status != StatusMet {
		t.Fatalf("debt and registration: %+v", r)
	}
}

func TestEvaluateStudentLevel(t *testing.T) {
	healthy := Facts{TermCode: "HK01", IsActive: true, RegistrationCount: 4, RegisteredCredits: 10, HasEarlierRegistration: true, TermGPA4: f64(3), CumulativeGPA4: f64(3), CumulativePassedCredits: f64(40)}
	r := Evaluate(healthy, defaultConfig())
	if r.Level == nil || *r.Level != 0 || r.AtRiskCount != 0 || len(r.Evidence) != 5 {
		t.Fatalf("healthy student: %+v", r)
	}
	// The student's level is the highest of the criteria; criteria at level 3 or 4 are counted.
	f := healthy
	f.TermGPA4, f.FailedCredits, f.CumulativeGPA4 = f64(1.1), 4, f64(2)
	r = Evaluate(f, defaultConfig())
	if r.Level == nil || *r.Level != 3 || r.AtRiskCount != 2 {
		t.Fatalf("two criteria at risk: level %v, at risk %d", r.Level, r.AtRiskCount)
	}
	f.OutstandingCredits = 30
	if r = Evaluate(f, defaultConfig()); *r.Level != 4 || r.AtRiskCount != 3 {
		t.Fatalf("violation: level %v, at risk %d", *r.Level, r.AtRiskCount)
	}
	// The student's score is the highest criterion score: 30 of 24…48 outstanding credits is 0.85.
	highest := 0.0
	for _, e := range r.Evidence {
		if e.Score != nil {
			highest = math.Max(highest, *e.Score)
		}
	}
	if r.Score == nil || *r.Score != highest || math.Abs(*r.Score-0.85) > 1e-9 || bandOf(*r.Score) != *r.Level {
		t.Fatalf("score: %v", r.Score)
	}

	// Disabled criteria are not evaluated; a student whose criteria have no data has no level.
	config := defaultConfig()
	for i := range config.Criteria {
		config.Criteria[i].IsEnabled = config.Criteria[i].Type == CumulativeGPAByYear
	}
	f = healthy
	f.CumulativeGPA4, f.TermGPA4 = f64(1), f64(0.5)
	r = Evaluate(f, config)
	if len(r.Evidence) != 1 || *r.Level != 4 || !strings.Contains(r.Evidence[0].Detail, "năm thứ 2") {
		t.Fatalf("disabled criteria: %+v", r)
	}
	f.CumulativeGPA4 = nil
	if r = Evaluate(f, config); r.Level != nil || r.Score != nil || r.Evidence[0].Status != StatusNoData {
		t.Fatalf("no data: %+v", r)
	}
}

func TestNormalizeCriteriaRejectsInvalidInput(t *testing.T) {
	valid := defaultConfig().Criteria
	with := func(change func([]Criterion) []Criterion) []Criterion {
		c := append([]Criterion(nil), valid...)
		return change(c)
	}
	param := func(t, raw string) func([]Criterion) []Criterion {
		return func(c []Criterion) []Criterion {
			for i := range c {
				if c[i].Type == t {
					c[i].Params = json.RawMessage(raw)
				}
			}
			return c
		}
	}
	if got, err := normalizeCriteria(valid); err != nil || got[4].SortOrder != 5 {
		t.Fatalf("valid criteria rejected: %v", err)
	}
	for name, criteria := range map[string][]Criterion{
		"duplicate type":       with(func(c []Criterion) []Criterion { return append(c, c[0]) }),
		"unknown type":         with(func(c []Criterion) []Criterion { c[0].Type = "OTHER"; return c }),
		"none enabled":         with(func(c []Criterion) []Criterion { return []Criterion{{Type: TermGPA, Params: c[2].Params}} }),
		"ratio above 1":        with(param(TermFailedCreditRatio, `{"max_ratio":1.5,"level_cuts":[0,0.2,0.35]}`)),
		"missing ratio":        with(param(TermFailedCreditRatio, `{"level_cuts":[0,0.2,0.35]}`)),
		"missing ratio cuts":   with(param(TermFailedCreditRatio, `{"max_ratio":0.5}`)),
		"ratio cuts falling":   with(param(TermFailedCreditRatio, `{"max_ratio":0.5,"level_cuts":[0,0.35,0.2]}`)),
		"ratio cut over max":   with(param(TermFailedCreditRatio, `{"max_ratio":0.5,"level_cuts":[0,0.2,0.6]}`)),
		"two debt cuts":        with(param(OutstandingFailedCredits, `{"max_credits":24,"level_cuts":[0,8]}`)),
		"negative debt cut":    with(param(OutstandingFailedCredits, `{"max_credits":24,"level_cuts":[-1,8,16]}`)),
		"unknown param":        with(param(OutstandingFailedCredits, `{"max_credits":24,"level_cuts":[0,8,16],"x":1}`)),
		"gpa above 4":          with(param(TermGPA, `{"first_term_min":0.8,"min":4.5,"level_margins":[1,0.5,0.2]}`)),
		"margins rising":       with(param(TermGPA, `{"first_term_min":0.8,"min":1,"level_margins":[0.2,0.5,1]}`)),
		"negative margin":      with(param(TermGPA, `{"first_term_min":0.8,"min":1,"level_margins":[1,0.5,-0.1]}`)),
		"milestones order":     with(param(CumulativeGPAByYear, `{"credit_milestones":[70,35,105],"min_by_year":[1.2,1.4,1.6,1.8],"level_margins":[1,0.5,0.2]}`)),
		"missing year gpa":     with(param(CumulativeGPAByYear, `{"credit_milestones":[35,70,105],"min_by_year":[1.2,1.4,1.6],"level_margins":[1,0.5,0.2]}`)),
		"missing year margins": with(param(CumulativeGPAByYear, `{"credit_milestones":[35,70,105],"min_by_year":[1.2,1.4,1.6,1.8]}`)),
		"missing skip list":    with(param(NoRegistration, `{}`)),
		"blank skip code":      with(param(NoRegistration, `{"skip_term_codes":[" "]}`)),
	} {
		if _, err := normalizeCriteria(criteria); err == nil {
			t.Fatalf("%s accepted", name)
		}
	}
}

// bandOf is the level a score falls in: [0, 0.2] is level 0 and (0.2·k, 0.2·(k+1)] is level k ≥ 1.
func bandOf(s float64) int {
	for level := 0; level < MaxLevel; level++ {
		if s <= scoreAnchors[level+1] {
			return level
		}
	}
	return MaxLevel
}

func TestScoreAnchors(t *testing.T) {
	for _, test := range []struct {
		name string
		got  float64
		want float64
	}{
		{"no failed credit", scoreAbove(0, []float64{0, 0.2, 0.35}, 0.5), 0},
		{"ratio at cut 0.2", scoreAbove(0.2, []float64{0, 0.2, 0.35}, 0.5), 0.4},
		{"ratio at regulation", scoreAbove(0.5, []float64{0, 0.2, 0.35}, 0.5), 0.8},
		{"ratio halfway to saturation", scoreAbove(0.75, []float64{0, 0.2, 0.35}, 0.5), 0.9},
		{"debt at twice the threshold", scoreAbove(48, []float64{0, 8, 16}, 24), 1},
		{"debt beyond saturation", scoreAbove(60, []float64{0, 8, 16}, 24), 1},
		{"debt 4 between 0 and 8", scoreAbove(4, []float64{0, 8, 16}, 24), 0.3},
		{"GPA 4", scoreBelow(4, 1, []float64{1, 0.5, 0.2}), 0},
		{"GPA 2.5 between 4 and 2", scoreBelow(2.5, 1, []float64{1, 0.5, 0.2}), 0.15},
		{"GPA at margin 1.2", scoreBelow(1.2, 1, []float64{1, 0.5, 0.2}), 0.6},
		{"GPA at threshold", scoreBelow(1, 1, []float64{1, 0.5, 0.2}), 0.8},
		{"GPA 0", scoreBelow(0, 1, []float64{1, 0.5, 0.2}), 1},
		{"GPA 4 on the margin 3.5 + 0.5", scoreBelow(4, 3.5, []float64{1, 0.5, 0.2}), 0.4},
	} {
		if math.Abs(test.got-test.want) > 1e-9 {
			t.Errorf("%s: %v, want %v", test.name, test.got, test.want)
		}
	}
}

// The level read from a score is the level of the value, for every value and for repeated cuts.
func TestScoreBandMatchesLevel(t *testing.T) {
	for _, cuts := range [][]float64{{0, 0.2, 0.35}, {0, 0.2, 0.2}, {0.1, 0.3, 0.5}} {
		for v := 0.0; v <= 1.2; v += 0.0025 {
			for _, x := range []float64{v, math.Round(v*1000) / 1000} {
				if l, s := levelAbove(x, cuts, 0.5), scoreAbove(x, cuts, 0.5); bandOf(s) != l {
					t.Fatalf("ratio %v cuts %v: level %d, score %v", x, cuts, l, s)
				}
			}
		}
	}
	for _, cuts := range [][]float64{{0, 8, 16}, {0, 0, 0}} {
		for v := 0.0; v <= 60; v += 0.5 {
			if l, s := levelAbove(v, cuts, 24), scoreAbove(v, cuts, 24); bandOf(s) != l {
				t.Fatalf("debt %v cuts %v: level %d, score %v", v, cuts, l, s)
			}
		}
	}
	for _, min := range []float64{0.8, 1, 1.2, 1.4, 1.6, 1.8, 3.5} {
		for _, margins := range [][]float64{{1, 0.5, 0.2}, {0.5, 0.5, 0}} {
			for i := 0; i <= 400; i++ {
				v := float64(i) / 100
				if l, s := levelBelow(v, min, margins), scoreBelow(v, min, margins); bandOf(s) != l {
					t.Fatalf("GPA %v threshold %v margins %v: level %d, score %v", v, min, margins, l, s)
				}
			}
		}
	}
}
