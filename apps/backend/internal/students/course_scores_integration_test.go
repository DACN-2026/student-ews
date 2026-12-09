package students

import (
	"context"
	"strings"
	"testing"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
)

const termSummaryJSON = `"TB_HK":"3.00","TB_HK_4":"3.00","TB_HK_10":"7.50","Dat_HK":"3","TB_TL_HK":"3.00","TB_TL_HK_4":"3.00","TB_TL_HK_10":"7.50","Dat_TL_HK":"3","TongTC_DK_HK":"3","TenXepLoai":"Khá"`

func TestCourseScoreImportLifecycle(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedRegistrationCatalog(t, pool)
	s := NewService(pool)
	passed := registrationRowJSON(`"IsPass":"x","DiemTK_Chu":"B","DiemTK_10":"7.5","DiemTK_4":"3.0",` + termSummaryJSON)
	civic := registrationRowJSON(`"StudyUnitID":"221SHCD-CK1","CurriculumID":"SHCD-CK1","CurriculumName":"Sinh hoạt công dân 1","Credits":"0","NotScore":"1","NotComputeAverageScore":true,` + termSummaryJSON)
	file := registrationFileJSON(passed, civic)
	importRegistrations := func(contents string) {
		t.Helper()
		preview, err := s.ImportCourseRegistrations(ctx, []byte(contents), false, "", "", 1)
		if err != nil || len(preview.Errors) > 0 {
			t.Fatalf("%+v %v", preview, err)
		}
		if result, err := s.ImportCourseRegistrations(ctx, []byte(contents), true, preview.PreviewToken, "", 1); err != nil || !result.Confirmed {
			t.Fatalf("%+v %v", result, err)
		}
	}
	run := func(contents string, confirm bool, token string) CourseScoreImportResult {
		t.Helper()
		result, err := s.ImportCourseScores(ctx, []byte(contents), confirm, token, "score-test", 1)
		if err != nil {
			t.Fatal(err)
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
	const auditQuery = "SELECT count(*) FROM audit_events WHERE entity_type IN ('student_course_score','student_term_result')"

	// Scores need the registrations of the same file first.
	if result := run(file, false, ""); len(result.Errors) != 2 || !strings.Contains(result.Errors[0].Message, "chưa có đăng ký") {
		t.Fatalf("%+v", result)
	}
	importRegistrations(file)
	preview := run(file, false, "")
	if len(preview.Errors) > 0 || preview.Create != 2 || preview.TermsCreate != 1 || len(preview.Terms) != 1 || preview.Terms[0].Scored != 1 || *preview.Terms[0].TermGPA4 != 3 || preview.Terms[0].Classification != "Khá" {
		t.Fatalf("%+v", preview)
	}
	count("SELECT count(*) FROM student_course_scores", 0)
	if result := run(file, true, "stale"); !result.NeedsConfirmation {
		t.Fatalf("%+v", result)
	}
	if result := run(file, true, preview.PreviewToken); !result.Confirmed {
		t.Fatalf("%+v", result)
	}
	count("SELECT count(*) FROM student_course_scores", 2)
	count("SELECT count(*) FROM student_term_results", 1)
	count(auditQuery, 3)
	again := run(file, false, "")
	if again.Unchanged != 2 || again.TermsUnchanged != 1 || again.Create+again.Update+again.TermsCreate+again.TermsUpdate != 0 {
		t.Fatalf("%+v", again)
	}
	if result := run(file, true, again.PreviewToken); !result.Confirmed {
		t.Fatalf("%+v", result)
	}
	count(auditQuery, 3)

	// A changed outcome must reach the registration before its score.
	failed := registrationFileJSON(registrationRowJSON(`"IsPass":"","DiemTK_Chu":"F","DiemTK_10":"3.5","DiemTK_4":"0.0",`+strings.Replace(termSummaryJSON, `"TB_HK":"3.00","TB_HK_4":"3.00"`, `"TB_HK":"0.00","TB_HK_4":"0.00"`, 1)), civic)
	if result := run(failed, false, ""); len(result.Errors) != 1 || !strings.Contains(result.Errors[0].Message, "khác đăng ký đã lưu") {
		t.Fatalf("%+v", result)
	}
	importRegistrations(failed)
	// The civic row still carries the old summary, so the term disagrees with itself.
	if result := run(failed, false, ""); len(result.Errors) != 1 || !strings.Contains(result.Errors[0].Message, "cùng kỳ") {
		t.Fatalf("%+v", result)
	}
	failed = strings.Replace(failed, termSummaryJSON, strings.Replace(termSummaryJSON, `"TB_HK":"3.00","TB_HK_4":"3.00"`, `"TB_HK":"0.00","TB_HK_4":"0.00"`, 1), 1)
	update := run(failed, false, "")
	if len(update.Errors) > 0 || update.Update != 1 || update.Unchanged != 1 || update.TermsUpdate != 1 {
		t.Fatalf("%+v", update)
	}
	if result := run(failed, true, update.PreviewToken); !result.Confirmed {
		t.Fatalf("%+v", result)
	}
	count(auditQuery, 5)

	scores, err := s.StudentCourseScores(ctx, "900001")
	if err != nil || len(scores.Terms) != 1 || scores.Terms[0].Result == nil || *scores.Terms[0].Result.TermGPA4 != 0 || len(scores.Terms[0].Courses) != 2 {
		t.Fatalf("%+v %v", scores, err)
	}
	for _, course := range scores.Terms[0].Courses {
		switch {
		case !course.ScoreImported:
			t.Fatalf("%+v", course)
		case course.IsCivicActivity && (course.Score10 != nil || course.LetterGrade != "" || course.Attempt != 0):
			t.Fatalf("%+v", course)
		case !course.IsCivicActivity && (*course.Score10 != 3.5 || course.LetterGrade != "F" || course.ResultStatus != ResultFailed || course.Attempt != 1):
			t.Fatalf("%+v", course)
		}
	}
	page, err := s.ListTermResults(ctx, db.ListTermResultsParams{ClassCode: "CTK46A", PageLimit: 20}, 1)
	if err != nil || len(page.Items) != 1 || page.Items[0].Name != "Sinh Viên Mẫu" || *page.Items[0].CumulativeGPA4 != 3 || page.Items[0].YearStudy != "2022-2023" {
		t.Fatalf("%+v %v", page, err)
	}
	if page, err = s.ListTermResults(ctx, db.ListTermResultsParams{Search: "khác", PageLimit: 20}, 1); err != nil || len(page.Items) != 0 {
		t.Fatalf("%+v %v", page, err)
	}

	// Finalizing the term's scores (SPEC 08 §6): the same file still imports, a change needs a reopen.
	term := scores.Terms[0].AcademicTermID
	status, err := s.TermScoreStatus(ctx, term)
	if err != nil || status.Finalized || status.Check.RegisteredStudents != 1 || status.Check.PendingStudents != 0 || status.Check.ZeroGPAStudents != 1 || status.Check.WithoutTermResult != 0 {
		t.Fatalf("status: %+v %v", status, err)
	}
	if status, err = s.SetTermScoresFinalized(ctx, term, true, "finalize-test", 1); err != nil || !status.Finalized || !status.FinalizedAt.Valid || status.LatestFinalized == nil {
		t.Fatalf("finalize: %+v %v", status, err)
	}
	if _, err = s.SetTermScoresFinalized(ctx, term, true, "", 1); err == nil || !strings.Contains(err.Error(), "đã chốt") {
		t.Fatalf("finalize twice: %v", err)
	}
	if result := run(failed, false, ""); len(result.Errors) > 0 || result.Unchanged != 2 {
		t.Fatalf("unchanged file: %+v", result)
	}
	if result := run(strings.Replace(failed, `"DiemTK_10":"3.5"`, `"DiemTK_10":"3.0"`, 1), false, ""); len(result.Errors) != 1 || !strings.Contains(result.Errors[0].Message, "2022-2023/HK01 đã chốt điểm") {
		t.Fatalf("changed scores: %+v", result)
	}
	if result, err := s.ImportCourseRegistrations(ctx, []byte(file), false, "", "", 1); err != nil || len(result.Errors) != 1 || !strings.Contains(result.Errors[0].Message, "đã chốt điểm") {
		t.Fatalf("changed registrations: %+v %v", result, err)
	}
	if status, err = s.SetTermScoresFinalized(ctx, term, false, "reopen-test", 1); err != nil || status.Finalized {
		t.Fatalf("reopen: %+v %v", status, err)
	}
	importRegistrations(file)
	count("SELECT count(*) FROM audit_events WHERE entity_type = 'academic_term_scores'", 2)
}
