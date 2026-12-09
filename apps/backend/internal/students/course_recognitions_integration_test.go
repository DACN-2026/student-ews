package students

import (
	"context"
	"strings"
	"testing"
)

func TestCourseRecognitionImportLifecycle(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedRegistrationCatalog(t, pool)
	s := NewService(pool)
	transfer := recognitionRowJSON("")
	exempt := recognitionRowJSON(`"CurriculumID":"QP2103D","CurriculumName":"GDQP","Credits":"2","DiemChuyenMien":"M","DiemTK_10":null,"DiemTK_4":null,"DiemTK_Chu":"M","NotComputeAverageScore":true`)
	inTerm := registrationRowJSON(`"StudyUnitID":"","CurriculumID":"QP2101D","CurriculumName":"GDQP","DiemChuyenMien":null,"DiemTK_10":"8.2","DiemTK_4":"3.0","DiemTK_Chu":"B","IsPass":"x","NotComputeAverageScore":true,` + termSummaryJSON)
	retaken := registrationRowJSON(`"IsPass":"x","DiemTK_Chu":"B","DiemTK_10":"7.5","DiemTK_4":"3.0",` + termSummaryJSON)
	file := func(transfer string) string {
		return `[{"NamHoc":"","DanhSachDiem":[{"HocKy":"","DanhSachDiemHK":[` + transfer + "," + exempt + `]}]},` +
			`{"NamHoc":"2022-2023","DanhSachDiem":[{"HocKy":"HK01","DanhSachDiemHK":[` + inTerm + "," + retaken + `]}]}]`
	}
	run := func(contents string, confirm bool, token string) CourseRegistrationImportResult {
		t.Helper()
		result, err := s.ImportCourseRegistrations(ctx, []byte(contents), confirm, token, "recognition-test", 1)
		if err != nil || len(result.Errors) > 0 {
			t.Fatalf("%+v %v", result, err)
		}
		return result
	}
	count := func(query string, want int) {
		t.Helper()
		var n int
		if err := pool.QueryRow(ctx, query).Scan(&n); err != nil || n != want {
			t.Fatalf("%s: %d want %d err %v", query, n, want, err)
		}
	}
	const auditQuery = "SELECT count(*) FROM audit_events WHERE entity_type='student_course_recognition'"

	preview := run(file(transfer), false, "")
	if preview.Create != 1 || len(preview.Recognitions) != 3 || len(preview.Terms) != 1 || preview.Terms[0].Rows != 1 {
		t.Fatalf("%+v", preview)
	}
	for n, want := range []string{RecognitionTransfer, RecognitionExempt, RecognitionRecognized} {
		if item := preview.Recognitions[n]; item.Kind != want || item.Action != "create" {
			t.Fatalf("%+v", item)
		}
	}
	// The transferred 20CT1101 is still registered in 2022-2023/HK01: allowed, but flagged.
	if len(preview.Warnings) != 2 || preview.Warnings[0] != "Dòng 4: học phần 20CT1101 đã có chuyển điểm nhưng vẫn có lượt học 2022-2023/HK01." {
		t.Fatalf("%+v", preview.Warnings)
	}
	run(file(transfer), true, preview.PreviewToken)
	count("SELECT count(*) FROM student_course_recognitions", 3)
	count("SELECT count(*) FROM student_course_recognitions WHERE kind='RECOGNIZED' AND academic_term_id IS NOT NULL", 1)
	count("SELECT count(*) FROM student_course_recognitions WHERE kind='EXEMPT' AND score_10 IS NULL AND letter_grade='M'", 1)
	count(auditQuery, 3)

	// Scores skip recognitions: they were stored with the registrations.
	scorePreview, err := s.ImportCourseScores(ctx, []byte(file(transfer)), false, "", "", 1)
	if err != nil || len(scorePreview.Errors) > 0 || scorePreview.Create != 1 {
		t.Fatalf("%+v %v", scorePreview, err)
	}
	if result, err := s.ImportCourseScores(ctx, []byte(file(transfer)), true, scorePreview.PreviewToken, "", 1); err != nil || !result.Confirmed {
		t.Fatalf("%+v %v", result, err)
	}

	scores, err := s.StudentCourseScores(ctx, "900001")
	if err != nil || len(scores.Recognitions) != 3 || len(scores.Terms) != 1 || len(scores.Terms[0].Courses) != 1 {
		t.Fatalf("%+v %v", scores, err)
	}
	if first := scores.Recognitions[0]; first.Kind != RecognitionTransfer || first.YearStudy != "" || *first.Score10 != 7.7 || first.LetterGrade != "B" {
		t.Fatalf("%+v", first)
	}
	if course := scores.Terms[0].Courses[0]; course.Attempt != 2 || course.AttemptTotal != 2 {
		t.Fatalf("%+v", course)
	}
	terms, err := s.CourseRegistrationTerms(ctx, "900001")
	if err != nil || len(terms.NotPassed) != 0 {
		t.Fatalf("%+v %v", terms, err)
	}

	again := run(file(transfer), false, "")
	for _, item := range again.Recognitions {
		if item.Action != "unchanged" {
			t.Fatalf("%+v", item)
		}
	}
	run(file(transfer), true, again.PreviewToken)
	count(auditQuery, 3)

	changed := strings.Replace(transfer, `"DiemTK_10":"7.70"`, `"DiemTK_10":"7.90"`, 1)
	update := run(file(changed), false, "")
	if update.Recognitions[0].Action != "update" || update.Recognitions[1].Action != "unchanged" {
		t.Fatalf("%+v", update.Recognitions)
	}
	run(file(changed), true, update.PreviewToken)
	count("SELECT count(*) FROM student_course_recognitions WHERE score_10 = 7.9", 1)
	count(auditQuery, 4)

	// A recognition missing from a later file is kept and reported.
	withoutExempt := `[{"NamHoc":"","DanhSachDiem":[{"HocKy":"","DanhSachDiemHK":[` + changed + `]}]},` +
		`{"NamHoc":"2022-2023","DanhSachDiem":[{"HocKy":"HK01","DanhSachDiemHK":[` + inTerm + "," + retaken + `]}]}]`
	if result := run(withoutExempt, false, ""); result.MissingFromFile != 1 {
		t.Fatalf("%+v", result)
	}
}
