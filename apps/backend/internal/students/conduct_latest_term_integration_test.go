package students

import (
	"context"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
)

func TestConductScoresPointToTheLatestTermWithScores(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	s := NewService(pool)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO academic_years (code) VALUES ('2041-2042') ON CONFLICT (code) DO NOTHING`)
	exec(`INSERT INTO academic_terms (academic_year_id, code) SELECT id, c FROM academic_years, unnest(ARRAY['HK01', 'HK02', 'HK03']) c WHERE code = '2041-2042' ON CONFLICT (academic_year_id, code) DO NOTHING`)
	var year, term1, term2, term3 int64
	if err := pool.QueryRow(ctx, `SELECT y.id, a.id, b.id, c.id FROM academic_years y
 JOIN academic_terms a ON a.academic_year_id = y.id AND a.code = 'HK01'
 JOIN academic_terms b ON b.academic_year_id = y.id AND b.code = 'HK02'
 JOIN academic_terms c ON c.academic_year_id = y.id AND c.code = 'HK03' WHERE y.code = '2041-2042'`).Scan(&year, &term1, &term2, &term3); err != nil {
		t.Fatal(err)
	}
	exec(`INSERT INTO admin_accounts (id, username, password_hash) VALUES (2, 'gv', 'x')`)
	exec(`INSERT INTO students (student_id, student_class_id) SELECT '9501', id FROM student_classes WHERE code = 'CTK47C'`)
	// Scores exist for the first two terms, none for the third.
	exec(`INSERT INTO student_conduct_scores (student_id, academic_year_id, academic_term_id, student_class_id, year_study, term_id, class_code, source_data, imported_by)
 SELECT s.id, t.academic_year_id, t.id, s.student_class_id, '2041-2042', t.code, 'CTK47C', '{}', 1 FROM students s, academic_terms t WHERE s.student_id = '9501' AND t.id = ANY ($1)`, []int64{term1, term2})
	// The summer term is never assessed: a record the source still sends for it is listed nowhere.
	exec(`INSERT INTO student_conduct_scores (student_id, academic_year_id, academic_term_id, student_class_id, year_study, term_id, class_code, source_data, imported_by)
 SELECT s.id, t.academic_year_id, t.id, s.student_class_id, '2041-2042', t.code, 'CTK47C', '{"LastScore":80}', 1 FROM students s, academic_terms t WHERE s.student_id = '9501' AND t.id = $1`, term3)
	list := func(ctx context.Context, params db.ListConductScoresParams) ConductScorePage {
		t.Helper()
		params.AcademicYearID, params.PageLimit = year, 20
		page, err := s.ListConductScores(ctx, params, 1)
		if err != nil {
			t.Fatal(err)
		}
		return page
	}

	for _, params := range []db.ListConductScoresParams{{}, {StudentCode: "9501"}} {
		page := list(ctx, params)
		if len(page.Items) != 2 || page.Pagination.TotalCount != 2 {
			t.Fatalf("listed %d of %d records for %+v, want the two main terms", len(page.Items), page.Pagination.TotalCount, params)
		}
	}

	got := list(ctx, db.ListConductScoresParams{AcademicTermID: term3}).LatestTerm
	if got == nil || got.AcademicTermID != term2 || got.AcademicYearID != year || got.TermCode != "HK02" || got.YearStudy != "2041-2042" {
		t.Fatalf("latest term = %+v", got)
	}
	if page := list(ctx, db.ListConductScoresParams{AcademicTermID: term2, Search: "nobody"}); page.LatestTerm != nil {
		t.Fatalf("a search without a match is not an empty term: %+v", page.LatestTerm)
	}
	if page := list(ctx, db.ListConductScoresParams{AcademicTermID: term3, ClassCode: "CTK48C"}); page.LatestTerm != nil {
		t.Fatalf("a class without scores has nothing to jump to: %+v", page.LatestTerm)
	}
	advisor := auth.WithActor(ctx, auth.Actor{AdminID: 2, Roles: []auth.Role{auth.RoleAdvisor}})
	if page := list(advisor, db.ListConductScoresParams{AcademicTermID: term3}); page.LatestTerm != nil {
		t.Fatalf("an advisor without classes has nothing to jump to: %+v", page.LatestTerm)
	}
}
