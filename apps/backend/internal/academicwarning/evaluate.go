package academicwarning

import (
	"fmt"
	"math"
	"slices"
	"strconv"
)

// Facts are the per-student figures of one evaluated term (SPEC 09 §4).
type Facts struct {
	TermCode string
	// ScoresPending is set while the term's scores are not finalized (SPEC 08 §6): the criteria on
	// the term's scores are not evaluated.
	ScoresPending           bool
	IsActive                bool
	RegistrationCount       int64
	RegisteredCredits       float64
	FailedCredits           float64
	PendingCredits          float64
	OutstandingCredits      float64
	DebtCourses             []DebtCourse
	NoProgram               bool
	HasEarlierRegistration  bool
	IsFirstTerm             bool
	HasTermDecision         bool
	TermGPA4                *float64
	CumulativeGPA4          *float64
	CumulativePassedCredits *float64
	// Copied holds the evidence copied from a source term by criterion; those criteria are not
	// evaluated on the term (SPEC 09 §5.1).
	Copied map[string]Evidence
}

const (
	StatusViolated      = "VIOLATED"
	StatusMet           = "MET"
	StatusNoData        = "NO_DATA"
	StatusNotApplicable = "NOT_APPLICABLE"
	// StatusPendingScores marks a criterion on scores of a term not finalized.
	StatusPendingScores = "PENDING_SCORES"
)

// Levels run from 0 (safe) to 4 (the regulation threshold is crossed) (SPEC 09 §3).
const (
	MaxLevel = 4
	// AtRiskLevel and above need the advisor's attention.
	AtRiskLevel = 3
	// ReviewLevel and above wait for a review; An toàn and Theo dõi do not.
	ReviewLevel = 2
)

// LevelLabels names each level, indexed by level.
var LevelLabels = [MaxLevel + 1]string{"An toàn", "Theo dõi", "Chú ý", "Nguy cơ", "Vi phạm"}

type Evidence struct {
	Type   string `json:"criterion_type"`
	Status string `json:"status"`
	// Level is nil when the criterion has no data or does not apply.
	Level *int `json:"level"`
	// Score places the value between the level cuts on 0–1 (§3.3); nil along with Level.
	Score     *float64 `json:"score"`
	Value     *float64 `json:"value"`
	Threshold *float64 `json:"threshold"`
	Detail    string   `json:"detail"`
	// Courses lists the failed courses of the debt check, cleared ones with the reason.
	Courses []DebtCourse `json:"courses,omitempty"`
	// CopiedFrom is set when the criterion was copied from another term's result (SPEC 09 §5.1).
	CopiedFrom *CopiedFrom `json:"copied_from,omitempty"`
}

type Result struct {
	// Level is the highest level of the criteria, nil when none had data.
	Level *int `json:"level"`
	// Score is the highest score of the criteria, nil along with Level.
	Score       *float64   `json:"score"`
	AtRiskCount int        `json:"at_risk_count"`
	Evidence    []Evidence `json:"evidence"`
}

// Evaluate applies the enabled criteria of a validated config. The student's level is the highest
// level of a criterion, so level 4 means at least one regulation case of a warning.
func Evaluate(f Facts, config Config) Result {
	result := Result{Evidence: []Evidence{}}
	for _, c := range config.Criteria {
		if !c.IsEnabled {
			continue
		}
		p, err := parseParams(c.Type, c.Params)
		if err != nil {
			continue
		}
		e := evaluateCriterion(c.Type, p, f)
		e.Type = c.Type
		if e.Level != nil {
			if result.Level == nil || *e.Level > *result.Level {
				result.Level = e.Level
			}
			if *e.Level >= AtRiskLevel {
				result.AtRiskCount++
			}
		}
		if e.Score != nil && (result.Score == nil || *e.Score > *result.Score) {
			result.Score = e.Score
		}
		result.Evidence = append(result.Evidence, e)
	}
	return result
}

// levelAbove counts the cuts a value exceeds; exceeding the regulation maximum is level 4.
func levelAbove(value float64, cuts []float64, max float64) int {
	if value > max {
		return MaxLevel
	}
	level := 0
	for _, c := range cuts {
		if value > c {
			level++
		}
	}
	return level
}

// The score of a value runs through anchors at 0, 0.2, 0.4, 0.6, 0.8 and 1: the safe end, the three
// level cuts, the regulation threshold and saturation. Between two anchors it is linear, so the
// level band of a score, [0, 0.2] for level 0 and (0.2·k, 0.2·(k+1)] for level k ≥ 1, is the level of the value (SPEC 09 §3.3).
var scoreAnchors = [6]float64{0, 0.2, 0.4, 0.6, 0.8, 1}

// scoreAlong interpolates x over non-decreasing anchor positions. A value on an anchor takes that
// anchor's score exactly; on repeated anchors, the lowest one.
func scoreAlong(x float64, at [6]float64) float64 {
	for j, a := range at {
		switch {
		case x == a:
			return scoreAnchors[j]
		case x < a:
			if j == 0 {
				return scoreAnchors[0]
			}
			return scoreAnchors[j-1] + (scoreAnchors[j]-scoreAnchors[j-1])*(x-at[j-1])/(a-at[j-1])
		}
	}
	return scoreAnchors[5]
}

// scoreAbove scores a value that is worse when larger: 0, the cuts, the maximum, then twice the
// maximum as saturation.
func scoreAbove(value float64, cuts []float64, max float64) float64 {
	return scoreAlong(value, [6]float64{0, cuts[0], cuts[1], cuts[2], max, 2 * max})
}

// scoreBelow scores a GPA, worse when smaller: 4, the minimum plus each margin, the minimum, then 0.
// Values are negated so the anchors rise; the margins are rounded as in levelBelow.
func scoreBelow(value, min float64, margins []float64) float64 {
	at := [6]float64{-4, 0, 0, 0, -min, 0}
	for i, m := range margins {
		at[i+1] = -math.Round((min+m)*1000) / 1000
	}
	at[0] = math.Min(at[0], at[1])
	return scoreAlong(-value, at)
}

// levelBelow counts the margins above a minimum that a value is under; under the minimum is level 4.
func levelBelow(value, min float64, margins []float64) int {
	if value < min {
		return MaxLevel
	}
	level := 0
	for _, m := range margins {
		// Rounded so that 1 + 0.2 compares equal to a GPA of 1.2.
		if value < math.Round((min+m)*1000)/1000 {
			level++
		}
	}
	return level
}

func evaluateCriterion(t string, p params, f Facts) Evidence {
	if e, ok := f.Copied[t]; ok {
		return e
	}
	if f.ScoresPending && (t == TermFailedCreditRatio || t == TermGPA || t == CumulativeGPAByYear) {
		return Evidence{Status: StatusPendingScores, Detail: "Kỳ chưa chốt điểm; tiêu chí này được đánh giá sau khi chốt điểm kỳ."}
	}
	switch t {
	case TermFailedCreditRatio:
		if f.RegisteredCredits <= 0 {
			return Evidence{Status: StatusNoData, Detail: "Không có TC đăng ký tính khối lượng trong kỳ."}
		}
		ratio := f.FailedCredits / f.RegisteredCredits
		detail := fmt.Sprintf("Không đạt %s/%s TC (%s%%), ngưỡng trên %s%%.", num(f.FailedCredits), num(f.RegisteredCredits), num(math.Round(ratio*1000)/10), num(p.MaxRatio*100))
		if f.PendingCredits > 0 {
			detail += fmt.Sprintf(" Còn %s TC chờ điểm.", num(f.PendingCredits))
		}
		return compare(levelAbove(ratio, p.LevelCuts, p.MaxRatio), scoreAbove(ratio, p.LevelCuts, p.MaxRatio), ratio, p.MaxRatio, detail)
	case OutstandingFailedCredits:
		if f.RegistrationCount == 0 {
			return Evidence{Status: StatusNotApplicable, Detail: "Không có đăng ký trong kỳ; chỉ xét tiêu chí không đăng ký học phần."}
		}
		detail := fmt.Sprintf("Nợ đọng %s TC, ngưỡng trên %s TC.", num(f.OutstandingCredits), num(p.MaxCredits))
		cleared := 0
		for _, c := range f.DebtCourses {
			if c.Status != DebtOutstanding {
				cleared++
			}
		}
		if cleared > 0 {
			detail += fmt.Sprintf(" Đã xóa nợ %d học phần (miễn, chuyển điểm hoặc thay bằng học phần cùng nhóm tự chọn).", cleared)
		}
		if f.NoProgram && len(f.DebtCourses) > cleared {
			detail += " Chưa xác định được CTĐT áp dụng nên chưa xét thay thế học phần tự chọn."
		}
		e := compare(levelAbove(f.OutstandingCredits, p.LevelCuts, p.MaxCredits), scoreAbove(f.OutstandingCredits, p.LevelCuts, p.MaxCredits), f.OutstandingCredits, p.MaxCredits, detail)
		e.Courses = f.DebtCourses
		return e
	case TermGPA:
		if f.TermGPA4 == nil {
			return Evidence{Status: StatusNoData, Detail: "Chưa có TB học kỳ."}
		}
		threshold, label := p.Min, ""
		if f.IsFirstTerm {
			threshold, label = p.FirstTermMin, " (học kỳ đầu)"
		}
		return compare(levelBelow(*f.TermGPA4, threshold, p.LevelMargins), scoreBelow(*f.TermGPA4, threshold, p.LevelMargins), *f.TermGPA4, threshold,
			fmt.Sprintf("TB học kỳ %s, ngưỡng dưới %s%s.", num(*f.TermGPA4), num(threshold), label))
	case NoRegistration:
		switch {
		case slices.Contains(p.SkipTermCodes, f.TermCode):
			return Evidence{Status: StatusNotApplicable, Detail: "Không xét học kỳ " + f.TermCode + "."}
		case f.RegistrationCount > 0:
			return Evidence{Status: StatusMet, Level: level(0), Score: score(0), Detail: "Có đăng ký học phần trong kỳ."}
		case !f.HasEarlierRegistration || !f.IsActive:
			return Evidence{Status: StatusNotApplicable, Detail: "Không thuộc diện xét đăng ký học phần."}
		case f.HasTermDecision:
			// A decision is not read as a justified reason; reviewers compare it after the run.
			return Evidence{Status: StatusViolated, Level: level(MaxLevel), Score: score(1), Detail: "Không đăng ký học phần trong kỳ. Sinh viên có quyết định trong kỳ, cần đối chiếu lý do."}
		}
		return Evidence{Status: StatusViolated, Level: level(MaxLevel), Score: score(1), Detail: "Không đăng ký học phần trong kỳ."}
	case CumulativeGPAByYear:
		if f.CumulativeGPA4 == nil || f.CumulativePassedCredits == nil {
			return Evidence{Status: StatusNoData, Detail: "Chưa có TB tích lũy."}
		}
		year := yearLevel(*f.CumulativePassedCredits, p.CreditMilestones)
		threshold := p.MinByYear[year-1]
		label := "năm thứ " + strconv.Itoa(year)
		if year == len(p.MinByYear) && year > 1 {
			label += " trở lên"
		}
		return compare(levelBelow(*f.CumulativeGPA4, threshold, p.LevelMargins), scoreBelow(*f.CumulativeGPA4, threshold, p.LevelMargins), *f.CumulativeGPA4, threshold,
			fmt.Sprintf("TB tích lũy %s, trình độ %s (%s TC tích lũy), ngưỡng dưới %s.", num(*f.CumulativeGPA4), label, num(*f.CumulativePassedCredits), num(threshold)))
	}
	return Evidence{Status: StatusNoData}
}

// yearLevel is the study year (from 1) of accumulated credits: one plus the milestones reached.
func yearLevel(credits float64, milestones []float64) int {
	year := 1
	for _, m := range milestones {
		if credits >= m {
			year++
		}
	}
	return year
}

// compare reports a level and score with the value and regulation threshold; level 4 is a violation.
func compare(lvl int, sc, value, threshold float64, detail string) Evidence {
	status := StatusMet
	if lvl == MaxLevel {
		status = StatusViolated
	}
	return Evidence{Status: status, Level: &lvl, Score: &sc, Value: &value, Threshold: &threshold, Detail: detail}
}

func level(l int) *int { return &l }

func score(s float64) *float64 { return &s }

// num formats a number without trailing zeros, with a decimal point like the score pages.
func num(v float64) string {
	return strconv.FormatFloat(math.Round(v*100)/100, 'f', -1, 64)
}
