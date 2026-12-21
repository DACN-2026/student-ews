package academicwarning

import (
	"context"
	"testing"
)

// A student on leave or gone by the evaluated term is not "not registered" in it.
func TestStudyStatusFollowsDecisionsOfTheTerm(t *testing.T) {
	ctx := context.Background()
	pool := warningTestPool(t)
	service := NewService(pool).WithActivities(fixedActivities{})
	// A, B, C and D registered in 2024-2025 HK01 only; E registers in both, so HK02 and HK03 have data.
	// A takes leave from HK02 and returns in HK03; B withdraws in HK03; C has no status decision;
	// D was never given one but the source profile already says on leave.
	if _, err := pool.Exec(ctx, `INSERT INTO student_course_registrations (student_id, academic_year_id, academic_term_id, student_class_id, study_unit_id, schedule_study_unit_id, course_code, course_name, credits, curriculum_group_code, study_program_code, is_non_accumulating, is_civic_activity, result_status, imported_by)
 SELECT s.id, t.academic_year_id, t.id, s.student_class_id, s.student_id || t.code, '', 'CT1', 'CT1', 3, '', '', false, false, 'PASSED', 1
 FROM students s, academic_terms t WHERE (t.code = 'HK01' AND s.student_id IN ('A','B','C','D')) OR s.student_id = 'E';
 UPDATE students SET detail_data = '{"StudyStatusID":"2"}' WHERE student_id = 'D';
 INSERT INTO student_decisions (student_id, decision_number, academic_year_id, academic_term_id, year_study, term_id, decision_type_id, sign_date, source_update_date, source_data, imported_by)
 SELECT s.id, d.number, t.academic_year_id, t.id, '2024-2025', t.code, d.kind, d.signed::date, d.signed::date, '{}', 1
 FROM (VALUES ('A','A1','HK02',3,'2025-02-01'), ('A','A2','HK03',4,'2025-06-01'), ('B','B1','HK03',7,'2025-06-01')) d(student, number, term, kind, signed)
 JOIN students s ON s.student_id = d.student JOIN academic_terms t ON t.code = d.term;`); err != nil {
		t.Fatal(err)
	}
	active := func(term string) map[string]bool {
		t.Helper()
		var id int64
		if err := pool.QueryRow(ctx, "SELECT id FROM academic_terms WHERE code=$1", term).Scan(&id); err != nil {
			t.Fatal(err)
		}
		facts, err := termFacts(ctx, service.q, id, RunScope{CohortIDs: []int64{}, StudentClassIDs: []int64{}})
		if err != nil {
			t.Fatal(err)
		}
		codes := map[int64]string{}
		rows, err := pool.Query(ctx, "SELECT id, student_id FROM students")
		if err != nil {
			t.Fatal(err)
		}
		for rows.Next() {
			var id int64
			var code string
			if err := rows.Scan(&id, &code); err != nil {
				t.Fatal(err)
			}
			codes[id] = code
		}
		out := map[string]bool{}
		for _, f := range facts {
			if f.IsActive {
				out[codes[f.StudentID]] = true
			}
		}
		return out
	}
	want := map[string]map[string]bool{
		"HK01": {"A": true, "B": true, "C": true, "E": true},
		"HK02": {"B": true, "C": true, "E": true},
		"HK03": {"A": true, "C": true, "E": true},
	}
	for term, expected := range want {
		got := active(term)
		for _, student := range []string{"A", "B", "C", "D", "E"} {
			if got[student] != expected[student] {
				t.Errorf("%s: %s active = %t, want %t (all: %v)", term, student, got[student], expected[student], got)
			}
		}
	}
}
