package curriculum

import (
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
)

func Parse(raw []byte, kind, track string) (Document, error) {
	var head struct {
		Schema string `json:"schema_version"`
	}
	if json.Unmarshal(raw, &head) != nil {
		return Document{}, fmt.Errorf("JSON không hợp lệ.")
	}
	if head.Schema == "curriculum.v1" {
		var d Document
		if err := json.Unmarshal(raw, &d); err != nil {
			return d, fmt.Errorf("Dữ liệu chuẩn hóa không hợp lệ: %w", err)
		}
		if d.Kind != kind {
			return d, fmt.Errorf("Loại dữ liệu không khớp.")
		}
		for n := range d.Items {
			d.Items[n].Index = n
			if d.Strategy == "SINGLE_SOURCE" {
				d.Items[n].Origin = "DIRECT"
			}
		}
		var legacy struct {
			Items []struct {
				Raw json.RawMessage `json:"raw"`
			} `json:"items"`
			Cohort string `json:"source_cohort"`
			Base   string `json:"base_source_code"`
		}
		_ = json.Unmarshal(raw, &legacy)
		if d.CohortCode == "" {
			d.CohortCode = legacy.Cohort
		}
		if d.BaseCode == "" {
			d.BaseCode = legacy.Base
		}
		for n, item := range legacy.Items {
			if n < len(d.Items) && len(item.Raw) > 0 {
				d.Items[n].TeachingDetails = readDetails(item.Raw)
			}
		}
		normalizeItems(&d)
		if d.Kind == "PLAN" {
			normalizePlan(&d)
		}
		return d, nil
	}
	d := Document{Schema: "curriculum.v1", Kind: kind, SemesterCount: 9, DurationYears: 4.5, Strategy: "SINGLE_SOURCE", Items: []Item{}, Selections: []Selection{}, Blocks: []Block{}, Summaries: []SemesterSummary{}}
	if kind == "APPLIED" && head.Schema == "applied-curriculum-import.v1" {
		var src struct {
			Source struct {
				Code string `json:"source_code"`
			} `json:"source"`
			Target struct {
				Code string `json:"code"`
				Name string `json:"name"`
			} `json:"target"`
			Composition struct {
				Strategy    string `json:"strategy"`
				Base        string `json:"base_source_code"`
				Replacement []int  `json:"replacement_semesters"`
			} `json:"composition"`
			Rows           []json.RawMessage `json:"rows"`
			GroupOverrides []json.RawMessage `json:"group_overrides"`
			Decisions      []json.RawMessage `json:"decisions"`
		}
		if err := json.Unmarshal(raw, &src); err != nil {
			return d, err
		}
		if len(src.GroupOverrides) > 0 || len(src.Decisions) > 0 {
			return d, fmt.Errorf("Các ghi đè và quyết định trong file cần được nhập qua nhóm tự chọn và quy trình duyệt.")
		}
		d.Code = src.Target.Code
		d.Name = src.Target.Name
		d.Strategy = src.Composition.Strategy
		d.Replacement = src.Composition.Replacement
		d.BaseCode = src.Composition.Base
		if src.Source.Code == "" || src.Source.Code != d.Code || len(src.Rows) == 0 {
			return d, fmt.Errorf("Mã chương trình trong file thiếu hoặc sai, hoặc file không có học phần.")
		}
		for n, r := range src.Rows {
			var row struct {
				Semester    string  `json:"HocKy"`
				Code        string  `json:"MaHP"`
				Name        string  `json:"TenHP"`
				Credits     float64 `json:"STC"`
				Requirement string  `json:"BatBuoc"`
			}
			if err := json.Unmarshal(r, &row); err != nil {
				return d, err
			}
			semester, err := strconv.Atoi(strings.TrimPrefix(row.Semester, "Học kỳ "))
			if err != nil {
				return d, fmt.Errorf("Dòng %d: học kỳ không hợp lệ.", n+1)
			}
			requirement := ""
			switch row.Requirement {
			case "Bắt Buộc":
				requirement = "REQUIRED"
			case "Tự Chọn":
				requirement = "ELECTIVE"
			}
			d.Items = append(d.Items, Item{Index: n, Semester: semester, Code: row.Code, Name: row.Name, Credits: row.Credits, Requirement: requirement, Origin: "DIRECT", TeachingDetails: readDetails(r)})
		}
		normalizeItems(&d)
		return d, nil
	}
	if kind == "PLAN" {
		return d, fmt.Errorf("Tệp kế hoạch được nhập theo lô tại Nhập kế hoạch; mỗi bảng tạo một kế hoạch học kỳ.")
	}
	return d, fmt.Errorf("Định dạng không được hỗ trợ; dùng applied-curriculum-import.v1 hoặc curriculum.v1.")
}
func normalizeItems(d *Document) {
	if d.Summaries == nil {
		d.Summaries = []SemesterSummary{}
	}
	for n := range d.Items {
		r := &d.Items[n]
		if strings.Contains(r.Code, "/") {
			r.RowType = "GROUP_PLACEHOLDER"
			r.Members = nil
			for _, code := range strings.Split(r.Code, "/") {
				if v := strings.TrimSpace(code); v != "" {
					r.Members = append(r.Members, v)
				}
			}
		} else {
			r.RowType = "COURSE"
			r.Members = nil
		}
	}
}

// Only academic attributes are retained; file fields and extraction metadata are discarded.
func readDetails(data []byte) TeachingDetails {
	var v struct {
		TeachingDetails
		LT         *float64 `json:"LT"`
		TH         *float64 `json:"TH"`
		Department string   `json:"BoMon"`
		Year       string   `json:"YearStudy"`
		Term       string   `json:"TermID"`
		Course     struct {
			LT *float64 `json:"lt"`
			BT *float64 `json:"bt"`
			TH *float64 `json:"th"`
		} `json:"course"`
		Relationship struct {
			Components []float64 `json:"lt_bt_th"`
		} `json:"relationship"`
	}
	_ = json.Unmarshal(data, &v)
	d := v.TeachingDetails
	if d.TheoryPeriods == nil {
		d.TheoryPeriods = v.LT
	}
	if d.PracticePeriods == nil {
		d.PracticePeriods = v.TH
	}
	if d.DepartmentCode == "" {
		d.DepartmentCode = v.Department
	}
	if d.AcademicYear == "" {
		d.AcademicYear = v.Year
	}
	if d.TermCode == "" {
		d.TermCode = v.Term
	}
	if v.Course.LT != nil {
		d.TheoryCredits = v.Course.LT
		d.ExerciseCredits = v.Course.BT
		d.PracticeCredits = v.Course.TH
	}
	if len(v.Relationship.Components) == 3 {
		d.TheoryCredits = &v.Relationship.Components[0]
		d.ExerciseCredits = &v.Relationship.Components[1]
		d.PracticeCredits = &v.Relationship.Components[2]
	}
	return d
}
