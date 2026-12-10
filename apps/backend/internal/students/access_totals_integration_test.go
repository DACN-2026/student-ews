package students

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
)

// SPEC 13 §4: counts that cover the whole faculty are not sent to an account limited to its classes.
func TestAdvisorGetsNoFacultyTotals(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	s := NewService(pool)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO academic_years (code) VALUES ('2031-2032') ON CONFLICT (code) DO NOTHING`)
	exec(`INSERT INTO academic_terms (academic_year_id, code) SELECT id, 'HK01' FROM academic_years WHERE code = '2031-2032' ON CONFLICT (academic_year_id, code) DO NOTHING`)
	var year, term int64
	if err := pool.QueryRow(ctx, `SELECT y.id, t.id FROM academic_years y JOIN academic_terms t ON t.academic_year_id = y.id AND t.code = 'HK01' WHERE y.code = '2031-2032'`).Scan(&year, &term); err != nil {
		t.Fatal(err)
	}
	exec(`INSERT INTO admin_accounts (id, username, password_hash) VALUES (2, 'gv', 'x')`)
	exec(`INSERT INTO curriculum_progress_runs (academic_year_id, academic_term_id, student_count, status_counts, created_by) VALUES ($1, $2, 772, '{"IN_PROGRESS": 772}', 1)`, year, term)
	// A run exists only on a closed term; the report shows it only while the term stays closed.
	exec(`UPDATE academic_terms SET scores_finalized_at = now() WHERE id = $1`, term)
	advisor := auth.WithActor(ctx, auth.Actor{AdminID: 2, Roles: []auth.Role{auth.RoleAdvisor}})
	asJSON := func(value any, err error) string {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
		data, err := json.Marshal(value)
		if err != nil {
			t.Fatal(err)
		}
		return string(data)
	}

	if got := asJSON(s.TermScoreStatus(advisor, term)); !strings.Contains(got, `"check":null`) {
		t.Errorf("advisor finalization = %s", got)
	}
	if got := asJSON(s.TermScoreStatus(ctx, term)); !strings.Contains(got, `"registered_students":0`) {
		t.Errorf("faculty finalization = %s", got)
	}
	runs := asJSON(s.ListCurriculumProgressRuns(advisor, term))
	report := asJSON(s.CurriculumProgress(advisor, CurriculumProgressParams{AcademicTermID: term}))
	for _, got := range []string{runs, report} {
		if strings.Contains(got, "772") || !strings.Contains(got, `"totals_hidden":true`) {
			t.Errorf("advisor run = %s", got)
		}
	}
	if got := asJSON(s.ListCurriculumProgressRuns(ctx, term)); !strings.Contains(got, `"student_count":772`) || !strings.Contains(got, `"totals_hidden":false`) {
		t.Errorf("faculty run = %s", got)
	}
}
