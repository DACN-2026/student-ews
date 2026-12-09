package students

import (
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
)

// recognitionRowJSON is a source R row: no year, term or study unit, inside the empty wrapper.
func recognitionRowJSON(overrides string) string {
	row := registrationRowJSON(`"YearStudy":"","TermID":"","StudyUnitID":"","ScheduleStudyUnitID":null,"DiemChuyenMien":"R","DiemTK_10":"7.70","DiemTK_4":"3.00","DiemTK_Chu":"B","IsPass":"x"`)
	if overrides != "" {
		row = strings.TrimSuffix(row, "}") + "," + overrides + "}"
	}
	return row
}

func recognitionFileJSON(rows ...string) string {
	return `[{"NamHoc":"","DanhSachDiem":[{"HocKy":"","DanhSachDiemHK":[` + strings.Join(rows, ",") + `]}]}]`
}

func TestReadCourseRegistrationFileReadsRecognitions(t *testing.T) {
	exempt := recognitionRowJSON(`"CurriculumID":"QP2103D","DiemChuyenMien":"M","DiemTK_10":null,"DiemTK_4":null,"DiemTK_Chu":"M","NotComputeAverageScore":true`)
	inTerm := registrationRowJSON(`"StudyUnitID":"","CurriculumID":"QP2101D","DiemChuyenMien":null,"DiemTK_10":"8.2","DiemTK_4":"3.0","DiemTK_Chu":"B","IsPass":"x"`)
	contents := `[{"NamHoc":"","DanhSachDiem":[{"HocKy":"","DanhSachDiemHK":[` + recognitionRowJSON("") + "," + exempt + `]}]},` +
		`{"NamHoc":"2022-2023","DanhSachDiem":[{"HocKy":"HK01","DanhSachDiemHK":[` + inTerm + "," + registrationRowJSON("") + `]}]}]`
	sources, issues, err := readCourseRegistrationFile([]byte(contents))
	if err != nil || len(issues) != 0 || len(sources) != 4 {
		t.Fatal(sources, issues, err)
	}
	want := []struct {
		kind  string
		score courseScoreData
	}{
		{RecognitionTransfer, courseScoreData{"7.7", "3", "B"}},
		{RecognitionExempt, courseScoreData{LetterGrade: "M"}},
		{RecognitionRecognized, courseScoreData{"8.2", "3", "B"}},
		{"", courseScoreData{}},
	}
	for n, source := range sources {
		if source.recognition != want[n].kind || source.recognitionScore != want[n].score {
			t.Fatalf("row %d: %q %+v", n+1, source.recognition, source.recognitionScore)
		}
	}
	if _, _, _, found := checkSingleStudentFile(sources, nil); len(found) != 0 {
		t.Fatal(found)
	}
}

func TestReadCourseRegistrationFileRejectsBadRecognitions(t *testing.T) {
	for name, row := range map[string]string{
		"unknown flag":       recognitionRowJSON(`"DiemChuyenMien":"X"`),
		"no flag, no term":   recognitionRowJSON(`"DiemChuyenMien":""`),
		"transfer no score":  recognitionRowJSON(`"DiemTK_10":null`),
		"transfer absent":    recognitionRowJSON(`"DiemTK_Chu":"VT"`),
		"transfer not pass":  recognitionRowJSON(`"IsPass":""`),
		"transfer pending":   recognitionRowJSON(`"NotScore":"1"`),
		"exempt with score":  recognitionRowJSON(`"DiemChuyenMien":"M","DiemTK_Chu":"M"`),
		"exempt wrong grade": recognitionRowJSON(`"DiemChuyenMien":"M","DiemTK_10":null,"DiemTK_4":null`),
		"half a term":        recognitionRowJSON(`"YearStudy":"2022-2023"`),
	} {
		sources, issues, err := readCourseRegistrationFile([]byte(recognitionFileJSON(recognitionRowJSON(`"CurriculumID":"OK"`), row)))
		if err != nil || len(sources) != 1 || len(issues) != 1 || issues[0].Row != 2 {
			t.Fatalf("%s: %v %v %v", name, sources, issues, err)
		}
	}
	for name, row := range map[string]string{
		"flag on a study unit": registrationRowJSON(`"DiemChuyenMien":"R"`),
		"transfer in a term":   registrationRowJSON(`"StudyUnitID":"","DiemChuyenMien":"R","DiemTK_10":"7","DiemTK_4":"3","DiemTK_Chu":"B","IsPass":"x"`),
	} {
		sources, issues, err := readCourseRegistrationFile([]byte(registrationFileJSON(registrationRowJSON(`"StudyUnitID":"OK"`), row)))
		if err != nil || len(sources) != 1 || len(issues) != 1 || issues[0].Row != 2 {
			t.Fatalf("%s: %v %v %v", name, sources, issues, err)
		}
	}
}

func TestCheckSingleStudentFileRejectsRepeatedRecognitions(t *testing.T) {
	sources, issues, err := readCourseRegistrationFile([]byte(recognitionFileJSON(recognitionRowJSON(""), recognitionRowJSON(""))))
	if err != nil || len(issues) != 0 {
		t.Fatal(issues, err)
	}
	if _, _, _, found := checkSingleStudentFile(sources, nil); len(found) != 1 || found[0].Row != 2 {
		t.Fatal(found)
	}
}

func TestRecognitionAttemptsCountAsPassed(t *testing.T) {
	exempt := CourseRegistration{CourseCode: "QP2103D", CourseName: "GDQP", ResultStatus: ResultPassed, RecognitionKind: RecognitionExempt}
	absent := CourseRegistration{StudyUnitID: "261QP2103D", CourseCode: "QP2103D", YearStudy: "2026-2027", TermCode: "HK01", ResultStatus: ResultAbsent}
	if courses := NotPassedCourses([]CourseRegistration{exempt, absent}, nil); len(courses) != 0 {
		t.Fatal(courses)
	}
	if status := requirementStatus([]CourseRegistration{exempt, absent}); status != RequirementCompleted {
		t.Fatal(status)
	}
	comparison := CompareRegistrations(curriculum.Document{}, []CourseRegistration{absent}, []CourseRegistration{exempt})
	if item := comparison.Items[0]; item.Attempt != 2 || item.AttemptKind != AttemptImprovement {
		t.Fatalf("%+v", item)
	}
	for row, want := range map[*CourseRegistration]string{&exempt: "Miễn", &absent: "2026-2027/HK01"} {
		if label := attemptTermLabel(*row); label != want {
			t.Fatal(label)
		}
	}
}
