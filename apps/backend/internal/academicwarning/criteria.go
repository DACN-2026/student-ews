// Package academicwarning screens students against configurable academic warning criteria (SPEC 09).
package academicwarning

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
)

var (
	ErrInvalid  = errors.New("invalid academic warning data")
	ErrConflict = errors.New("academic warning conflict")
)

func invalid(message string) error  { return fmt.Errorf("%w: %s", ErrInvalid, message) }
func conflict(message string) error { return fmt.Errorf("%w: %s", ErrConflict, message) }

const (
	DefaultConductScoreThreshold int16 = 65
	TermFailedCreditRatio              = "TERM_FAILED_CREDIT_RATIO"
	OutstandingFailedCredits           = "OUTSTANDING_FAILED_CREDITS"
	TermGPA                            = "TERM_GPA"
	NoRegistration                     = "NO_REGISTRATION"
	CumulativeGPAByYear                = "CUMULATIVE_GPA_BY_YEAR"
)

type CriterionType struct {
	Type          string          `json:"criterion_type"`
	Name          string          `json:"name"`
	Description   string          `json:"description"`
	DefaultParams json.RawMessage `json:"default_params"`
}

// CriterionTypes is the fixed catalog of evaluable criteria, in display order. The regulation
// threshold gives level 4; level_cuts (above) or level_margins (below the threshold) give levels 1–3.
var CriterionTypes = []CriterionType{
	{TermFailedCreditRatio, "TC không đạt trong kỳ", "Tổng TC không đạt trong học kỳ vượt quá tỷ lệ khối lượng đã đăng ký.", json.RawMessage(`{"max_ratio":0.5,"level_cuts":[0,0.2,0.35]}`)},
	{OutstandingFailedCredits, "TC nợ đọng", "Tổng TC nợ đọng từ đầu khóa học vượt quá ngưỡng.", json.RawMessage(`{"max_credits":24,"level_cuts":[0,8,16]}`)},
	{TermGPA, "TB học kỳ", "Điểm trung bình học kỳ (hệ 4) dưới ngưỡng; học kỳ đầu của khóa có ngưỡng riêng.", json.RawMessage(`{"first_term_min":0.8,"min":1,"level_margins":[1,0.5,0.2]}`)},
	{NoRegistration, "Không đăng ký học phần", "Không đăng ký học phần trong học kỳ mà không có lý do chính đáng.", json.RawMessage(`{"skip_term_codes":["HK03"]}`)},
	{CumulativeGPAByYear, "TB tích lũy theo trình độ năm", "Điểm trung bình tích lũy (hệ 4) dưới ngưỡng của trình độ năm, xác định theo TC tích lũy.", json.RawMessage(`{"credit_milestones":[35,70,105],"min_by_year":[1.2,1.4,1.6,1.8],"level_margins":[1,0.5,0.2]}`)},
}

func criterionType(t string) (CriterionType, bool) {
	for _, c := range CriterionTypes {
		if c.Type == t {
			return c, true
		}
	}
	return CriterionType{}, false
}

type Criterion struct {
	Type      string          `json:"criterion_type"`
	Params    json.RawMessage `json:"params"`
	IsEnabled bool            `json:"is_enabled"`
	SortOrder int32           `json:"sort_order"`
}

// Config is what an evaluation needs from a criteria set; runs store it as their snapshot.
type Config struct {
	Criteria              []Criterion `json:"criteria"`
	ConductScoreThreshold *int16      `json:"conduct_score_threshold"`
}

type params struct {
	MaxRatio         float64
	MaxCredits       float64
	FirstTermMin     float64
	Min              float64
	SkipTermCodes    []string
	CreditMilestones []float64
	MinByYear        []float64
	LevelCuts        []float64
	LevelMargins     []float64
}

// parseParams decodes and validates the params of one criterion type. Every field of the
// type is required and unknown fields are rejected.
func parseParams(t string, raw json.RawMessage) (params, error) {
	var p params
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	gpa := func(v *float64, label string) error {
		if v == nil || *v < 0 || *v > 4 {
			return invalid(label + " phải là số từ 0 đến 4.")
		}
		return nil
	}
	// Cuts rise from 0 up to the regulation threshold; margins above a GPA threshold fall towards 0.
	cuts := func(v []float64, max float64, label string) error {
		if len(v) != 3 || v[0] < 0 || v[2] > max || v[1] < v[0] || v[2] < v[1] {
			return invalid(label + " cần 3 số tăng dần, từ 0 đến ngưỡng quy chế.")
		}
		return nil
	}
	margins := func(v []float64) error {
		if len(v) != 3 || v[0] > 4 || v[2] < 0 || v[1] > v[0] || v[2] > v[1] {
			return invalid("Biên các mức TB cần 3 số giảm dần, từ 4 đến 0.")
		}
		return nil
	}
	var err error
	switch t {
	case TermFailedCreditRatio:
		var v struct {
			MaxRatio  *float64  `json:"max_ratio"`
			LevelCuts []float64 `json:"level_cuts"`
		}
		if err = decoder.Decode(&v); err == nil && (v.MaxRatio == nil || *v.MaxRatio <= 0 || *v.MaxRatio > 1) {
			return p, invalid("Tỷ lệ TC không đạt tối đa phải lớn hơn 0 và không quá 1.")
		}
		if err == nil {
			if e := cuts(v.LevelCuts, *v.MaxRatio, "Mốc tỷ lệ TC không đạt của các mức"); e != nil {
				return p, e
			}
			p.MaxRatio, p.LevelCuts = *v.MaxRatio, v.LevelCuts
		}
	case OutstandingFailedCredits:
		var v struct {
			MaxCredits *float64  `json:"max_credits"`
			LevelCuts  []float64 `json:"level_cuts"`
		}
		if err = decoder.Decode(&v); err == nil && (v.MaxCredits == nil || *v.MaxCredits < 0) {
			return p, invalid("Số TC nợ đọng tối đa phải là số không âm.")
		}
		if err == nil {
			if e := cuts(v.LevelCuts, *v.MaxCredits, "Mốc TC nợ đọng của các mức"); e != nil {
				return p, e
			}
			p.MaxCredits, p.LevelCuts = *v.MaxCredits, v.LevelCuts
		}
	case TermGPA:
		var v struct {
			FirstTermMin *float64  `json:"first_term_min"`
			Min          *float64  `json:"min"`
			LevelMargins []float64 `json:"level_margins"`
		}
		if err = decoder.Decode(&v); err == nil {
			if e := gpa(v.FirstTermMin, "Ngưỡng TB học kỳ đầu"); e != nil {
				return p, e
			}
			if e := gpa(v.Min, "Ngưỡng TB học kỳ"); e != nil {
				return p, e
			}
			if e := margins(v.LevelMargins); e != nil {
				return p, e
			}
			p.FirstTermMin, p.Min, p.LevelMargins = *v.FirstTermMin, *v.Min, v.LevelMargins
		}
	case NoRegistration:
		var v struct {
			SkipTermCodes *[]string `json:"skip_term_codes"`
		}
		if err = decoder.Decode(&v); err == nil {
			if v.SkipTermCodes == nil {
				return p, invalid("Cần khai báo danh sách học kỳ không xét (có thể rỗng).")
			}
			for _, code := range *v.SkipTermCodes {
				if strings.TrimSpace(code) == "" {
					return p, invalid("Mã học kỳ không xét không được để trống.")
				}
				p.SkipTermCodes = append(p.SkipTermCodes, strings.TrimSpace(code))
			}
		}
	case CumulativeGPAByYear:
		var v struct {
			CreditMilestones []float64 `json:"credit_milestones"`
			MinByYear        []float64 `json:"min_by_year"`
			LevelMargins     []float64 `json:"level_margins"`
		}
		if err = decoder.Decode(&v); err == nil {
			for i, m := range v.CreditMilestones {
				if m <= 0 || (i > 0 && m <= v.CreditMilestones[i-1]) {
					return p, invalid("Các mốc TC tích lũy phải là số dương, tăng dần.")
				}
			}
			if len(v.MinByYear) != len(v.CreditMilestones)+1 {
				return p, invalid("Số ngưỡng TB tích lũy phải bằng số mốc TC cộng 1.")
			}
			for _, m := range v.MinByYear {
				if e := gpa(&m, "Ngưỡng TB tích lũy"); e != nil {
					return p, e
				}
			}
			if e := margins(v.LevelMargins); e != nil {
				return p, e
			}
			p.CreditMilestones, p.MinByYear, p.LevelMargins = v.CreditMilestones, v.MinByYear, v.LevelMargins
		}
	default:
		return p, invalid("Loại tiêu chí không hợp lệ: " + t + ".")
	}
	if err != nil {
		return p, invalid("Tham số tiêu chí không hợp lệ.")
	}
	if err = decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
		return p, invalid("Tham số tiêu chí không hợp lệ.")
	}
	return p, nil
}

// normalizeCriteria validates a full criteria list and assigns sort order by position.
func normalizeCriteria(criteria []Criterion) ([]Criterion, error) {
	seen := map[string]bool{}
	enabled := false
	result := make([]Criterion, 0, len(criteria))
	for i, c := range criteria {
		if _, ok := criterionType(c.Type); !ok {
			return nil, invalid("Loại tiêu chí không hợp lệ: " + c.Type + ".")
		}
		if seen[c.Type] {
			return nil, invalid("Mỗi loại tiêu chí chỉ xuất hiện một lần trong bộ.")
		}
		seen[c.Type] = true
		if _, err := parseParams(c.Type, c.Params); err != nil {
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

func compactJSON(raw json.RawMessage) (json.RawMessage, error) {
	var b bytes.Buffer
	if err := json.Compact(&b, raw); err != nil {
		return nil, invalid("Tham số tiêu chí không hợp lệ.")
	}
	return b.Bytes(), nil
}
