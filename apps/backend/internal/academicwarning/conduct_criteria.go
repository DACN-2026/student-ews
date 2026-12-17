package academicwarning

import (
	"bytes"
	"encoding/json"
)

// Conduct warnings screen students on the imported conduct scores: Quyết định 99/QĐ-ĐHĐL until the
// end of 2025-2026, Thông tư 40/2026/TT-BGDĐT from 2026-2027.
const (
	TermConductScore       = "TERM_CONDUCT_SCORE"
	YearConductScore       = "YEAR_CONDUCT_SCORE"
	CumulativeConductScore = "CUMULATIVE_CONDUCT_SCORE"
	ConsecutiveWeakConduct = "CONSECUTIVE_WEAK_CONDUCT"
)

// Ways to average the whole course: every term (QĐ 99) or the academic years (TT 40).
const (
	AverageOfTerms = "TERMS"
	AverageOfYears = "YEARS"
)

// ConductCriterionTypes is the catalog of conduct criteria in display order. A score below "min" is
// level 4 (yếu); level_margins above it give levels 1–3.
var ConductCriterionTypes = []CriterionType{
	{TermConductScore, "Điểm học kỳ", "Điểm rèn luyện của học kỳ dưới ngưỡng yếu, kém.", json.RawMessage(`{"min":50,"level_margins":[20,10,5]}`)},
	{YearConductScore, "Điểm năm học", "Trung bình điểm rèn luyện các học kỳ chính của năm học, tính đến học kỳ đang xét.", json.RawMessage(`{"min":50,"level_margins":[20,10,5],"round":false}`)},
	{CumulativeConductScore, "Điểm toàn khóa", "Trung bình điểm rèn luyện từ đầu khóa đến học kỳ đang xét.", json.RawMessage(`{"min":50,"level_margins":[20,10,5],"round":false,"average_of":"YEARS"}`)},
	{ConsecutiveWeakConduct, "Yếu, kém liên tiếp", "Số học kỳ chính liên tiếp có điểm yếu, kém tính đến học kỳ đang xét.", json.RawMessage(`{"min":50}`)},
}

type conductParams struct {
	Min          float64
	LevelMargins []float64
	Round        bool
	AverageOf    string
}

// parseConductParams decodes and validates the params of one conduct criterion. Every field of the
// type is required and unknown fields are rejected.
func parseConductParams(t string, raw json.RawMessage) (conductParams, error) {
	var p conductParams
	var v struct {
		Min          *float64  `json:"min"`
		LevelMargins []float64 `json:"level_margins"`
		Round        *bool     `json:"round"`
		AverageOf    *string   `json:"average_of"`
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&v); err != nil {
		return p, invalid("Tham số tiêu chí không hợp lệ.")
	}
	scored := t != ConsecutiveWeakConduct
	rounded := t == YearConductScore || t == CumulativeConductScore
	cumulative := t == CumulativeConductScore
	if (v.LevelMargins != nil) != scored || (v.Round != nil) != rounded || (v.AverageOf != nil) != cumulative {
		return p, invalid("Tham số tiêu chí không đúng với loại tiêu chí.")
	}
	if v.Min == nil || *v.Min <= 0 || *v.Min > 100 {
		return p, invalid("Ngưỡng yếu, kém phải lớn hơn 0 và không quá 100.")
	}
	p.Min = *v.Min
	if scored {
		m := v.LevelMargins
		if len(m) != 3 || m[2] < 0 || m[1] < m[2] || m[0] < m[1] || p.Min+m[0] > 100 {
			return p, invalid("Biên các mức cần 3 số giảm dần, không âm, cộng với ngưỡng không quá 100.")
		}
		p.LevelMargins = m
	}
	if rounded {
		p.Round = *v.Round
	}
	if cumulative {
		if *v.AverageOf != AverageOfTerms && *v.AverageOf != AverageOfYears {
			return p, invalid("Cách tính toàn khóa phải theo học kỳ hoặc theo năm học.")
		}
		p.AverageOf = *v.AverageOf
	}
	return p, nil
}

// normalizeConductCriteria is normalizeCriteria for the conduct catalog.
func normalizeConductCriteria(criteria []Criterion) ([]Criterion, error) {
	known := map[string]bool{}
	for _, c := range ConductCriterionTypes {
		known[c.Type] = true
	}
	seen := map[string]bool{}
	enabled := false
	result := make([]Criterion, 0, len(criteria))
	for i, c := range criteria {
		if !known[c.Type] {
			return nil, invalid("Loại tiêu chí không hợp lệ: " + c.Type + ".")
		}
		if seen[c.Type] {
			return nil, invalid("Mỗi loại tiêu chí chỉ xuất hiện một lần trong bộ.")
		}
		seen[c.Type] = true
		if _, err := parseConductParams(c.Type, c.Params); err != nil {
			return nil, err
		}
		params, err := compactJSON(c.Params)
		if err != nil {
			return nil, err
		}
		enabled = enabled || c.IsEnabled
		result = append(result, Criterion{Type: c.Type, Params: params, IsEnabled: c.IsEnabled, SortOrder: int32(i + 1)})
	}
	if !enabled {
		return nil, invalid("Bộ tiêu chí cần ít nhất một tiêu chí được bật.")
	}
	return result, nil
}
