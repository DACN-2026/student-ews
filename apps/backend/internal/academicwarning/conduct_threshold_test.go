package academicwarning

import (
	"context"
	"errors"
	"testing"
)

// The threshold belongs to the criteria set and is frozen on each run: changing the set moves the
// label only after the term is evaluated again.
func TestConductThresholdAppliesFromTheNextRun(t *testing.T) {
	ctx := context.Background()
	pool := warningTestPool(t)
	service := NewService(pool).WithActivities(fixedActivities{})
	exec := func(sql string) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO student_course_registrations (student_id, academic_year_id, academic_term_id, student_class_id, study_unit_id, schedule_study_unit_id, course_code, course_name, credits, curriculum_group_code, study_program_code, is_non_accumulating, is_civic_activity, result_status, imported_by)
 SELECT s.id, t.academic_year_id, t.id, s.student_class_id, s.student_id, '', 'CT1', 'CT1', 3, '', '', false, false, 'PASSED', 1 FROM students s, academic_terms t WHERE t.code = 'HK01';
 INSERT INTO student_conduct_scores (student_id, academic_year_id, academic_term_id, student_class_id, year_study, term_id, class_code, source_data, imported_by)
 SELECT s.id, t.academic_year_id, t.id, s.student_class_id, '2024-2025', t.code, 'L', jsonb_build_object('LastScore', v.score), 1
 FROM (VALUES ('A',49.5), ('B',50), ('C',64), ('D',65), ('E',79)) v(code, score)
 JOIN students s ON s.student_id = v.code JOIN academic_terms t ON t.code = 'HK01';`)
	var term, setID int64
	if err := pool.QueryRow(ctx, "SELECT (SELECT id FROM academic_terms WHERE code='HK01'), (SELECT id FROM academic_warning_criteria_sets)").Scan(&term, &setID); err != nil {
		t.Fatal(err)
	}
	evaluate := func() {
		t.Helper()
		if _, err := service.CreateRun(ctx, term, 0, RunScope{}, CopyRequest{}, "t", 1); err != nil {
			t.Fatal(err)
		}
		// Every student at Theo dõi, so that only the threshold decides.
		exec("UPDATE academic_warning_assessments SET level = 1, score = 0.1")
	}
	labelled := func() (ids string, threshold int16) {
		t.Helper()
		page, err := service.ListResults(ctx, term, ResultFilter{Page: 1, PageSize: 20})
		if err != nil {
			t.Fatal(err)
		}
		for _, item := range page.Items {
			threshold = item.ConductScoreThreshold
			if item.ConductPriority {
				ids += item.StudentID
			}
		}
		return ids, threshold
	}
	want := func(step, ids string, threshold int16) {
		t.Helper()
		if gotIDs, got := labelled(); gotIDs != ids || got != threshold {
			t.Fatalf("%s: %q below %d, want %q below %d", step, gotIDs, got, ids, threshold)
		}
	}
	set := func(value *int16) error {
		t.Helper()
		current, err := service.GetCriteriaSet(ctx, setID)
		if err != nil {
			t.Fatal(err)
		}
		_, err = service.SaveCriteriaSet(ctx, setID, CriteriaSetInput{Code: current.Code, Name: current.Name, Criteria: current.Criteria, ConductScoreThreshold: value}, "t", 1)
		return err
	}
	number := func(v int16) *int16 { return &v }

	evaluate()
	want("default", "ABC", 65)
	if err := set(number(50)); err != nil {
		t.Fatal(err)
	}
	want("changed, not evaluated again", "ABC", 65)
	evaluate()
	want("evaluated with 50", "A", 50)
	if err := set(number(80)); err != nil {
		t.Fatal(err)
	}
	evaluate()
	want("evaluated with 80", "ABCDE", 80)
	for _, value := range []int16{-1, 101} {
		if err := set(number(value)); !errors.Is(err, ErrInvalid) {
			t.Fatalf("threshold %d: %v", value, err)
		}
	}
	// A run stored before the setting existed was evaluated against 65.
	exec("UPDATE academic_warning_runs SET criteria_snapshot = criteria_snapshot - 'conduct_score_threshold'")
	want("run without a threshold", "ABC", 65)

	// A client that does not know the setting must not reset it.
	if err := set(nil); err != nil {
		t.Fatal(err)
	}
	current, err := service.GetCriteriaSet(ctx, setID)
	if err != nil || current.ConductScoreThreshold != 80 {
		t.Fatalf("saving without a threshold: %d, %v", current.ConductScoreThreshold, err)
	}
	created, err := service.SaveCriteriaSet(ctx, 0, CriteriaSetInput{Code: "NEW", Name: "New", Criteria: current.Criteria}, "t", 1)
	if err != nil || created.ConductScoreThreshold != DefaultConductScoreThreshold {
		t.Fatalf("new set: %d, %v", created.ConductScoreThreshold, err)
	}
}
