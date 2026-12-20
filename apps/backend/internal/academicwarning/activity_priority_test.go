package academicwarning

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/activityapi"
	"github.com/jackc/pgx/v5"
)

// fixedActivities stands in for the activity-management system.
type fixedActivities struct{ data activityapi.Data }

func (f fixedActivities) Load(context.Context) (activityapi.Data, error) { return f.data, nil }

// A Theo dõi or Chú ý student who joined none of the activities held by the time of the run is put up
// for review first, like a low conduct score; the level itself does not move.
func TestActivityPriority(t *testing.T) {
	ctx := context.Background()
	pool := warningTestPool(t)
	service := NewService(pool).WithActivities(fixedActivities{})
	exec := func(sql string) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	// The stored runs counted no activity in HK01 and two in HK02.
	exec(`INSERT INTO students (student_id, student_class_id, overview_data)
 SELECT s, (SELECT id FROM student_classes WHERE code = 'CTK48A'), jsonb_build_object('StudentNameWithoutID', 'SV ' || s) FROM unnest(ARRAY['F','G']) s;
 INSERT INTO academic_warning_runs (academic_year_id, academic_term_id, criteria_set_id, criteria_snapshot, student_count, created_by, level_counts, scores_finalized)
 SELECT t.academic_year_id, t.id, (SELECT id FROM academic_warning_criteria_sets), '{"criteria":[]}', 7, 1, '{0,0,0,0,0}', true FROM academic_terms t WHERE t.code IN ('HK01', 'HK02');
 INSERT INTO academic_warning_assessments (student_id, academic_year_id, academic_term_id, run_id, student_class_id, level, score, at_risk_count, evidence, has_official_warning,
   activity_held, activity_joined)
 SELECT s.id, r.academic_year_id, r.academic_term_id, r.id, s.student_class_id, v.level, v.score, 0, '[]', false,
   CASE t.code WHEN 'HK02' THEN 2 ELSE 0 END, CASE t.code WHEN 'HK02' THEN v.joined ELSE 0 END
 FROM (VALUES ('A', 1, 0.2, 0), ('B', 2, 0.1, 0), ('C', 2, 0.5, 1), ('D', 1, 0.9, 2), ('E', 0, 0, 0), ('F', 3, 1, 0), ('G', NULL, NULL, 0)) v(code, level, score, joined)
 JOIN students s ON s.student_id = v.code CROSS JOIN academic_warning_runs r JOIN academic_terms t ON t.id = r.academic_term_id;
 INSERT INTO student_conduct_scores (student_id, academic_year_id, academic_term_id, student_class_id, year_study, term_id, class_code, source_data, imported_by)
 SELECT s.id, t.academic_year_id, t.id, s.student_class_id, '2024-2025', t.code, 'L', '{"LastScore":40}', 1
 FROM students s CROSS JOIN academic_terms t WHERE s.student_id IN ('B', 'C') AND t.code = 'HK02';`)
	var hk01, hk02 int64
	if err := pool.QueryRow(ctx, "SELECT (SELECT id FROM academic_terms WHERE code='HK01'), (SELECT id FROM academic_terms WHERE code='HK02')").Scan(&hk01, &hk02); err != nil {
		t.Fatal(err)
	}
	list := func(term int64, f ResultFilter) (ids []string, byStudent map[string]ResultItem, total int64) {
		t.Helper()
		f.Page, f.PageSize = 1, 20
		page, err := service.ListResults(ctx, term, f)
		if err != nil {
			t.Fatal(err)
		}
		byStudent = map[string]ResultItem{}
		for _, item := range page.Items {
			ids = append(ids, item.StudentID)
			byStudent[item.StudentID] = item
		}
		return ids, byStudent, page.Pagination.TotalCount
	}
	// Joined out of held, then the two reasons and the label they make together.
	shown := func(c ConductSupport, a ActivitySupport) string {
		return fmt.Sprintf("%d/%d activity=%v conduct=%v review=%v", a.ActivityJoined, a.ActivityHeld, a.ActivityPriority, c.ConductPriority, c.ReviewPriority)
	}
	check := func(byStudent map[string]ResultItem, want map[string]string) {
		t.Helper()
		for id, line := range want {
			if got := shown(byStudent[id].ConductSupport, byStudent[id].ActivitySupport); got != line {
				t.Fatalf("%s: %q, want %q", id, got, line)
			}
		}
	}

	ids, items, _ := list(hk02, ResultFilter{})
	check(items, map[string]string{
		"A": "0/2 activity=true conduct=false review=true",
		// Present without evidence, or with rejected evidence, is not joining.
		"B": "0/2 activity=true conduct=true review=true",
		"C": "1/2 activity=false conduct=true review=true",
		"D": "2/2 activity=false conduct=false review=false",
		// An toàn, Nguy cơ and a student without a level are never labelled.
		"E": "0/2 activity=false conduct=false review=false",
		"F": "0/2 activity=false conduct=false review=false",
		"G": "0/2 activity=false conduct=false review=false",
	})
	if want := []string{"F", "C", "B", "A", "D", "E", "G"}; !slices.Equal(ids, want) {
		t.Fatalf("order: %v, want %v", ids, want)
	}
	pending, _, total := list(hk02, ResultFilter{ReviewStatus: "PENDING"})
	slices.Sort(pending)
	if want := []string{"A", "B", "C", "F", "G"}; !slices.Equal(pending, want) || total != 5 {
		t.Fatalf("pending: %v of %d", pending, total)
	}
	// Each filter keeps its own reason.
	byActivity, _, total := list(hk02, ResultFilter{Activity: "1"})
	if want := []string{"B", "A"}; !slices.Equal(byActivity, want) || total != 2 {
		t.Fatalf("activity: %v of %d", byActivity, total)
	}
	byConduct, _, total := list(hk02, ResultFilter{Priority: "1"})
	if want := []string{"C", "B"}; !slices.Equal(byConduct, want) || total != 2 {
		t.Fatalf("conduct: %v of %d", byConduct, total)
	}
	if _, err := service.ListResults(ctx, hk02, ResultFilter{Activity: "yes", Page: 1, PageSize: 20}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("activity value: %v", err)
	}
	// A term without activity data labels nobody.
	_, items, _ = list(hk01, ResultFilter{})
	check(items, map[string]string{"A": "0/0 activity=false conduct=false review=false"})

	history, err := service.StudentHistory(ctx, "A")
	if err != nil {
		t.Fatal(err)
	}
	got := []string{}
	for _, term := range history.Terms {
		got = append(got, term.TermCode+" "+shown(term.ConductSupport, term.ActivitySupport))
	}
	if want := []string{"HK01 0/0 activity=false conduct=false review=false", "HK02 0/2 activity=true conduct=false review=true"}; !slices.Equal(got, want) {
		t.Fatalf("history: %q", got)
	}

	// A run counts from the activity-management system: in HK02, 1 and 2 are held, nobody was marked
	// at 3, 4 ends after the run and 5 is of another term.
	ago := func(days int) time.Time { return time.Now().AddDate(0, 0, -days) }
	data := activityapi.Data{
		Activities: []activityapi.Activity{{ID: 4, YearStudy: "2024-2025", TermID: "HK02", EndedAt: ago(-1)}, {ID: 3, YearStudy: "2024-2025", TermID: "HK02", EndedAt: ago(1)},
			{ID: 2, YearStudy: "2024-2025", TermID: "HK02", EndedAt: ago(5)}, {ID: 1, YearStudy: "2024-2025", TermID: "HK02", EndedAt: ago(10)}, {ID: 5, YearStudy: "2024-2025", TermID: "HK01", EndedAt: ago(10)}},
	}
	for _, p := range []struct {
		code     string
		activity int64
		attended string
		evidence string
	}{{"A", 1, "not_checked", ""}, {"A", 3, "not_checked", ""}, {"A", 4, "present", "approved"}, {"A", 5, "present", "approved"},
		{"B", 1, "present", ""}, {"B", 2, "present", "rejected"}, {"C", 1, "present", "pending"}, {"D", 1, "present", "approved"}, {"D", 2, "present", "approved"}} {
		data.Participations = append(data.Participations, activityapi.Participation{ActivityID: p.activity, StudentCode: p.code, RegistrationStatus: "approved", AttendanceStatus: p.attended, EvidenceStatus: p.evidence})
	}
	// Every student has a result of HK02 and so is in scope.
	exec(`INSERT INTO student_term_results (student_id, academic_year_id, academic_term_id, student_class_id, term_gpa_4, cumulative_gpa_4, cumulative_passed_credits, imported_by)
 SELECT s.id, t.academic_year_id, t.id, s.student_class_id, 3, 3, 7, 1 FROM students s, academic_terms t WHERE t.code = 'HK02'`)
	if _, err := service.WithActivities(fixedActivities{data}).CreateRun(ctx, hk02, 0, RunScope{}, CopyRequest{}, "", 1); err != nil {
		t.Fatal(err)
	}
	rows, err := pool.Query(ctx, "SELECT s.student_id || ' ' || a.activity_joined || '/' || a.activity_held FROM academic_warning_assessments a JOIN students s ON s.id = a.student_id WHERE a.academic_term_id = $1 ORDER BY 1", hk02)
	if err != nil {
		t.Fatal(err)
	}
	counted, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	if want := []string{"A 0/2", "B 0/2", "C 1/2", "D 2/2", "E 0/2", "F 0/2", "G 0/2"}; !slices.Equal(counted, want) {
		t.Fatalf("counted %q", counted)
	}

	// Without the activity-management system there is no run.
	if _, err := service.WithActivities(failingActivities{}).CreateRun(ctx, hk02, 0, RunScope{}, CopyRequest{}, "", 1); !errors.Is(err, activityapi.ErrUnavailable) {
		t.Fatalf("API down: %v", err)
	}
}

type failingActivities struct{}

func (failingActivities) Load(context.Context) (activityapi.Data, error) {
	return activityapi.Data{}, activityapi.ErrUnavailable
}
