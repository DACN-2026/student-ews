package academicwarning

import (
	"fmt"
	"math"
	"strings"
)

const summerTermCode = "HK03"

// ConductTerm is one main term of a student's conduct record.
type ConductTerm struct {
	Key     string   // "2025-2026/HK01"
	Score   *float64 // nil when the term has no score
	OnLeave bool     // the student was on temporary leave in the term
}

// ConductFacts holds the main terms, oldest first, from the first scored one to the evaluated one,
// which is last.
type ConductFacts struct{ Terms []ConductTerm }

// EvaluateConduct applies the enabled criteria of a validated config. Without a score of the
// evaluated term nothing is judged.
func EvaluateConduct(f ConductFacts, config Config) Result {
	result := Result{Evidence: []Evidence{}}
	var terms []ConductTerm
	for _, t := range f.Terms {
		// Summer content counts towards the next main term (QĐ 99, Điều 11.1).
		if _, code := splitTermKey(t.Key); code != summerTermCode {
			terms = append(terms, t)
		}
	}
	scored := len(terms) > 0 && terms[len(terms)-1].Score != nil
	for _, c := range config.Criteria {
		if !c.IsEnabled {
			continue
		}
		p, err := parseConductParams(c.Type, c.Params)
		if err != nil {
			continue
		}
		e := Evidence{Status: StatusNoData, Detail: "Chưa có điểm rèn luyện của học kỳ này."}
		if scored {
			if c.Type == ConsecutiveWeakConduct {
				e = consecutiveWeak(terms, p.Min)
			} else {
				e = conductScore(c.Type, p, terms)
			}
		}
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

// conductScore judges the score of the term, of its academic year or of the course so far.
func conductScore(criterion string, p conductParams, terms []ConductTerm) Evidence {
	current := terms[len(terms)-1]
	year, _ := splitTermKey(current.Key)
	value, label := *current.Score, "Điểm rèn luyện học kỳ "
	suffix := ""
	switch criterion {
	case YearConductScore:
		var scores []float64
		for _, t := range terms {
			if y, _ := splitTermKey(t.Key); y == year && t.Score != nil {
				scores = append(scores, *t.Score)
			}
		}
		value, label = mean(scores), "Điểm rèn luyện năm học "+year+" là "
		suffix = fmt.Sprintf(" (tính trên %d kỳ)", len(scores))
	case CumulativeConductScore:
		var all, years []float64
		byYear := map[string][]float64{}
		var order []string
		for _, t := range terms {
			if t.Score == nil {
				continue
			}
			y, _ := splitTermKey(t.Key)
			if _, ok := byYear[y]; !ok {
				order = append(order, y)
			}
			byYear[y] = append(byYear[y], *t.Score)
			all = append(all, *t.Score)
		}
		for _, y := range order {
			years = append(years, mean(byYear[y]))
		}
		value, label = mean(all), "Điểm rèn luyện toàn khóa "
		suffix = fmt.Sprintf(" (tính trên %d kỳ)", len(all))
		if p.AverageOf == AverageOfYears {
			value = mean(years)
			suffix = fmt.Sprintf(" (tính trên %d năm học)", len(years))
		}
	}
	if p.Round {
		value = math.Floor(value + 0.5)
	}
	level := levelBelow(value, p.Min, p.LevelMargins)
	score := scoreBelow100(value, p.Min, p.LevelMargins)
	detail := label + num(value) + suffix + ", loại yếu khi dưới " + num(p.Min) + "."
	if level >= 1 && level < MaxLevel {
		detail += " Xếp " + LevelLabels[level] + " vì còn dưới " + num(p.Min+p.LevelMargins[level-1]) + "."
	}
	return conductEvidence(level, score, value, p.Min, detail)
}

// consecutiveWeak counts the weak main terms in a row up to the evaluated one (QĐ 99, Điều 13.4):
// a term on leave is passed over, a missing score ends the count.
func consecutiveWeak(terms []ConductTerm, min float64) Evidence {
	count, note := 0, ""
	i := len(terms) - 1
	for ; i >= 0; i-- {
		t := terms[i]
		if t.Score == nil {
			if t.OnLeave {
				continue
			}
			year, code := splitTermKey(t.Key)
			note = " Thiếu điểm kỳ " + code + " " + year + " nên chuỗi dừng ở đó."
			break
		}
		if *t.Score >= min {
			break
		}
		count++
	}
	// A streak of two that a passing term or a missing score has since ended was a first time (Điều 13.5).
	run, pending, earlier := 0, false, false
	for _, t := range terms {
		switch {
		case t.Score == nil:
			if !t.OnLeave {
				earlier = earlier || pending
				run, pending = 0, false
			}
		case *t.Score < min:
			run++
			pending = pending || run >= 2
		default:
			earlier = earlier || pending
			run, pending = 0, false
		}
	}
	level, score, detail := 0, 0.0, "Không có học kỳ yếu, kém liền kề."
	switch {
	case count == 1:
		// The score criteria already flag a single weak term.
		detail = "1 học kỳ yếu, kém; từ 2 học kỳ liên tiếp mới xếp Loại yếu."
	case count >= 2:
		level, score, detail = MaxLevel, 0.9, fmt.Sprintf("%d học kỳ liên tiếp yếu, kém: diện tạm ngừng học.", count)
	}
	detail += note
	if earlier {
		detail += " Trước đó đã có 2 kỳ liên tiếp yếu, kém; lần thứ hai thì buộc thôi học."
	}
	return conductEvidence(level, score, float64(count), 2, detail)
}

func conductEvidence(level int, score, value, threshold float64, detail string) Evidence {
	status := StatusMet
	if level == MaxLevel {
		status = StatusViolated
	}
	return Evidence{Status: status, Level: &level, Score: &score, Value: &value, Threshold: &threshold, Detail: detail}
}

// scoreBelow100 is scoreBelow on the 100-point scale of conduct scores.
func scoreBelow100(value, min float64, m []float64) float64 {
	return scoreAlong(-value, [6]float64{-100, -(min + m[0]), -(min + m[1]), -(min + m[2]), -min, 0})
}

// splitTermKey cuts "2025-2026/HK01" into the academic year and the term code.
func splitTermKey(key string) (year, code string) {
	year, code, _ = strings.Cut(key, "/")
	return year, code
}

func mean(values []float64) float64 {
	sum := 0.0
	for _, v := range values {
		sum += v
	}
	return sum / float64(len(values))
}
