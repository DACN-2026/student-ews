package students

import (
	"context"
	"errors"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
)

// SPEC 14: trends count active students per term, agree with the snapshot of the same term, follow
// the class and program filters and the advisor scope; a term not finalized reads its results from
// the latest finalized term.
func TestDashboardTrendsAndScope(t *testing.T) {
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
	exec(`INSERT INTO academic_terms (academic_year_id, code) SELECT id, c FROM academic_years, unnest(ARRAY['HK01', 'HK02']) c WHERE code = '2041-2042' ON CONFLICT (academic_year_id, code) DO NOTHING`)
	// Scores of these terms are finalized, so their results count (SPEC 08 §6).
	exec(`UPDATE academic_terms SET scores_finalized_at = now() WHERE academic_year_id IN (SELECT id FROM academic_years WHERE code IN ('2040-2041', '2041-2042'))`)
	var classA, classB, year, term1, term2 int64
	scan := func(sql string, dest ...any) {
		t.Helper()
		if err := pool.QueryRow(ctx, sql).Scan(dest...); err != nil {
			t.Fatal(err)
		}
	}
	scan(`SELECT id FROM student_classes WHERE code = 'CTK47C'`, &classA)
	scan(`SELECT id FROM student_classes WHERE code = 'CTK48C'`, &classB)
	scan(`SELECT y.id, t1.id, t2.id FROM academic_years y JOIN academic_terms t1 ON t1.academic_year_id = y.id AND t1.code = 'HK01' JOIN academic_terms t2 ON t2.academic_year_id = y.id AND t2.code = 'HK02' WHERE y.code = '2041-2042'`, &year, &term1, &term2)
	exec(`INSERT INTO students (student_id, student_class_id, cohort_id, overview_data)
		SELECT v.sid, c.id, c.cohort_id, v.data::jsonb FROM (VALUES
			('9101', 'CTK47C', '{"StudyProgramID":"CQ23CT-PM"}'), ('9102', 'CTK48C', '{"StudyProgramID":"CQ24CT"}'),
			('9103', 'CTK47C', '{"StudyStatusID":"2","StudyStatusName":"Bảo lưu","StudyProgramID":"CQ23CT-PM"}')
		) v(sid, class, data) JOIN student_classes c ON c.code = v.class`)
	result := `INSERT INTO student_term_results (student_id, academic_year_id, academic_term_id, student_class_id, term_gpa_4, cumulative_gpa_4, cumulative_passed_credits, imported_by)
		SELECT id, $2, $3, student_class_id, $4, $5, $6, 1 FROM students WHERE student_id = $1`
	exec(result, "9101", year, term1, 3.0, 3.0, 20)
	exec(result, "9101", year, term2, 2.0, 2.5, 40)
	exec(result, "9102", year, term2, 3.5, 3.6, 105)
	exec(result, "9103", year, term2, 1.0, 1.0, 10)
	exec(`INSERT INTO student_conduct_scores (student_id, academic_year_id, academic_term_id, student_class_id, year_study, term_id, class_code, source_data, imported_by)
		SELECT id, $1, $2, student_class_id, '', '', '', '{"LastScore":82}', 1 FROM students WHERE student_id = '9102'`, year, term2)
	exec(`INSERT INTO student_course_registrations (student_id, academic_year_id, academic_term_id, student_class_id, study_unit_id, schedule_study_unit_id, course_code, course_name, credits, curriculum_group_code, study_program_code, is_non_accumulating, is_civic_activity, result_status, imported_by)
		SELECT s.id, $1, $2, s.student_class_id, s.student_id || v.unit, '', v.unit, 'Học phần', 3, '', '', false, false, v.status, 1
		FROM (VALUES ('9101', 'CT1', 'PASSED'), ('9101', 'CT2', 'FAILED'), ('9102', 'CT1', 'PASSED')) v(sid, unit, status)
		JOIN students s ON s.student_id = v.sid`, year, term2)

	// The same term of the previous academic year is the comparison term.
	exec(`INSERT INTO academic_years (code) VALUES ('2040-2041') ON CONFLICT (code) DO NOTHING`)
	exec(`INSERT INTO academic_terms (academic_year_id, code) SELECT id, 'HK02' FROM academic_years WHERE code = '2040-2041' ON CONFLICT (academic_year_id, code) DO NOTHING`)
	exec(`UPDATE academic_terms SET scores_finalized_at = now() WHERE academic_year_id IN (SELECT id FROM academic_years WHERE code = '2040-2041')`)
	var previousYear, previousTerm int64
	scan(`SELECT y.id, t.id FROM academic_years y JOIN academic_terms t ON t.academic_year_id = y.id AND t.code = 'HK02' WHERE y.code = '2040-2041'`, &previousYear, &previousTerm)
	exec(result, "9101", previousYear, previousTerm, 2.5, 2.5, 10)

	// The summer term HK03 is neither a trend point nor a dashboard term (SPEC 14 §2).
	exec(`INSERT INTO academic_terms (academic_year_id, code) SELECT id, 'HK03' FROM academic_years WHERE code = '2040-2041' ON CONFLICT (academic_year_id, code) DO NOTHING`)
	var summerTerm int64
	scan(`SELECT t.id FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id WHERE y.code = '2040-2041' AND t.code = 'HK03'`, &summerTerm)
	wide, err := s.Dashboard(ctx, DashboardParams{AcademicTermID: term2, Terms: 3})
	if err != nil {
		t.Fatal(err)
	}
	if len(wide.Trends) != 3 || wide.Trends[0].AcademicTermID != previousTerm {
		t.Errorf("trends over HK03 = %+v", wide.Trends)
	}
	if _, err := s.Dashboard(ctx, DashboardParams{AcademicTermID: summerTerm}); !errors.Is(err, ErrInvalid) {
		t.Errorf("dashboard of HK03: err = %v", err)
	}
	if _, err := s.DashboardProgress(ctx, DashboardParams{AcademicTermID: summerTerm}); !errors.Is(err, ErrInvalid) {
		t.Errorf("progress of HK03: err = %v", err)
	}

	dashboard, err := s.Dashboard(ctx, DashboardParams{AcademicTermID: term2, Terms: 2})
	if err != nil {
		t.Fatal(err)
	}
	if dashboard.AcademicYearID != year || len(dashboard.Trends) != 2 || dashboard.Trends[0].AcademicTermID != term1 || dashboard.Trends[1].AcademicTermID != term2 {
		t.Fatalf("trends = %+v", dashboard.Trends)
	}
	first, last := dashboard.Trends[0], dashboard.Trends[1]
	if first.Students != 2 || first.WithTermResult != 1 || *first.AverageTermGPA4 != 3 || *first.AverageCumulativeGPA4 != 3 || first.AverageConductScore != nil {
		t.Errorf("HK01 = %+v", first)
	}
	if last.Students != 2 || last.WithTermResult != 2 || *last.AverageTermGPA4 != 2.75 || *last.AverageCumulativeGPA4 != 3.05 || last.WithConductScore != 1 || *last.AverageConductScore != 82 || last.WarningRun {
		t.Errorf("HK02 = %+v", last)
	}
	snap := dashboard.Snapshot
	if snap.Enrollment.Active.Students != last.Students || snap.Academic.WithResult != last.WithTermResult || *snap.Academic.AverageTermGPA4 != *last.AverageTermGPA4 ||
		*snap.Academic.AverageCumulativeGPA4 != *last.AverageCumulativeGPA4 || *snap.Conduct.AverageScore != *last.AverageConductScore {
		t.Errorf("snapshot disagrees with its trend point: %+v", snap)
	}
	// A finalized term is its own result term.
	if r := dashboard.ResultTerm; r == nil || r.AcademicTermID != term2 || r.AcademicYearID != year || dashboard.Results == nil || dashboard.Results.AcademicTermID != term2 {
		t.Errorf("result term = %+v", dashboard.ResultTerm)
	}
	band := func(buckets []StatisticsBucket, key string) int {
		for _, b := range buckets {
			if b.Key == key {
				return b.Students
			}
		}
		return -1
	}
	if a := snap.Academic; band(a.TermGPABands, "AVERAGE") != 1 || band(a.TermGPABands, "GOOD") != 1 || band(a.CumulativeGPABands, "EXCELLENT") != 1 ||
		band(a.CreditBands, "Y2") != 1 || band(a.CreditBands, "Y4") != 1 || band(a.CreditBands, "Y1") != 0 {
		t.Errorf("bands = %+v", a)
	}

	// The program and class filters apply to the snapshot and the trends alike.
	program, err := s.Dashboard(ctx, DashboardParams{AcademicTermID: term2, Terms: 2, ProgramCode: "CQ24CT"})
	if err != nil {
		t.Fatal(err)
	}
	if p := program.Trends[1]; p.Students != 1 || *p.AverageTermGPA4 != 3.5 || program.Snapshot.Enrollment.Total.Students != 1 || program.Snapshot.ProgramCode != "CQ24CT" || program.Trends[0].Students != 1 || program.Trends[0].WithTermResult != 0 {
		t.Errorf("program = %+v, trends %+v", program.Snapshot.Enrollment, program.Trends)
	}
	class, err := s.Dashboard(ctx, DashboardParams{AcademicTermID: term2, Terms: 2, StudentClassID: classA})
	if err != nil {
		t.Fatal(err)
	}
	if p := class.Trends[1]; p.Students != 1 || *p.AverageTermGPA4 != 2 || class.Snapshot.Enrollment.Total.Students != 2 || class.Snapshot.Enrollment.Active.Students != 1 {
		t.Errorf("class = %+v, trends %+v", class.Snapshot.Enrollment, class.Trends)
	}

	// A term not finalized reads its results from the latest finalized main term before it.
	exec(`INSERT INTO academic_years (code) VALUES ('2042-2043') ON CONFLICT (code) DO NOTHING`)
	exec(`INSERT INTO academic_terms (academic_year_id, code) SELECT id, 'HK01' FROM academic_years WHERE code = '2042-2043' ON CONFLICT (academic_year_id, code) DO NOTHING`)
	var openTerm int64
	scan(`SELECT t.id FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id WHERE y.code = '2042-2043' AND t.code = 'HK01'`, &openTerm)
	open, err := s.Dashboard(ctx, DashboardParams{AcademicTermID: openTerm, Terms: 2})
	if err != nil {
		t.Fatal(err)
	}
	if r := open.ResultTerm; open.Snapshot.ScoresFinalized || r == nil || r.AcademicTermID != term2 || r.YearStudy != "2041-2042" || r.TermCode != "HK02" ||
		open.Results == nil || open.Results.Academic.WithResult != 2 || *open.Results.Academic.AverageTermGPA4 != 2.75 || open.Snapshot.Academic.WithResult != 0 {
		t.Errorf("open term result = %+v", open.ResultTerm)
	}
	if open.WarningTerm != nil {
		t.Errorf("warning term without any run = %+v", open.WarningTerm)
	}

	// Warnings come from the term being viewed once it has a run, an early screening included (SPEC 14 §4.8).
	run := func(termID, yearID int64, finalized bool) (id int64) {
		t.Helper()
		if err := pool.QueryRow(ctx, `INSERT INTO academic_warning_runs (academic_year_id, academic_term_id, criteria_set_id, criteria_snapshot, student_count, level_counts, created_by, scores_finalized)
			SELECT $1, $2, id, '{}', 1, '{0,0,0,0,1}', 1, $3 FROM academic_warning_criteria_sets ORDER BY id LIMIT 1 RETURNING id`, yearID, termID, finalized).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	var openYear int64
	scan(`SELECT id FROM academic_years WHERE code = '2042-2043'`, &openYear)
	run(openTerm, openYear, false)
	evaluatedRun := run(term1, year, true)
	exec(`INSERT INTO academic_warning_assessments (student_id, academic_year_id, academic_term_id, run_id, student_class_id, level, score, at_risk_count, evidence, has_official_warning)
		SELECT id, $1, $2, $3, student_class_id, 4, 1, 1, '[{"criterion_type":"TERM_GPA","level":4}]', false FROM students WHERE student_id = '9101'`, year, term1, evaluatedRun)
	early, err := s.Dashboard(ctx, DashboardParams{AcademicTermID: openTerm, Terms: 2})
	if err != nil {
		t.Fatal(err)
	}
	if w := early.WarningTerm; w == nil || w.AcademicTermID != openTerm || early.Warnings == nil || early.Warnings.AcademicTermID != openTerm ||
		early.Warnings.Warning.Run == nil || early.Warnings.Warning.Run.ScoresFinalized || early.ResultTerm.AcademicTermID != term2 {
		t.Fatalf("early warning term = %+v, result term = %+v", early.WarningTerm, early.ResultTerm)
	}
	// A finalized term without a run of its own has no warnings, even when an earlier term has one.
	if noRun, err := s.Dashboard(ctx, DashboardParams{AcademicTermID: term2, Terms: 2}); err != nil || noRun.WarningTerm != nil || noRun.Warnings != nil {
		t.Fatalf("term without run = %+v %v", noRun.WarningTerm, err)
	}
	evaluated, err := s.Dashboard(ctx, DashboardParams{AcademicTermID: term1, Terms: 2})
	if err != nil {
		t.Fatal(err)
	}
	if w := evaluated.WarningTerm; w == nil || w.AcademicTermID != term1 || evaluated.Warnings == nil || !evaluated.Warnings.Warning.Run.ScoresFinalized {
		t.Fatalf("warning term = %+v", evaluated.WarningTerm)
	}
	for _, b := range evaluated.Warnings.Warning.Levels {
		if b.Key == "4" && b.Students != 1 {
			t.Errorf("violated in warning term = %+v", b)
		}
	}

	progress, err := s.DashboardProgress(ctx, DashboardParams{AcademicTermID: term2})
	if err != nil {
		t.Fatal(err)
	}
	// Both active students registered without a plan; the student on leave is not counted.
	if p := progress.Plan; !p.TermHasData || p.Checked != 2 || p.Short != 0 || p.Counts[ProgressUndetermined] != 2 || p.Counts[ProgressInactive] != 0 || progress.Reasons != (DashboardRegistrationReasons{}) {
		t.Errorf("plan = %+v, reasons %+v", p, progress.Reasons)
	}
	programProgress, err := s.DashboardProgress(ctx, DashboardParams{AcademicTermID: term2, ProgramCode: "CQ23CT-PM"})
	if err != nil || programProgress.Plan.Checked != 1 || programProgress.Plan.Counts[ProgressUndetermined] != 1 {
		t.Errorf("program progress = %+v, %v", programProgress, err)
	}

	// SPEC 15: the class reads its result term and its warning term, both the term being viewed.
	termRun := run(term2, year, true)
	exec(`INSERT INTO academic_warning_assessments (student_id, academic_year_id, academic_term_id, run_id, student_class_id, level, score, at_risk_count, evidence, has_official_warning)
		SELECT id, $1, $2, $3, student_class_id, 4, 1, 1, '[{"criterion_type":"TERM_GPA","level":4}]', false FROM students WHERE student_id = '9101'`, year, term2, termRun)
	classBoard, err := s.ClassDashboard(ctx, ClassDashboardParams{StudentClassID: classA, AcademicTermID: term2, Terms: 2})
	if err != nil {
		t.Fatal(err)
	}
	if classBoard.AcademicYearID != year || classBoard.Snapshot.Enrollment.Total.Students != 2 || classBoard.Snapshot.Enrollment.Active.Students != 1 || len(classBoard.Students) != 1 ||
		classBoard.ResultTerm == nil || classBoard.ResultTerm.AcademicTermID != term2 || classBoard.WarningTerm == nil || classBoard.WarningTerm.AcademicTermID != term2 ||
		len(classBoard.Trends) != 2 || classBoard.Trends[1].Students != 1 || classBoard.Plan.Checked != 1 {
		t.Fatalf("class dashboard = %+v", classBoard)
	}
	if st := classBoard.Students[0]; st.StudentID != "9101" || st.Tier != TierUrgent || reasonKeys(st) != "WARNING UNFINISHED" || st.Reasons[1].Detail != "1 học phần, 3 TC" ||
		*st.CumulativeGPA4 != 2.5 || *st.CumulativeCredits != 40 || *st.WarningLevel != 4 {
		t.Errorf("class student = %+v", st)
	}
	if _, err := s.ClassDashboard(ctx, ClassDashboardParams{AcademicTermID: term2}); err == nil {
		t.Error("class dashboard without class must fail")
	}

	exec(`INSERT INTO admin_accounts (id, username, password_hash) VALUES (2, 'gv', 'x')`)
	exec(`INSERT INTO account_roles (account_id, role) VALUES (2, 'ADVISOR')`)
	exec(`INSERT INTO advisor_assignments (account_id, student_class_id, academic_year_id, created_by) VALUES (2, $1, $2, 1)`, classB, year)
	advisor := auth.WithActor(ctx, auth.Actor{AdminID: 2, Roles: []auth.Role{auth.RoleAdvisor}})
	scoped, err := s.Dashboard(advisor, DashboardParams{AcademicTermID: term2, Terms: 2})
	if err != nil {
		t.Fatal(err)
	}
	if p := scoped.Trends[1]; p.Students != 1 || p.WithTermResult != 1 || *p.AverageTermGPA4 != 3.5 || scoped.Snapshot.Enrollment.Total.Students != 1 {
		t.Errorf("advisor HK02 = %+v, snapshot total %d", p, scoped.Snapshot.Enrollment.Total.Students)
	}
	scopedProgress, err := s.DashboardProgress(advisor, DashboardParams{AcademicTermID: term2})
	if err != nil || scopedProgress.Plan.Checked != 1 {
		t.Errorf("advisor progress = %+v, %v", scopedProgress, err)
	}
	// An advisor sees their class; a class not assigned to them is empty.
	own, err := s.ClassDashboard(advisor, ClassDashboardParams{StudentClassID: classB, AcademicTermID: term2})
	if err != nil || len(own.Students) != 1 || own.Students[0].StudentID != "9102" || own.Plan.Checked != 1 {
		t.Errorf("advisor own class = %+v, %v", own, err)
	}
	other, err := s.ClassDashboard(advisor, ClassDashboardParams{StudentClassID: classA, AcademicTermID: term2, Terms: 2})
	if err != nil || other.Snapshot.Enrollment.Total.Students != 0 || len(other.Students) != 0 || other.Plan.Checked != 0 || other.Results != nil || other.Warnings != nil || len(other.Trends) != 0 {
		t.Errorf("advisor other class = %+v, %v", other, err)
	}
	// An advisor assigned only in the open term's year still reads the history of the class: the
	// result term of the previous year and its trends (SPEC 15 §3).
	exec(`INSERT INTO admin_accounts (id, username, password_hash) VALUES (3, 'gv2', 'x')`)
	exec(`INSERT INTO account_roles (account_id, role) VALUES (3, 'ADVISOR')`)
	exec(`INSERT INTO advisor_assignments (account_id, student_class_id, academic_year_id, created_by) VALUES (3, $1, $2, 1)`, classB, openYear)
	newAdvisor := auth.WithActor(ctx, auth.Actor{AdminID: 3, Roles: []auth.Role{auth.RoleAdvisor}})
	history, err := s.ClassDashboard(newAdvisor, ClassDashboardParams{StudentClassID: classB, AcademicTermID: openTerm, Terms: 2})
	if err != nil {
		t.Fatal(err)
	}
	if history.ResultTerm == nil || history.ResultTerm.AcademicTermID != term2 || history.Results == nil || history.Results.Academic.WithResult != 1 ||
		len(history.Students) != 1 || *history.Students[0].CumulativeGPA4 != 3.6 || history.Trends[0].Students != 1 || *history.Trends[0].AverageTermGPA4 != 3.5 {
		t.Errorf("advisor history = %+v, students %+v, trends %+v", history.ResultTerm, history.Students, history.Trends)
	}
	// An assignment naming the earlier year reads the class in a later year too.
	later, err := s.ClassDashboard(advisor, ClassDashboardParams{StudentClassID: classB, AcademicTermID: openTerm, Terms: 2})
	if err != nil || len(later.Students) != 1 {
		t.Errorf("advisor later year = %+v, %v", later, err)
	}
}
