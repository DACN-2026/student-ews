// curriculum-data converts the reviewed K44 YAML corpus to the application's
// import format. It never writes to the source corpus or the database.
package main

import (
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
	"gopkg.in/yaml.v3"
)

func main() {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, "usage: curriculum-data <docs/curriculum/k44>")
		os.Exit(1)
	}
	if err := run(os.Args[1], os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
func run(root string, output io.Writer) error {
	read := func(name string, v any) error {
		b, err := os.ReadFile(filepath.Join(root, "data", name+".yaml"))
		if err != nil {
			return err
		}
		return yaml.Unmarshal(b, v)
	}
	var courses []struct {
		Code    string   `yaml:"code"`
		Name    string   `yaml:"name_vi"`
		Credits float64  `yaml:"credits"`
		LT      *float64 `yaml:"lt"`
		BT      *float64 `yaml:"bt"`
		TH      *float64 `yaml:"th"`
	}
	if err := read("courses", &courses); err != nil {
		return err
	}
	var relations []struct {
		Code        string    `yaml:"code"`
		Block       string    `yaml:"block"`
		Track       string    `yaml:"track"`
		Requirement string    `yaml:"requirement_type"`
		CreditMode  string    `yaml:"credit_count_mode"`
		Components  []float64 `yaml:"lt_bt_th"`
	}
	if err := read("curriculum-courses", &relations); err != nil {
		return err
	}
	var groups []struct {
		ID       string   `yaml:"id"`
		Block    string   `yaml:"block"`
		Track    string   `yaml:"track"`
		Minimum  *float64 `yaml:"minimum_credits"`
		Eligible []string `yaml:"eligible_course_codes"`
	}
	if err := read("elective-groups", &groups); err != nil {
		return err
	}
	graduation := 150.0
	d := curriculum.Document{Schema: "curriculum.v1", Kind: "FRAMEWORK", Code: "CDIO-CNTT-2020", Name: "Khung chương trình đào tạo ngành CNTT theo chuẩn CDIO (áp dụng từ Khóa K44 trở đi)", SemesterCount: 8, DurationYears: 4, GraduationCredits: &graduation, Strategy: "SINGLE_SOURCE", Items: []curriculum.Item{}, Blocks: []curriculum.Block{}, Selections: []curriculum.Selection{}}
	for n, r := range relations {
		found := false
		for _, c := range courses {
			if c.Code != r.Code {
				continue
			}
			found = true
			requirement := "ELECTIVE"
			if r.Requirement == "MANDATORY" {
				requirement = "REQUIRED"
			}
			details := curriculum.TeachingDetails{TheoryCredits: c.LT, ExerciseCredits: c.BT, PracticeCredits: c.TH}
			if len(r.Components) == 3 {
				details.TheoryCredits = &r.Components[0]
				details.ExerciseCredits = &r.Components[1]
				details.PracticeCredits = &r.Components[2]
			}
			d.Items = append(d.Items, curriculum.Item{Index: n, Code: c.Code, Name: c.Name, Credits: c.Credits, Requirement: requirement, Block: r.Block, Track: r.Track, Origin: "DIRECT", NonAccumulating: r.CreditMode == "EXCLUDED_FROM_PROGRAM_TOTAL", TeachingDetails: details})
			break
		}
		if !found {
			return fmt.Errorf("missing course %s", r.Code)
		}
	}
	// Credit requirements are transcribed from PDF page 23; excluded blocks are completion conditions.
	for _, b := range []struct {
		Code, Parent, Name string
		Credits            float64
		Excluded           bool
	}{{"A", "", "Kiến thức giáo dục đại cương", 46, false}, {"A1", "A", "Lý luận chính trị", 11, false}, {"A2", "A", "Giáo dục thể chất", 3, true}, {"A3", "A", "Giáo dục quốc phòng và an ninh", 8.5, true}, {"A4", "A", "Nhập môn ngành", 3, false}, {"A5", "A", "Ngoại ngữ chuyên ngành", 3, false}, {"A6", "A", "Toán học, Tin học, KH Tự nhiên", 20, false}, {"A7", "A", "KH Xã hội và Nhân văn", 9, false}, {"B", "", "Kiến thức giáo dục chuyên nghiệp", 104, false}, {"B1", "B", "Kiến thức cơ sở", 25, false}, {"B2", "B", "Kiến thức chuyên ngành", 69, false}, {"B3", "B", "Kiến thức bổ trợ", 10, false}} {
		v := b.Credits
		d.Blocks = append(d.Blocks, curriculum.Block{Code: b.Code, Parent: b.Parent, Name: b.Name, Credits: &v, NonAccumulating: b.Excluded})
	}
	for _, g := range groups {
		d.Selections = append(d.Selections, curriculum.Selection{Code: g.ID, Block: g.Block, Track: g.Track, Minimum: g.Minimum, Eligible: g.Eligible})
	}
	if err := applyStudyPlan(root, &d); err != nil {
		return err
	}
	enc := json.NewEncoder(output)
	enc.SetIndent("", "  ")
	return enc.Encode(d)
}
