package students

import (
	"context"
	"reflect"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
)

// SPEC 21 §4: the overview merges source values per term, agrees with the advisor dashboard and
// still answers for a student without data.
func TestStudentDashboard(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	s := NewService(pool)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	scan := func(sql string, dest ...any) {
		t.Helper()
		if err := pool.QueryRow(ctx, sql).Scan(dest...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO academic_years (code) VALUES ('2051-2052') ON CONFLICT (code) DO NOTHING`)
	exec(`INSERT INTO academic_terms (academic_year_id, code) SELECT id, c FROM academic_years, unnest(ARRAY['HK01', 'HK02']) c WHERE code = '2051-2052' ON CONFLICT (academic_year_id, code) DO NOTHING`)
	var classA, year, term1, term2 int64
	scan(`SELECT id FROM student_classes WHERE code = 'CTK47C'`, &classA)
	scan(`SELECT y.id, t1.id, t2.id FROM academic_years y JOIN academic_terms t1 ON t1.academic_year_id = y.id AND t1.code = 'HK01' JOIN academic_terms t2 ON t2.academic_year_id = y.id AND t2.code = 'HK02' WHERE y.code = '2051-2052'`, &year, &term1, &term2)
	exec(`INSERT INTO students (student_id, student_class_id, cohort_id, overview_data, is_in_class)
		SELECT v.sid, c.id, c.cohort_id, '{}', v.in_class FROM (VALUES ('9201', true), ('9203', false)) v(sid, in_class)
		JOIN student_classes c ON c.code = 'CTK47C'`)
	exec(`INSERT INTO students (student_id, overview_data) VALUES ('9202', '{"StudyStatusID":"2","StudyStatusName":"Bảo lưu"}')`)
	exec(`INSERT INTO student_term_results (student_id, academic_year_id, academic_term_id, student_class_id, term_gpa_4, cumulative_gpa_4, imported_by)
		SELECT id, $1, v.term, student_class_id, v.gpa, v.cumulative, 1 FROM students, (VALUES ($2::bigint, 3.0, 3.0), ($3::bigint, 2.0, 2.5)) v(term, gpa, cumulative) WHERE student_id = '9201'`, year, term1, term2)
	exec(`INSERT INTO student_course_registrations (student_id, academic_year_id, academic_term_id, student_class_id, study_unit_id, schedule_study_unit_id, course_code, course_name, credits, curriculum_group_code, study_program_code, is_non_accumulating, is_civic_activity, result_status, imported_by)
		SELECT s.id, $1, v.term, s.student_class_id, s.student_id || v.unit, '', v.unit, 'Học phần', 3, '', '', false, false, v.status, 1
		FROM (VALUES ($2::bigint, 'CT0', 'PASSED'), ($3::bigint, 'CT1', 'PASSED'), ($3::bigint, 'CT2', 'FAILED')) v(term, unit, status), students s WHERE s.student_id = '9201'`, year, term1, term2)
	// An improvement of CT0 under its D code is the same course: one repeated course (SPEC 21 §4.1).
	exec(`INSERT INTO student_course_registrations (student_id, academic_year_id, academic_term_id, student_class_id, study_unit_id, schedule_study_unit_id, course_code, course_name, credits, curriculum_group_code, study_program_code, is_non_accumulating, is_civic_activity, result_status, imported_by)
		SELECT id, $1, $2, student_class_id, '9201CT0D', '', 'CT0D', 'Học phần', 3, '', '', false, false, 'PASSED', 1 FROM students WHERE student_id = '9201'`, year, term2)
	exec(`INSERT INTO student_conduct_scores (student_id, academic_year_id, academic_term_id, student_class_id, year_study, term_id, class_code, source_data, imported_by)
		SELECT id, $1, $2, student_class_id, '2051-2052', 'HK02', 'CTK47C', '{"LastScore":40}', 1 FROM students WHERE student_id = '9201'`, year, term2)
	// The source sends a conduct record for every term, without a score where there is none; it opens no term.
	exec(`INSERT INTO academic_terms (academic_year_id, code) VALUES ($1, 'HK03') ON CONFLICT (academic_year_id, code) DO NOTHING`, year)
	exec(`INSERT INTO student_conduct_scores (student_id, academic_year_id, academic_term_id, student_class_id, year_study, term_id, class_code, source_data, imported_by)
		SELECT s.id, $1, t.id, s.student_class_id, '2051-2052', 'HK03', 'CTK47C', '{"LastScore":null}', 1 FROM students s, academic_terms t
		WHERE s.student_id = '9201' AND t.academic_year_id = $1 AND t.code = 'HK03'`, year)
	exec(`INSERT INTO student_decisions (student_id, decision_number, academic_year_id, academic_term_id, year_study, term_id, decision_type_id, sign_date, source_update_date, source_data, imported_by)
		SELECT id, v.num, $1, $2, '2051-2052', 'HK02', 1, v.signed::date, v.signed::date, v.data::jsonb, 1 FROM students,
		(VALUES ('QD-1', '2052-03-01', '{"FullText":"Cảnh báo học vụ lần 1"}'), ('QD-2', '2052-04-01', '{}')) v(num, signed, data) WHERE student_id = '9201'`, year, term2)
	exec(`INSERT INTO student_notes (student_id, content, created_by) SELECT id, v.c, 1 FROM students, (VALUES ('Ghi chú cũ'), ('Ghi chú mới')) v(c) WHERE student_id = '9201'`)

	// Until HK02 is finalized its scores, results and unfinished count stay empty (SPEC 08 §6).
	exec(`UPDATE academic_terms SET scores_finalized_at = CASE WHEN id = $1 THEN now() END WHERE id IN ($1, $2)`, term1, term2)
	got, err := s.StudentDashboard(ctx, "9201", term2)
	if err != nil {
		t.Fatal(err)
	}
	if pending := got.Terms[1]; got.ScoresFinalized || got.LatestFinalizedTerm == nil || pending.ScoresFinalized || pending.TermGPA4 != nil || pending.NotPassed != nil || *pending.RegisteredCredits != 9 || !got.Terms[0].ScoresFinalized {
		t.Fatalf("pending HK02 = %+v %+v", got, pending)
	}
	exec(`UPDATE academic_terms SET scores_finalized_at = now() WHERE id = $1`, term2)
	if got, err = s.StudentDashboard(ctx, "9201", term2); err != nil {
		t.Fatal(err)
	}
	if got.AcademicTermID != term2 || got.YearStudy != "2051-2052" || got.TermCode != "HK02" || len(got.Terms) != 2 {
		t.Fatalf("dashboard = %+v", got)
	}
	first, last := got.Terms[0], got.Terms[1]
	if first.AcademicTermID != term1 || *first.TermGPA4 != 3 || *first.RegisteredCredits != 3 || *first.NotPassed != 0 || first.ConductScore != nil {
		t.Errorf("HK01 = %+v", first)
	}
	if last.AcademicTermID != term2 || *last.TermGPA4 != 2 || *last.CumulativeGPA4 != 2.5 || *last.RegisteredCredits != 9 || *last.NotPassed != 1 || *last.ConductScore != 40 || last.ConductRank != "WEAK" {
		t.Errorf("HK02 = %+v", last)
	}
	if len(got.NotPassed) != 1 || got.NotPassed[0].CourseCode != "CT2" || got.RepeatedCourses != 1 {
		t.Errorf("not passed = %+v, repeated = %d", got.NotPassed, got.RepeatedCourses)
	}
	if d := got.Decisions; d.Total != 2 || d.AcademicWarnings != 1 || len(d.Recent) != 2 || d.Recent[0].DecisionNumber != "QD-2" {
		t.Errorf("decisions = %+v", d)
	}
	if n := got.Notes; n.Total != 2 || n.Latest == nil || n.Latest.Content != "Ghi chú mới" {
		t.Errorf("notes = %+v", n)
	}
	if got.Curriculum == nil && got.CurriculumNote == "" {
		t.Error("curriculum must be set or explained")
	}

	class, err := s.ClassDashboard(ctx, ClassDashboardParams{StudentClassID: classA, AcademicTermID: term2})
	if err != nil || len(class.Students) != 1 {
		t.Fatalf("class dashboard = %+v, %v", class, err)
	}
	if got.Attention == nil || !reflect.DeepEqual(got.Attention.Reasons, class.Students[0].Reasons) || got.Attention.PlanStatus != class.Students[0].PlanStatus {
		t.Errorf("attention = %+v, class row = %+v", got.Attention, class.Students[0])
	}
	keys := map[string]bool{}
	for _, reason := range got.Attention.Reasons {
		keys[reason.Key] = true
	}
	if !keys["UNFINISHED"] || !keys["WEAK_CONDUCT"] {
		t.Errorf("reasons = %+v", got.Attention.Reasons)
	}

	// Without class or data the overview still answers and explains the missing parts.
	empty, err := s.StudentDashboard(ctx, "9202", term2)
	if err != nil {
		t.Fatal(err)
	}
	if len(empty.Terms) != 0 || empty.Attention != nil || empty.AttentionNote == "" || len(empty.NotPassed) != 0 || empty.RepeatedCourses != 0 || empty.Decisions.Total != 0 || empty.Notes.Latest != nil {
		t.Errorf("empty dashboard = %+v", empty)
	}
	absent, err := s.StudentDashboard(ctx, "9203", term2)
	if err != nil || absent.Attention != nil || absent.AttentionNote != "Sinh viên không còn trong lớp." {
		t.Errorf("absent dashboard = %+v, %v", absent, err)
	}
	if _, err := s.StudentDashboard(ctx, "9999", term2); err == nil {
		t.Error("unknown student must fail")
	}

	// An advisor is assigned to the class as a whole: an assignment naming another academic year
	// still reads every term record.
	exec(`INSERT INTO academic_years (code) VALUES ('2050-2051') ON CONFLICT (code) DO NOTHING`)
	exec(`INSERT INTO admin_accounts (id, username, password_hash) VALUES (2, 'gv', 'x')`)
	exec(`INSERT INTO account_roles (account_id, role) VALUES (2, 'ADVISOR')`)
	exec(`INSERT INTO advisor_assignments (account_id, student_class_id, academic_year_id, created_by) SELECT 2, $1, id, 1 FROM academic_years WHERE code = '2050-2051'`, classA)
	advisor := auth.WithActor(ctx, auth.Actor{AdminID: 2, Roles: []auth.Role{auth.RoleAdvisor}})
	scoped, err := s.StudentDashboard(advisor, "9201", term2)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(scoped.Terms, got.Terms) {
		t.Errorf("advisor terms = %+v, want %+v", scoped.Terms, got.Terms)
	}
	if scoped.Decisions.Total != 2 {
		t.Errorf("advisor decisions = %+v", scoped.Decisions)
	}

	statuses, err := s.Statuses(ctx)
	if err != nil {
		t.Fatal(err)
	}
	want := []StatusOption{{"1", "Còn học", 1}, {"2", "Bảo lưu", 1}, {"not_in_class", "Không còn trong lớp", 1}}
	if !reflect.DeepEqual(statuses, want) {
		t.Errorf("statuses = %+v", statuses)
	}
}
