package students

import (
	"context"
	"errors"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
)

// SPEC 13 §4: an advisor sees the students of every class ever assigned, and term records only
// for the academic years the record's class is assigned.
func TestAdvisorScope(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	s := NewService(pool)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO academic_years (code) VALUES ('2031-2032'), ('2032-2033') ON CONFLICT (code) DO NOTHING`)
	exec(`INSERT INTO academic_terms (academic_year_id, code) SELECT id, 'HK01' FROM academic_years WHERE code IN ('2031-2032', '2032-2033') ON CONFLICT (academic_year_id, code) DO NOTHING`)
	var classA, classB, year1, year2, term1, term2 int64
	scan := func(sql string, dest ...any) {
		t.Helper()
		if err := pool.QueryRow(ctx, sql).Scan(dest...); err != nil {
			t.Fatal(err)
		}
	}
	scan(`SELECT id FROM student_classes WHERE code = 'CTK47C'`, &classA)
	scan(`SELECT id FROM student_classes WHERE code = 'CTK48C'`, &classB)
	scan(`SELECT y.id, t.id FROM academic_years y JOIN academic_terms t ON t.academic_year_id = y.id AND t.code = 'HK01' WHERE y.code = '2031-2032'`, &year1, &term1)
	scan(`SELECT y.id, t.id FROM academic_years y JOIN academic_terms t ON t.academic_year_id = y.id AND t.code = 'HK01' WHERE y.code = '2032-2033'`, &year2, &term2)

	exec(`INSERT INTO admin_accounts (id, username, password_hash) VALUES (2, 'gv', 'x'), (3, 'gv-cv', 'x'), (4, 'gv-new', 'x')`)
	exec(`INSERT INTO account_roles (account_id, role) VALUES (2, 'ADVISOR'), (3, 'ADVISOR'), (3, 'SPECIALIST'), (4, 'ADVISOR')`)
	exec(`INSERT INTO advisor_assignments (account_id, student_class_id, academic_year_id, created_by) VALUES (2, $1, $2, 1), (3, $1, $2, 1)`, classA, year1)
	exec(`INSERT INTO students (student_id, student_class_id, overview_data) VALUES ('9001', $1, '{"StudentNameWithoutID":"Trong phạm vi"}'), ('9002', $2, '{"StudentNameWithoutID":"Ngoài phạm vi"}')`, classA, classB)
	conduct := `INSERT INTO student_conduct_scores (student_id, academic_year_id, academic_term_id, student_class_id, year_study, term_id, class_code, source_data, imported_by)
		SELECT s.id, $2, $3, $4, '', '', '', '{}', 1 FROM students s WHERE s.student_id = $1`
	exec(conduct, "9001", year1, term1, classA)
	exec(conduct, "9001", year2, term2, classA)
	exec(conduct, "9002", year1, term1, classB)
	exec(`INSERT INTO student_decisions (student_id, decision_number, academic_year_id, academic_term_id, year_study, term_id, decision_type_id, sign_date, source_update_date, source_data, imported_by)
		SELECT id, 'QD-1', $1, $2, '2032-2033', 'HK01', 1, '2032-10-01', '2032-10-01', '{}', 1 FROM students WHERE student_id = '9001'`, year2, term2)

	actor := func(id int16, roles ...auth.Role) context.Context {
		return auth.WithActor(ctx, auth.Actor{AdminID: id, Roles: roles})
	}
	advisor := actor(2, auth.RoleAdvisor)
	studentTotal := func(c context.Context) any {
		t.Helper()
		page, err := s.List(c, db.ListStudentsParams{PageLimit: 50})
		if err != nil {
			t.Fatal(err)
		}
		return page.(map[string]any)["pagination"].(map[string]any)["total_count"]
	}
	if got := studentTotal(advisor); got != int64(1) {
		t.Fatalf("advisor students = %v, want 1", got)
	}
	if got := studentTotal(actor(4, auth.RoleAdvisor)); got != int64(0) {
		t.Fatalf("unassigned advisor students = %v, want 0", got)
	}
	if got := studentTotal(actor(3, auth.RoleAdvisor, auth.RoleSpecialist)); got != int64(2) {
		t.Fatalf("advisor and specialist students = %v, want 2", got)
	}
	if err := s.StudentVisible(advisor, "9001"); err != nil {
		t.Fatal(err)
	}
	if err := s.StudentVisible(advisor, "9002"); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("out-of-scope student: %v", err)
	}

	conductPage, err := s.ListConductScores(advisor, db.ListConductScoresParams{PageLimit: 50}, 1)
	if err != nil || conductPage.Pagination.TotalCount != 1 || conductPage.Items[0].AcademicYearID != year1 {
		t.Fatalf("advisor conduct scores = %+v %v", conductPage, err)
	}
	all, err := s.ListConductScores(ctx, db.ListConductScoresParams{PageLimit: 50}, 1)
	if err != nil || all.Pagination.TotalCount != 3 {
		t.Fatalf("unscoped conduct scores = %+v %v", all, err)
	}
	var otherYear int64
	if err := pool.QueryRow(ctx, `SELECT c.id FROM student_conduct_scores c JOIN students s ON s.id = c.student_id WHERE s.student_id = '9001' AND c.academic_year_id = $1`, year2).Scan(&otherYear); err != nil {
		t.Fatal(err)
	}
	if _, err := s.GetConductScore(advisor, otherYear); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("conduct score of an unassigned year: %v", err)
	}
	if _, err := s.ConductScoreHistory(advisor, otherYear, 1, 20); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("history of an unassigned year: %v", err)
	}
	decisions, err := s.ListDecisions(advisor, db.ListStudentDecisionsParams{PageLimit: 50}, 1)
	if err != nil || decisions.Pagination.TotalCount != 0 {
		t.Fatalf("advisor decisions = %+v %v", decisions, err)
	}

	// A new assignment applies on the next request.
	exec(`INSERT INTO advisor_assignments (account_id, student_class_id, academic_year_id, created_by) VALUES (2, $1, $2, 1)`, classA, year2)
	decisions, err = s.ListDecisions(advisor, db.ListStudentDecisionsParams{PageLimit: 50}, 1)
	if err != nil || decisions.Pagination.TotalCount != 1 {
		t.Fatalf("advisor decisions after assignment = %+v %v", decisions, err)
	}
}
