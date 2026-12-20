package academicwarning

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
)

// SPEC 13 §4: the totals of a run cover the whole faculty, so an advisor does not get them.
func TestAdvisorRunsHaveNoFacultyTotals(t *testing.T) {
	ctx := context.Background()
	pool := warningTestPool(t)
	service := NewService(pool).WithActivities(fixedActivities{})
	if _, err := pool.Exec(ctx, `INSERT INTO student_course_registrations (student_id, academic_year_id, academic_term_id, student_class_id, study_unit_id, schedule_study_unit_id, course_code, course_name, credits, curriculum_group_code, study_program_code, is_non_accumulating, is_civic_activity, result_status, imported_by)
 SELECT s.id, t.academic_year_id, t.id, s.student_class_id, s.student_id, '', 'CT1', 'CT1', 3, '', '', false, false, 'PASSED', 1
 FROM students s JOIN academic_terms t ON t.code = 'HK01' WHERE s.student_id IN ('A','B')`); err != nil {
		t.Fatal(err)
	}
	var term int64
	if err := pool.QueryRow(ctx, "SELECT id FROM academic_terms WHERE code='HK01'").Scan(&term); err != nil {
		t.Fatal(err)
	}
	if _, err := service.CreateRun(ctx, term, 0, RunScope{}, CopyRequest{}, "", 1); err != nil {
		t.Fatal(err)
	}
	listed := func(c context.Context) string {
		t.Helper()
		runs, err := service.ListRuns(c, term)
		if err != nil {
			t.Fatal(err)
		}
		data, err := json.Marshal(runs)
		if err != nil {
			t.Fatal(err)
		}
		return string(data)
	}
	advisor := auth.WithActor(ctx, auth.Actor{AdminID: 1, Roles: []auth.Role{auth.RoleAdvisor}})
	if got := listed(advisor); !strings.Contains(got, `"student_count":0`) || !strings.Contains(got, `"level_counts":[]`) || !strings.Contains(got, `"totals_hidden":true`) {
		t.Errorf("advisor runs = %s", got)
	}
	if got := listed(ctx); !strings.Contains(got, `"student_count":2`) || !strings.Contains(got, `"totals_hidden":false`) {
		t.Errorf("faculty runs = %s", got)
	}
}
