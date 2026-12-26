package academicwarning

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5/pgtype"
)

// summerTerm is left out of the observations, as the university issues no warning for it.
const summerTerm = "HK03"

// HistoryTerm is the stored result of one evaluated term of a student (SPEC 21 §8).
type HistoryTerm struct {
	ID                 int64              `json:"id"`
	AcademicTermID     int64              `json:"academic_term_id"`
	AcademicYearID     int64              `json:"academic_year_id"`
	YearStudy          string             `json:"year_study"`
	TermCode           string             `json:"term_code"`
	ClassCode          string             `json:"class_code"`
	Level              *int16             `json:"level"`
	Score              *float64           `json:"score"`
	AtRiskCount        int32              `json:"at_risk_count"`
	Evidence           []Evidence         `json:"evidence"`
	HasOfficialWarning bool               `json:"has_official_warning"`
	ReviewStatus       string             `json:"review_status"`
	ReviewNote         string             `json:"review_note"`
	ReviewedAt         pgtype.Timestamptz `json:"reviewed_at"`
	UpdatedAt          pgtype.Timestamptz `json:"updated_at"`
	RunID              int64              `json:"run_id"`
	RunCreatedAt       pgtype.Timestamptz `json:"run_created_at"`
	CriteriaSetCode    string             `json:"criteria_set_code"`
	// ScoresFinalized is false for an early run: only outstanding credits and registration count.
	ScoresFinalized   bool     `json:"scores_finalized"`
	TermGPA4          *float64 `json:"term_gpa_4"`
	CumulativeGPA4    *float64 `json:"cumulative_gpa_4"`
	CumulativeCredits *float64 `json:"cumulative_passed_credits"`
	// YearLevel is the study year of the accumulated credits under the term's criteria set.
	YearLevel *int `json:"year_level"`
	ConductSupport
	ActivitySupport
	// cumulative holds the year milestones and thresholds of the term's criteria set, if enabled.
	cumulative *params
}

// Observation is one remark drawn from a student's terms by a fixed rule (SPEC 21 §8).
type Observation struct {
	Kind string `json:"kind"`
	// Tone is WORSE, BETTER or WATCH.
	Tone string `json:"tone"`
	Text string `json:"text"`
}

type StudentHistory struct {
	Terms        []HistoryTerm `json:"terms"`
	Observations []Observation `json:"observations"`
}

// StudentHistory lists a student's stored results by term, within the advisor scope, with the
// remarks of the main terms.
func (s *Service) StudentHistory(ctx context.Context, studentCode string) (StudentHistory, error) {
	result := StudentHistory{Terms: []HistoryTerm{}, Observations: []Observation{}}
	rows, err := s.q.StudentAcademicWarningHistory(ctx, db.StudentAcademicWarningHistoryParams{StudentCode: studentCode, ScopeAccountID: auth.ScopeAccountID(ctx)})
	if err != nil {
		return result, err
	}
	for _, r := range rows {
		t := HistoryTerm{ID: r.ID, AcademicTermID: r.AcademicTermID, AcademicYearID: r.AcademicYearID, YearStudy: r.YearCode, TermCode: r.TermCode, ClassCode: r.ClassCode,
			AtRiskCount: r.AtRiskCount, Evidence: []Evidence{}, HasOfficialWarning: r.HasOfficialWarning, ReviewStatus: r.ReviewStatus, ReviewNote: r.ReviewNote,
			ReviewedAt: r.ReviewedAt, UpdatedAt: r.UpdatedAt, RunID: r.RunID, RunCreatedAt: r.RunCreatedAt, CriteriaSetCode: r.CriteriaSetCode, ScoresFinalized: r.ScoresFinalized,
			TermGPA4: optionalFloat(r.TermGpa4), CumulativeGPA4: optionalFloat(r.CumulativeGpa4), CumulativeCredits: optionalFloat(r.CumulativePassedCredits)}
		t.ConductSupport = conductSupport(r.ConductScore, r.ConductTermCode, r.ConductYearCode, r.ConductPriority, r.ReviewPriority, conductThreshold(r.CriteriaSnapshot))
		t.ActivitySupport = ActivitySupport{ActivityHeld: r.ActivityHeld, ActivityJoined: r.ActivityJoined, ActivityPriority: r.ActivityPriority}
		if r.Level.Valid {
			t.Level = &r.Level.Int16
		}
		if r.Score.Valid {
			t.Score = &r.Score.Float64
		}
		if err = json.Unmarshal(r.Evidence, &t.Evidence); err != nil {
			return result, err
		}
		var config Config
		if err = json.Unmarshal(r.CriteriaSnapshot, &config); err != nil {
			return result, err
		}
		explainLevels(t.Evidence, config)
		for _, c := range config.Criteria {
			if p, e := parseParams(c.Type, c.Params); c.Type == CumulativeGPAByYear && c.IsEnabled && e == nil {
				t.cumulative = &p
			}
		}
		if t.cumulative != nil && t.CumulativeCredits != nil {
			year := yearLevel(*t.CumulativeCredits, t.cumulative.CreditMilestones)
			t.YearLevel = &year
		}
		result.Terms = append(result.Terms, t)
	}
	result.Observations = observe(result.Terms)
	return result, nil
}

func termLabel(t HistoryTerm) string { return t.TermCode + " " + t.YearStudy }

func levelLabel(t HistoryTerm) string { return LevelLabels[*t.Level] + " (" + termLabel(t) + ")" }

func (t HistoryTerm) evidence(criterion string) *Evidence {
	for i := range t.Evidence {
		if t.Evidence[i].Type == criterion {
			return &t.Evidence[i]
		}
	}
	return nil
}

// observe applies the five remark rules to the main terms, oldest first (SPEC 21 §8).
func observe(all []HistoryTerm) []Observation {
	result := []Observation{}
	terms := []HistoryTerm{}
	for _, t := range all {
		if t.TermCode != summerTerm {
			terms = append(terms, t)
		}
	}
	if len(terms) == 0 {
		return result
	}
	last := terms[len(terms)-1]
	add := func(kind, tone, text string) { result = append(result, Observation{kind, tone, text}) }

	// 1. The level rose, or fell, over the last two changes; early runs miss the score criteria.
	leveled := filter(terms, func(t HistoryTerm) bool { return t.Level != nil && t.ScoresFinalized })
	if n := len(leveled); n >= 3 {
		a, b, c := leveled[n-3], leveled[n-2], leveled[n-1]
		path := levelLabel(a) + " → " + levelLabel(b) + " → " + levelLabel(c)
		switch {
		case *a.Level < *b.Level && *b.Level < *c.Level:
			add("LEVEL_TREND", "WORSE", "Mức xấu đi 2 kỳ liên tiếp: "+path+".")
		case *a.Level > *b.Level && *b.Level > *c.Level:
			add("LEVEL_TREND", "BETTER", "Mức tốt lên 2 kỳ liên tiếp: "+path+".")
		}
	}

	// 2. The cumulative GPA fell three terms in a row; how far it still is from the threshold.
	cumulative := filter(terms, func(t HistoryTerm) bool { return t.CumulativeGPA4 != nil })
	if n := len(cumulative); n >= 4 {
		recent := cumulative[n-4:]
		falling, values := true, []string{}
		for i, t := range recent {
			falling = falling && (i == 0 || *t.CumulativeGPA4 < *recent[i-1].CumulativeGPA4)
			values = append(values, num(*t.CumulativeGPA4))
		}
		if falling {
			text := "TB tích lũy giảm 3 kỳ liên tiếp: " + strings.Join(values, " → ") + " (đến " + termLabel(recent[3]) + ")"
			if e := recent[3].evidence(CumulativeGPAByYear); e != nil && e.Threshold != nil {
				gpa, threshold := *recent[3].CumulativeGPA4, *e.Threshold
				if gpa < threshold {
					text += fmt.Sprintf(", đã dưới ngưỡng %s", num(threshold))
				} else {
					text += fmt.Sprintf(", còn cách ngưỡng %s là %s", num(threshold), num(gpa-threshold))
				}
			}
			add("CUMULATIVE_DECLINE", "WORSE", text+".")
		}
	}

	// 3. A few credits more move the student to the next study year and its higher threshold, as of
	// the latest term with accumulated credits.
	withCredits := filter(terms, func(t HistoryTerm) bool { return t.CumulativeCredits != nil })
	if n := len(withCredits); n > 0 {
		recent := withCredits[n-1]
		if p, credits := recent.cumulative, recent.CumulativeCredits; p != nil && recent.YearLevel != nil && *recent.YearLevel <= len(p.CreditMilestones) {
			year := *recent.YearLevel
			if remain := p.CreditMilestones[year-1] - *credits; remain > 0 && remain < 10 {
				next := p.MinByYear[year]
				text := fmt.Sprintf("Đã tích lũy %s TC, còn %s TC nữa lên trình độ năm thứ %d: ngưỡng TB tích lũy tăng từ %s lên %s",
					num(*credits), num(remain), year+1, num(p.MinByYear[year-1]), num(next))
				if gpa := recent.CumulativeGPA4; gpa != nil && *gpa < next {
					text += fmt.Sprintf("; TB tích lũy hiện tại %s chưa đạt ngưỡng mới", num(*gpa))
				}
				add("YEAR_LEVEL", "WATCH", text+".")
			}
		}
	}

	// 4. Outstanding credits grew by 8 or more over two terms, or are within 6 of the threshold.
	debts := filter(terms, func(t HistoryTerm) bool {
		e := t.evidence(OutstandingFailedCredits)
		return e != nil && e.Value != nil && e.Threshold != nil
	})
	if n := len(debts); n > 0 {
		latest := debts[n-1].evidence(OutstandingFailedCredits)
		value, max := *latest.Value, *latest.Threshold
		parts := []string{}
		if n >= 3 {
			if before := *debts[n-3].evidence(OutstandingFailedCredits).Value; value-before >= 8 {
				parts = append(parts, fmt.Sprintf("Nợ đọng tăng từ %s TC (%s) lên %s TC (%s)", num(before), termLabel(debts[n-3]), num(value), termLabel(debts[n-1])))
			}
		}
		if value <= max && max-value < 6 && value > 0 {
			near := fmt.Sprintf("còn %s TC là vượt ngưỡng %s TC", num(max-value), num(max))
			if len(parts) == 0 {
				near = fmt.Sprintf("Nợ đọng %s TC (%s), %s", num(value), termLabel(debts[n-1]), near)
			}
			parts = append(parts, near)
		}
		if len(parts) > 0 {
			add("DEBT", "WORSE", strings.Join(parts, ", ")+".")
		}
	}

	// 5. The university already issued a warning for the latest term, maybe several terms in a row.
	if last.HasOfficialWarning {
		streak := 0
		for i := len(terms) - 1; i >= 0 && terms[i].HasOfficialWarning; i-- {
			streak++
		}
		text := "Đã có quyết định cảnh báo học vụ cho kỳ " + termLabel(last)
		if streak > 1 {
			text = fmt.Sprintf("Đã có quyết định cảnh báo học vụ %d kỳ liên tiếp (đến %s)", streak, termLabel(last))
		}
		add("OFFICIAL_WARNING", "WORSE", text+"; cần theo dõi sát kỳ tiếp theo.")
	}
	return result
}

func filter(terms []HistoryTerm, keep func(HistoryTerm) bool) []HistoryTerm {
	result := []HistoryTerm{}
	for _, t := range terms {
		if keep(t) {
			result = append(result, t)
		}
	}
	return result
}
