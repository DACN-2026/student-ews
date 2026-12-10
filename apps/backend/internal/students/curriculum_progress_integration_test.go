package students

import (
	"context"
	"errors"
	"fmt"
	"math"
	"slices"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
)

// SPEC 11 §5: a run needs a finalized term, stores one result per student and term, replaces the
// results of its scope and leaves the others.
func TestCurriculumProgressRuns(t *testing.T) {
	ctx := auth.WithActor(context.Background(), auth.Actor{AdminID: 1, Username: "test", Roles: []auth.Role{auth.RoleSpecialist}})
	pool := studentTestPool(t)
	s := NewService(pool)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(context.Background(), sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	count := func(sql string, args ...any) (n int) {
		t.Helper()
		if err := pool.QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	exec(`INSERT INTO academic_years (code) VALUES ('2061-2062') ON CONFLICT (code) DO NOTHING`)
	exec(`INSERT INTO academic_terms (academic_year_id, code) SELECT id, c FROM academic_years, unnest(ARRAY['HK01', 'HK02']) c WHERE code = '2061-2062' ON CONFLICT (academic_year_id, code) DO NOTHING`)
	var year, term1, term2, class47, class48, cohort47 int64
	if err := pool.QueryRow(ctx, `SELECT y.id, t1.id, t2.id FROM academic_years y JOIN academic_terms t1 ON t1.academic_year_id = y.id AND t1.code = 'HK01' JOIN academic_terms t2 ON t2.academic_year_id = y.id AND t2.code = 'HK02' WHERE y.code = '2061-2062'`).Scan(&year, &term1, &term2); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT a.id, b.id, a.cohort_id FROM student_classes a, student_classes b WHERE a.code = 'CTK47C' AND b.code = 'CTK48C'`).Scan(&class47, &class48, &cohort47); err != nil {
		t.Fatal(err)
	}
	exec(`UPDATE academic_terms SET scores_finalized_at = CASE WHEN id = $1 THEN now() END WHERE id IN ($1, $2)`, term1, term2)
	exec(`INSERT INTO students (student_id, student_class_id, cohort_id, overview_data, is_in_class)
		SELECT v.sid, c.id, c.cohort_id, v.data::jsonb, true FROM (VALUES ('9401', 'CTK47C', '{"StudentNameWithoutID":"Sinh viên A","StudyStatusID":"1","StudyProgramID":"NO-SUCH-CT"}'),
		('9402', 'CTK47C', '{"StudyStatusID":"1"}'), ('9403', 'CTK48C', '{"StudyStatusID":"1"}')) v(sid, class, data) JOIN student_classes c ON c.code = v.class`)
	exec(`INSERT INTO student_course_registrations (student_id, academic_year_id, academic_term_id, student_class_id, study_unit_id, schedule_study_unit_id, course_code, course_name, credits, curriculum_group_code, study_program_code, is_non_accumulating, is_civic_activity, result_status, imported_by)
		SELECT s.id, $1, $2, s.student_class_id, s.student_id || 'CT1', '', 'CT1', 'Lập trình', 3, '', 'REG-CT', false, false, 'PASSED', 1 FROM students s WHERE s.student_id IN ('9401', '9403')`, year, term1)

	if _, err := s.CreateCurriculumProgressRun(ctx, term2, CurriculumProgressScope{}, "", 1); !errors.Is(err, ErrInvalid) {
		t.Fatalf("run on a term not finalized: %v", err)
	}
	if _, err := s.CreateCurriculumProgressRun(ctx, term1, CurriculumProgressScope{CohortIDs: []int64{cohort47}, StudentClassIDs: []int64{class48}}, "", 1); !errors.Is(err, ErrInvalid) {
		t.Fatalf("class outside the cohort: %v", err)
	}

	run, err := s.CreateCurriculumProgressRun(ctx, term1, CurriculumProgressScope{CohortIDs: []int64{cohort47}}, "req-1", 1)
	if err != nil {
		t.Fatal(err)
	}
	// The program comes from the profile, not from the registrations; without a published one the
	// student is undetermined, and a student without attempts has no data.
	if run.StudentCount != 2 || run.StatusCounts[CurriculumUndetermined] != 1 || run.StatusCounts[CurriculumNoData] != 1 || run.CohortCodes[0] != "DHCQ2023" {
		t.Fatalf("run = %+v", run)
	}
	if n := count(`SELECT count(*) FROM audit_events WHERE entity_type = 'curriculum_progress_run' AND entity_id = $1`, run.ID); n != 1 {
		t.Fatalf("audit events = %d", n)
	}
	if _, err = s.CreateCurriculumProgressRun(ctx, term1, CurriculumProgressScope{StudentClassIDs: []int64{class48}}, "", 1); err != nil {
		t.Fatal(err)
	}
	report, err := s.CurriculumProgress(ctx, CurriculumProgressParams{AcademicTermID: term1})
	if err != nil {
		t.Fatal(err)
	}
	if len(report.Items) != 3 || report.LatestRun == nil || report.LatestRun.StudentCount != 1 || report.Items[0].StudentID != "9401" || report.Items[0].StudyProgramCode != "NO-SUCH-CT" || report.Items[0].Name != "Sinh viên A" || report.Items[0].DataIssues != 1 {
		t.Fatalf("report = %+v", report)
	}

	// A student who left the scope loses the result of the term on the next run of that scope.
	exec(`UPDATE students SET student_class_id = $1, cohort_id = (SELECT cohort_id FROM student_classes WHERE id = $1) WHERE student_id = '9402'`, class48)
	if _, err = s.CreateCurriculumProgressRun(ctx, term1, CurriculumProgressScope{CohortIDs: []int64{cohort47}}, "", 1); err != nil {
		t.Fatal(err)
	}
	if n := count(`SELECT count(*) FROM curriculum_progress_assessments WHERE academic_term_id = $1`, term1); n != 2 {
		t.Fatalf("assessments after the rerun = %d", n)
	}

	detail, err := s.StudentCurriculumProgress(ctx, "9401", 0)
	if err != nil {
		t.Fatal(err)
	}
	if !detail.Assessed || detail.Progress.AcademicTermID != term1 || detail.Progress.Status != CurriculumUndetermined || len(detail.Terms) != 1 || detail.Terms[0].TermCode != "HK01" {
		t.Fatalf("detail = %+v", detail)
	}
	if other, err := s.StudentCurriculumProgress(ctx, "9401", term2); err != nil || other.Assessed || len(other.Terms) != 1 {
		t.Fatalf("term without a result = %+v, %v", other, err)
	}
	dashboard, err := s.StudentDashboard(ctx, "9401", term2)
	if err != nil {
		t.Fatal(err)
	}
	if dashboard.Curriculum == nil || dashboard.Curriculum.TermCode != "HK01" {
		t.Fatalf("dashboard reads the latest stored result: %+v %q", dashboard.Curriculum, dashboard.CurriculumNote)
	}

	// A term without a run points to the latest term that has results the caller can see.
	unchecked, err := s.CurriculumProgress(ctx, CurriculumProgressParams{AcademicTermID: term2, StudentClassID: class47})
	if err != nil {
		t.Fatal(err)
	}
	if got := unchecked.LatestAssessedTerm; got == nil || got.AcademicTermID != term1 || got.AcademicYearID != year || got.TermCode != "HK01" || got.YearStudy != "2061-2062" {
		t.Fatalf("latest assessed term = %+v", got)
	}
	exec(`INSERT INTO admin_accounts (id, username, password_hash) VALUES (2, 'gv', 'x')`)
	advisor := auth.WithActor(context.Background(), auth.Actor{AdminID: 2, Roles: []auth.Role{auth.RoleAdvisor}})
	if got, err := s.CurriculumProgress(advisor, CurriculumProgressParams{AcademicTermID: term2}); err != nil || got.LatestAssessedTerm != nil {
		t.Fatalf("an advisor without classes has nothing to jump to: %+v, %v", got.LatestAssessedTerm, err)
	}
	if got, err := s.CurriculumProgress(ctx, CurriculumProgressParams{AcademicTermID: term1}); err != nil || got.LatestAssessedTerm != nil {
		t.Fatalf("a checked term needs no jump: %+v, %v", got.LatestAssessedTerm, err)
	}

	// Reopening a term hides its stored results everywhere; closing it again brings them back.
	views := func() []string {
		t.Helper()
		report, err := s.CurriculumProgress(ctx, CurriculumProgressParams{AcademicTermID: term1})
		if err != nil {
			t.Fatal(err)
		}
		student, err := s.StudentCurriculumProgress(ctx, "9401", 0)
		if err != nil {
			t.Fatal(err)
		}
		profile, err := s.latestCurriculumProgress(ctx, "9401", "2061-2062", "HK02")
		if err != nil {
			t.Fatal(err)
		}
		cohorts, err := s.CurriculumCohortComparison(ctx)
		if err != nil {
			t.Fatal(err)
		}
		stored, err := s.q.CurriculumProgressDetailsForTerm(ctx, db.CurriculumProgressDetailsForTermParams{AcademicTermID: term1})
		if err != nil {
			t.Fatal(err)
		}
		other, err := s.CurriculumProgress(ctx, CurriculumProgressParams{AcademicTermID: term2})
		if err != nil {
			t.Fatal(err)
		}
		return []string{
			fmt.Sprintf("report run=%t items=%d", report.LatestRun != nil, len(report.Items)),
			fmt.Sprintf("student assessed=%t terms=%d", student.Assessed, len(student.Terms)),
			fmt.Sprintf("profile=%t", profile != nil),
			fmt.Sprintf("cohorts=%d", len(cohorts.Rows)),
			fmt.Sprintf("statistics=%d", len(stored)),
			fmt.Sprintf("jump=%t", other.LatestAssessedTerm != nil),
		}
	}
	// Only results with a known standing enter the cohort comparison.
	exec(`UPDATE curriculum_progress_assessments SET status = 'IN_PROGRESS', evaluation_semester = 1, detail = jsonb_set(detail, '{blocks}', '[]') WHERE academic_term_id = $1`, term1)
	exec(`UPDATE students SET detail_data = coalesce(detail_data, '{}'::jsonb) || '{"StudentName":"Sinh Viên Thử"}'`)
	// Every number of the comparison can be opened as the students behind it.
	compared, err := s.CurriculumCohortComparison(ctx)
	if err != nil || len(compared.Rows) == 0 {
		t.Fatalf("comparison = %+v, %v", compared, err)
	}
	for _, row := range compared.Rows {
		list, err := s.CurriculumCohortStudents(ctx, row.Semester, &row.CohortCode)
		if err != nil {
			t.Fatal(err)
		}
		counted := 0.0
		for _, item := range list.Items {
			if item.CohortCode != row.CohortCode || item.StudentID == "" || item.Name == "" || item.TermCode == "" {
				t.Fatalf("student = %+v", item)
			}
			counted += item.CountedCredits
		}
		if len(list.Items) != row.Students || math.Abs(counted/float64(row.Students)-row.AverageCountedCredits) > 1e-9 {
			t.Fatalf("students of %s semester %d = %d (%.2f TC), want %d (%.2f TC)", row.CohortCode, row.Semester, len(list.Items), counted, row.Students, row.AverageCountedCredits)
		}
	}
	if all, err := s.CurriculumCohortStudents(ctx, compared.Rows[0].Semester, nil); err != nil || len(all.Items) < compared.Rows[0].Students {
		t.Fatalf("all cohorts = %+v, %v", all, err)
	}
	if _, err := s.CurriculumCohortStudents(ctx, 0, nil); !errors.Is(err, ErrInvalid) {
		t.Fatalf("semester 0: %v", err)
	}
	closed := views()
	exec(`UPDATE academic_terms SET scores_finalized_at = NULL WHERE id = $1`, term1)
	want := []string{"report run=false items=0", "student assessed=false terms=0", "profile=false", "cohorts=0", "statistics=0", "jump=false"}
	if got := views(); !slices.Equal(got, want) {
		t.Fatalf("reopened term = %q, want %q (closed %q)", got, want, closed)
	}
	exec(`UPDATE academic_terms SET scores_finalized_at = now() WHERE id = $1`, term1)
	if got := views(); !slices.Equal(got, closed) {
		t.Fatalf("closed again = %q, want %q", got, closed)
	}
}
