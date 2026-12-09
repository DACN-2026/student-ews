package students

import (
	"encoding/json"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"os"
	"regexp"
	"strings"
	"testing"
)

func TestParseSource(t *testing.T) {
	for _, test := range []struct {
		name, body    string
		detail, valid bool
	}{
		{"overview mononym", `{"StudentID":"001","LastName":"  ","FirstName":"Y-ba","StudentNameWithoutID":"  Y-ba","BirthDay":"16/02/2005","Gender":"Nam"}`, false, true},
		{"detail", `{"StudentID":"001","PW":"secret","Gender":true,"Birthday":"16/02/2005","PriorityID":null}`, true, true},
		{"invalid date", `{"StudentID":"001","Birthday":"31/02/2005"}`, true, false},
		{"numeric ID", `{"StudentID":1}`, false, false},
		{"wrong gender", `{"StudentID":"001","Gender":"Nam"}`, true, false},
		{"custom injection", `{"StudentID":"001","custom_student_phone":"123456789"}`, false, false},
		{"nested payload", `{"StudentID":"001","Note":{"PW":"secret"}}`, true, false},
		{"null", `null`, false, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			r, e := parseRow(json.RawMessage(test.body), test.detail)
			if (e == nil) != test.valid {
				t.Fatalf("valid=%v err=%v", test.valid, e)
			}
			if e == nil {
				if _, ok := r.data["PW"]; ok {
					t.Fatal("retained password")
				}
			}
		})
	}
}
func TestProfilePrecedence(t *testing.T) {
	p := profile(db.Student{StudentID: "001", OverviewData: []byte(`{"StudentNameWithoutID":" Old ","StudyProgramID":"CQ23CT-PM","BirthDay":"16/02/2005","Gender":"Nam"}`), DetailData: []byte(`{"StudentName":"  Y-ba","LastName":" ","StudyProgramID":"CQ23CT-MMT","Genders":"Nam"}`)}, true)
	if p.Name != "Y-ba" || p.ProgramCode != "CQ23CT-MMT" || p.Birthday != "16/02/2005" || p.Gender != "Nam" {
		t.Fatalf("profile=%+v", p)
	}
}
func TestValidateContacts(t *testing.T) {
	for _, test := range []struct {
		body  string
		valid bool
	}{
		{`{"custom_student_phone":" +84 901 234 567 ","custom_parent_phone":"","custom_temporary_address":" Nhà trọ "}`, true},
		{`{"custom_student_phone":"abc"}`, false}, {`{"custom_student_phone":123456789}`, false},
		{`{"custom_parent_phone":null}`, false}, {`{"MobilePhone":"0901234567"}`, false}, {`{}`, false},
		{`{"custom_temporary_address":"` + strings.Repeat("a", 1001) + `"}`, false},
	} {
		var f map[string]json.RawMessage
		_ = json.Unmarshal([]byte(test.body), &f)
		_, err := ValidateContacts(f)
		if (err == nil) != test.valid {
			t.Fatalf("%s: %v", test.body, err)
		}
	}
}

func TestDocumentedSourceExamples(t *testing.T) {
	for _, source := range []struct {
		file   string
		detail bool
	}{
		{"01-thong-tin-tong-quan-sinh-vien.md", false},
		{"02-thong-tin-chi-tiet-cua-sinh-vien.md", true},
	} {
		contents, err := os.ReadFile("../../../../docs/import-json-structures/" + source.file)
		if err != nil {
			t.Fatal(err)
		}
		blocks := regexp.MustCompile("(?s)```json\\s*(.*?)```").FindAllSubmatch(contents, -1)
		if len(blocks) != 3 {
			t.Fatalf("expected three examples: %s", source.file)
		}
		for i, block := range blocks {
			if _, err := parseRow(json.RawMessage(block[1]), source.detail); err != nil {
				t.Fatalf("%s example %d: %v", source.file, i+1, err)
			}
		}
	}
}

func TestDefaultAndRosterStatus(t *testing.T) {
	for _, test := range []struct {
		name         string
		active       bool
		source       string
		status, code string
	}{
		{"default", true, `{}`, "Còn học", "1"},
		{"official source", true, `{"StudyStatusID":"X","StudyStatusName":"Tạm dừng học"}`, "Tạm dừng học", "X"},
		{"missing from class", false, `{"StudyStatusID":"1","StudyStatusName":"Còn học"}`, "Không còn trong lớp", "not_in_class"},
	} {
		t.Run(test.name, func(t *testing.T) {
			p := profile(db.Student{StudentID: "001", IsInClass: test.active, DetailData: []byte(test.source)}, false)
			if p.Status != test.status || p.StatusCode != test.code || p.IsInClass != test.active {
				t.Fatalf("status=%+v", p)
			}
		})
	}
}
