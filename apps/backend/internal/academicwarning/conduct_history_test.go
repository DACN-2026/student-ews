package academicwarning

import (
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
)

func TestConductStudentHistory(t *testing.T) {
	r := gradedRun(t)
	// A second term: B passes again.
	r.score("B", "HK02", `{"LastScore": 90}`)
	r.run("HK02", "QD-99-2016")
	first := r.id("SELECT a.id FROM conduct_warning_assessments a JOIN students s ON s.id = a.student_id WHERE s.student_id = 'B' AND a.academic_term_id = $1", r.term("HK01"))
	if _, err := r.service.ReviewResult(r.ctx, first, "CONFIRMED", "Đã nhắc", "req", 1); err != nil {
		t.Fatal(err)
	}

	history, err := r.service.StudentHistory(r.ctx, "B")
	if err != nil || len(history.Terms) != 2 || history.Observations == nil || len(history.Observations) != 0 {
		t.Fatalf("history: %+v %v", history, err)
	}
	before, after := history.Terms[0], history.Terms[1]
	if before.ID != first || before.TermCode != "HK01" || before.YearStudy != "2024-2025" || before.ClassCode != "CTK48A" || before.CriteriaSetCode != "TT-40-2026" ||
		before.Level == nil || *before.Level != 4 || before.Score == nil || before.AtRiskCount != 3 || before.ReviewStatus != "CONFIRMED" || before.ReviewNote != "Đã nhắc" || !before.ReviewedAt.Valid ||
		!before.ScoresFinalized || before.HasOfficialWarning || before.TermGPA4 != nil || before.CumulativeGPA4 != nil || before.CumulativeCredits != nil || before.YearLevel != nil ||
		before.RunID == 0 || !before.RunCreatedAt.Valid || len(before.Evidence) != 3 || !strings.HasPrefix(before.Evidence[0].Detail, "Điểm rèn luyện học kỳ 45") {
		t.Fatalf("first term: %+v", before)
	}
	if after.TermCode != "HK02" || after.CriteriaSetCode != "QD-99-2016" || len(after.Evidence) != 4 || after.ReviewStatus != "PENDING" {
		t.Fatalf("second term: %+v", after)
	}

	// An advisor reads the terms of the assigned class only.
	r.exec("INSERT INTO admin_accounts(id, username, password_hash) VALUES (2, 'advisor', 'x')")
	advisor := auth.WithActor(r.ctx, auth.Actor{AdminID: 2, Roles: []auth.Role{auth.RoleAdvisor}})
	if hidden, err := r.service.StudentHistory(advisor, "B"); err != nil || len(hidden.Terms) != 0 {
		t.Fatalf("another class: %+v %v", hidden.Terms, err)
	}
	r.exec(`INSERT INTO advisor_assignments (account_id, student_class_id, academic_year_id, created_by)
 SELECT 2, c.id, y.id, 1 FROM student_classes c, academic_years y WHERE c.code = 'CTK48A'`)
	if visible, err := r.service.StudentHistory(advisor, "B"); err != nil || len(visible.Terms) != 2 {
		t.Fatalf("own class: %+v %v", visible.Terms, err)
	}
	if unknown, err := r.service.StudentHistory(r.ctx, "Z"); err != nil || unknown.Terms == nil || len(unknown.Terms) != 0 {
		t.Fatalf("unknown student: %+v %v", unknown, err)
	}
}
