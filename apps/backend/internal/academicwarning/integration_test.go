package academicwarning

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5/pgxpool"
)

func warningTestPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("ACADEMIC_WARNINGS_TEST_DSN")
	if dsn == "" {
		t.Skip("set ACADEMIC_WARNINGS_TEST_DSN to run against academic360_warnings_verify")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	var name string
	if err = pool.QueryRow(ctx, "SELECT current_database()").Scan(&name); err != nil || name != "academic360_warnings_verify" {
		t.Fatalf("unsafe test database %q: %v", name, err)
	}
	// This database is dedicated to this suite and may be reset; the default set is seeded with the
	// catalog defaults, which migration 00033 gives the regulation set.
	seed := []string{}
	for i, c := range CriterionTypes {
		seed = append(seed, fmt.Sprintf("((SELECT id FROM academic_warning_criteria_sets), '%s', '%s', true, %d)", c.Type, c.DefaultParams, i+1))
	}
	if _, err = pool.Exec(ctx, `TRUNCATE academic_warning_criteria_sets, academic_warning_criteria, academic_warning_assessments, academic_warning_runs, student_decisions,
 student_term_results, student_course_registrations, students, student_classes, cohorts, academic_terms, academic_years, audit_events, admin_accounts RESTART IDENTITY CASCADE;
 INSERT INTO academic_warning_criteria_sets (code, name, is_default) VALUES ('QC-08-2021', 'Cảnh báo kết quả học tập theo quy chế', true);
 INSERT INTO academic_warning_criteria (criteria_set_id, criterion_type, params, is_enabled, sort_order) VALUES `+strings.Join(seed, ", ")+`;
 INSERT INTO admin_accounts(id, username, password_hash) VALUES (1, 'test', 'test');
 INSERT INTO cohorts (code, name) VALUES ('DHCQ2024', 'Khóa 48'), ('DHCQ2023', 'Khóa 47');
 INSERT INTO student_classes (code, name, cohort_id) SELECT CASE code WHEN 'DHCQ2024' THEN 'CTK48A' ELSE 'CTK47A' END, code, id FROM cohorts;
 INSERT INTO academic_years (code) VALUES ('2024-2025');
 INSERT INTO academic_terms (academic_year_id, code, scores_finalized_at) SELECT id, c, now() FROM academic_years, unnest(ARRAY['HK01','HK02','HK03']) c;
 INSERT INTO students (student_id, student_class_id, overview_data) SELECT s, (SELECT id FROM student_classes WHERE code = CASE s WHEN 'E' THEN 'CTK47A' ELSE 'CTK48A' END), jsonb_build_object('StudentNameWithoutID', 'SV ' || s)
 FROM unnest(ARRAY['A','B','C','D','E']) s;`); err != nil {
		t.Fatal(err)
	}
	return pool
}

func TestRunEvaluatesTermAndKeepsSnapshot(t *testing.T) {
	ctx := context.Background()
	pool := warningTestPool(t)
	service := NewService(pool).WithActivities(fixedActivities{})
	exec := func(sql string) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	exec(`CREATE TEMP TABLE regs(student text, term text, course text, credits numeric, status text);
 INSERT INTO regs VALUES ('A','HK01','CT1',3,'FAILED'), ('A','HK01','CT2',3,'ABSENT'), ('A','HK01','CT3',4,'PASSED'),
  ('A','HK01','CT4',2,'FAILED'), ('A','HK02','CT1D',3,'PASSED'), ('B','HK01','CT3',4,'PASSED'), ('C','HK01','CT3',4,'PASSED'),
  ('E','HK01','CT3',4,'PASSED'), ('E','HK02','CT5',3,'PASSED');
 INSERT INTO student_course_registrations (student_id, academic_year_id, academic_term_id, student_class_id, study_unit_id, schedule_study_unit_id, course_code, course_name, credits, curriculum_group_code, study_program_code, is_non_accumulating, is_civic_activity, result_status, imported_by)
 SELECT s.id, t.academic_year_id, t.id, s.student_class_id, r.student || r.term || r.course, '', r.course, r.course, r.credits, '', '', false, false, r.status, 1
 FROM regs r JOIN students s ON s.student_id = r.student JOIN academic_terms t ON t.code = r.term;
 INSERT INTO student_course_recognitions (student_id, kind, course_code, course_name, credits, curriculum_group_code, study_program_code, is_non_accumulating, letter_grade, imported_by)
 SELECT id, 'EXEMPT', 'CT4', 'CT4', 2, '', '', false, 'M', 1 FROM students WHERE student_id = 'A';
 INSERT INTO student_term_results (student_id, academic_year_id, academic_term_id, student_class_id, term_gpa_4, cumulative_gpa_4, cumulative_passed_credits, imported_by)
 SELECT s.id, t.academic_year_id, t.id, s.student_class_id, 0.5, 1.3, 7, 1 FROM students s, academic_terms t WHERE s.student_id = 'A' AND t.code = 'HK02';
 INSERT INTO student_decisions (student_id, decision_number, academic_year_id, academic_term_id, year_study, term_id, decision_type_id, sign_date, source_update_date, source_data, imported_by)
 SELECT s.id, s.student_id || '/QD', t.academic_year_id, t.id, '2024-2025', t.code, 1, '2025-06-01', '2025-06-01',
  jsonb_build_object('FullText', CASE s.student_id WHEN 'A' THEN 'Cảnh báo học vụ(HK 2, 2024-2025)' ELSE 'Tạm dừng học' END), 1
 FROM students s JOIN academic_terms t ON t.code = CASE s.student_id WHEN 'A' THEN 'HK03' ELSE 'HK02' END WHERE s.student_id IN ('A','C');`)
	var hk02, hk03 int64
	if err := pool.QueryRow(ctx, "SELECT (SELECT id FROM academic_terms WHERE code='HK02'), (SELECT id FROM academic_terms WHERE code='HK03')").Scan(&hk02, &hk03); err != nil {
		t.Fatal(err)
	}
	// A term without any registration data has nobody in scope, not everyone "not registered".
	if empty, err := service.CreateRun(ctx, hk03, 0, RunScope{}, CopyRequest{}, "", 1); err != nil || empty.StudentCount != 0 {
		t.Fatalf("empty term: %+v %v", empty, err)
	}
	run, err := service.CreateRun(ctx, hk02, 0, RunScope{}, CopyRequest{}, "req-1", 1)
	if err != nil {
		t.Fatal(err)
	}
	// D never registered and is out of scope; C did not register: its decision is only compared after the run.
	// A's warning decision was issued in HK03 and names HK02, the evaluated term (CBHT-13).
	if run.StudentCount != 4 || !slices.Equal(run.LevelCounts, []int32{1, 0, 0, 0, 3}) || len(run.CohortCodes) != 0 || run.CriteriaSetCode != "QC-08-2021" || len(run.Criteria.Criteria) != 5 {
		t.Fatalf("run: %+v", run)
	}
	page, err := service.ListResults(ctx, hk02, ResultFilter{Page: 1, PageSize: 20})
	if err != nil {
		t.Fatal(err)
	}
	byStudent := map[string]ResultItem{}
	for _, item := range page.Items {
		byStudent[item.StudentID] = item
	}
	evidence := func(item ResultItem, criterion string) Evidence {
		var list []Evidence
		if err := json.Unmarshal(item.Evidence, &list); err != nil {
			t.Fatal(err)
		}
		for _, e := range list {
			if e.Type == criterion {
				return e
			}
		}
		t.Fatalf("missing %s", criterion)
		return Evidence{}
	}
	levelOf := func(item ResultItem) int16 {
		if item.Level == nil {
			return -1
		}
		return *item.Level
	}
	a, b, c := byStudent["A"], byStudent["B"], byStudent["C"]
	// A: term GPA 0.5 violates; cumulative 1.3 with 7 credits is year 1 (threshold 1.2) at risk.
	if levelOf(a) != 4 || a.AtRiskCount != 2 || !a.HasOfficialWarning || a.StudentName != "SV A" || a.ClassCode != "CTK48A" || evidence(a, TermGPA).Status != StatusViolated || *evidence(a, CumulativeGPAByYear).Level != 3 {
		t.Fatalf("A: %+v", a)
	}
	// A's score is its term GPA one: 0.5 below the threshold 1 sits halfway from 0.8 to 1.
	if a.Score == nil || *a.Score < 0.8999 || *a.Score > 0.9001 || byStudent["E"].Score == nil || *byStudent["E"].Score != 0 {
		t.Fatalf("scores: %v %v", a.Score, byStudent["E"].Score)
	}
	// CBHT-06: CT1 was retaken as CT1D and passed, and CT4 is exempt, so only CT2 remains outstanding.
	if e := evidence(a, OutstandingFailedCredits); e.Value == nil || *e.Value != 3 || len(e.Courses) != 2 || !slices.Contains(e.Courses, DebtCourse{"CT4", "CT4", 2, DebtRecognized, "Miễn CT4."}) {
		t.Fatalf("A outstanding: %+v", e)
	}
	if levelOf(b) != 4 || evidence(b, NoRegistration).Status != StatusViolated || evidence(b, TermGPA).Level != nil || levelOf(c) != 4 || evidence(c, NoRegistration).Status != StatusViolated || levelOf(byStudent["E"]) != 0 {
		t.Fatalf("B/C/E: %+v %+v %+v", b, c, byStudent["E"])
	}
	if page.LevelCounts != [5]int64{1, 0, 0, 0, 3} || page.Unleveled != 0 {
		t.Fatalf("level counts: %v %d", page.LevelCounts, page.Unleveled)
	}
	filtered, err := service.ListResults(ctx, hk02, ResultFilter{Level: "4", Search: "a", Page: 1, PageSize: 20})
	if err != nil || filtered.Pagination.TotalCount != 1 || filtered.Items[0].StudentID != "A" {
		t.Fatalf("filtered: %+v %v", filtered, err)
	}
	if _, err = service.ListResults(ctx, hk02, ResultFilter{Level: "5", Page: 1, PageSize: 20}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("level 5: %v", err)
	}
	// E is at the safe level, so no review is waiting for that student.
	pending, err := service.ListResults(ctx, hk02, ResultFilter{ReviewStatus: "PENDING", Page: 1, PageSize: 20})
	if err != nil || pending.Pagination.TotalCount != 3 || len(pending.Items) != 3 {
		t.Fatalf("pending: %+v %v", pending, err)
	}
	// The list can be narrowed to one criterion, at any level or at one. The level asked for is the
	// criterion's own: A is at Vi phạm overall, and at Nguy cơ by the cumulative GPA.
	for criterion, want := range map[string][]string{
		TermGPA: {"A"}, TermGPA + ":4": {"A"}, TermGPA + ":3": {}, CumulativeGPAByYear + ":3": {"A"}, NoRegistration: {"B", "C"},
	} {
		got, listErr := service.ListResults(ctx, hk02, ResultFilter{Criterion: criterion, Page: 1, PageSize: 20})
		ids := []string{}
		for _, item := range got.Items {
			ids = append(ids, item.StudentID)
		}
		slices.Sort(ids)
		if listErr != nil || !slices.Equal(ids, want) || got.Pagination.TotalCount != int64(len(want)) {
			t.Fatalf("criterion %s: %v of %d, want %v (%v)", criterion, ids, got.Pagination.TotalCount, want, listErr)
		}
	}
	for _, criterion := range []string{"UNKNOWN", TermGPA + ":0", TermGPA + ":5"} {
		if _, err = service.ListResults(ctx, hk02, ResultFilter{Criterion: criterion, Page: 1, PageSize: 20}); !errors.Is(err, ErrInvalid) {
			t.Fatalf("criterion %s: %v", criterion, err)
		}
	}

	// CBHT-04 and CBHT-12: sets used by a run cannot be deleted and edits do not touch the snapshot.
	sets, err := service.ListCriteriaSets(ctx)
	if err != nil || len(sets) != 1 {
		t.Fatalf("sets: %v %v", sets, err)
	}
	if err = service.DeleteCriteriaSet(ctx, sets[0].ID, "", 1); !errors.Is(err, ErrConflict) {
		t.Fatalf("delete default: %v", err)
	}
	input := CriteriaSetInput{Code: "TEST", Name: "Thử", Criteria: sets[0].Criteria}
	if _, err = service.SaveCriteriaSet(ctx, 0, input, "", 1); err != nil {
		t.Fatal(err)
	}
	if _, err = service.SaveCriteriaSet(ctx, 0, input, "", 1); !errors.Is(err, ErrConflict) {
		t.Fatalf("duplicate code: %v", err)
	}
	input.Code, input.Name, input.Criteria = sets[0].Code, sets[0].Name, sets[0].Criteria[:1]
	if _, err = service.SaveCriteriaSet(ctx, sets[0].ID, input, "", 1); err != nil {
		t.Fatal(err)
	}
	runs, err := service.ListRuns(ctx, hk02)
	if err != nil || len(runs) != 1 || len(runs[0].Criteria.Criteria) != 5 {
		t.Fatalf("snapshot changed: %+v %v", runs, err)
	}

	// CBHT-03: exactly one default set.
	sets, _ = service.ListCriteriaSets(ctx)
	test := sets[1]
	if _, err = service.MakeDefault(ctx, test.ID, "", 1); err != nil {
		t.Fatal(err)
	}
	var defaults int
	if err = pool.QueryRow(ctx, "SELECT count(*) FROM academic_warning_criteria_sets WHERE is_default").Scan(&defaults); err != nil || defaults != 1 {
		t.Fatalf("defaults: %d %v", defaults, err)
	}
	if err = service.DeleteCriteriaSet(ctx, sets[0].ID, "", 1); !errors.Is(err, ErrConflict) {
		t.Fatalf("delete used set: %v", err)
	}

	// CBHT-14: review with history.
	review, err := service.ReviewResult(ctx, a.ID, "CONFIRMED", "  Đã liên hệ  ", "req-2", 1)
	if err != nil || review.ReviewStatus != "CONFIRMED" || review.ReviewNote != "Đã liên hệ" || !review.ReviewedAt.Valid {
		t.Fatalf("review: %+v %v", review, err)
	}
	if _, err = service.ReviewResult(ctx, a.ID, "DONE", "", "", 1); !errors.Is(err, ErrInvalid) {
		t.Fatalf("invalid status: %v", err)
	}
	var audits int
	if err = pool.QueryRow(ctx, "SELECT count(*) FROM audit_events WHERE entity_type LIKE 'academic_warning_%'").Scan(&audits); err != nil || audits != 6 {
		t.Fatalf("audits: %d %v", audits, err)
	}

	// A run and its preview may cover only some cohorts or classes.
	var k48, k47, ctk47a int64
	if err = pool.QueryRow(ctx, "SELECT (SELECT id FROM cohorts WHERE code='DHCQ2024'), (SELECT id FROM cohorts WHERE code='DHCQ2023'), (SELECT id FROM student_classes WHERE code='CTK47A')").Scan(&k48, &k47, &ctk47a); err != nil {
		t.Fatal(err)
	}
	scoped, err := service.CreateRun(ctx, hk02, 0, RunScope{CohortIDs: []int64{k48, k48}}, CopyRequest{}, "", 1)
	if err != nil || scoped.StudentCount != 3 || len(scoped.CohortIDs) != 1 || scoped.CohortCodes[0] != "DHCQ2024" {
		t.Fatalf("scoped run: %+v %v", scoped, err)
	}
	// Results are kept per student and term: a run again updates the students of its scope and keeps their review.
	page, err = service.ListResults(ctx, hk02, ResultFilter{Page: 1, PageSize: 20})
	if err != nil || page.Pagination.TotalCount != 4 {
		t.Fatalf("results after scoped run: %+v %v", page, err)
	}
	for _, item := range page.Items {
		wantRun := scoped.ID
		if item.StudentID == "E" {
			wantRun = run.ID
		}
		if item.RunID != wantRun || item.StudentID == "A" && (item.ReviewStatus != "CONFIRMED" || item.ReviewNote != "Đã liên hệ") {
			t.Fatalf("after scoped run: %+v", item)
		}
	}
	if latest, err := db.New(pool).LatestAcademicWarningRunForTerm(ctx, hk02); err != nil || latest.ID != scoped.ID {
		t.Fatalf("latest run: %+v %v", latest, err)
	}
	if _, err = service.CreateRun(ctx, hk02, 0, RunScope{CohortIDs: []int64{k48}, StudentClassIDs: []int64{ctk47a}}, CopyRequest{}, "", 1); !errors.Is(err, ErrInvalid) {
		t.Fatalf("class outside cohort: %v", err)
	}
	if _, err = service.CreateRun(ctx, hk02, 0, RunScope{StudentClassIDs: []int64{999}}, CopyRequest{}, "", 1); !errors.Is(err, ErrInvalid) {
		t.Fatalf("unknown class: %v", err)
	}
	preview, err := service.PreviewRun(ctx, hk02, RunScope{CohortIDs: []int64{k47}, StudentClassIDs: []int64{ctk47a}}, 0)
	if err != nil || !previewIs(preview, RunPreview{ScoresFinalized: true, StudentCount: 1, RegisteredStudents: 1}) {
		t.Fatalf("preview: %+v %v", preview, err)
	}
	if preview, err = service.PreviewRun(ctx, hk02, RunScope{}, 0); err != nil || !previewIs(preview, RunPreview{ScoresFinalized: true, StudentCount: 4, RegisteredStudents: 2, TermResultStudents: 1}) {
		t.Fatalf("whole term preview: %+v %v", preview, err)
	}
	// A student of the scope no longer evaluated loses the term's result; other cohorts keep theirs.
	exec(`DELETE FROM student_course_registrations WHERE student_id = (SELECT id FROM students WHERE student_id = 'B')`)
	if again, err := service.CreateRun(ctx, hk02, 0, RunScope{CohortIDs: []int64{k48}}, CopyRequest{}, "", 1); err != nil || again.StudentCount != 2 {
		t.Fatalf("run without B: %+v %v", again, err)
	}
	page, err = service.ListResults(ctx, hk02, ResultFilter{Page: 1, PageSize: 20})
	if err != nil || page.Pagination.TotalCount != 3 || slices.ContainsFunc(page.Items, func(item ResultItem) bool { return item.StudentID == "B" }) {
		t.Fatalf("results without B: %+v %v", page, err)
	}
	runs, err = service.ListRuns(ctx, hk02)
	if err != nil || len(runs) != 3 || runs[0].CohortCodes[0] != "DHCQ2024" || len(runs[2].ClassCodes) != 0 {
		t.Fatalf("runs: %+v %v", runs, err)
	}

	// The 360 profile reads a student's terms with the source figures, within the advisor scope.
	history, err := service.StudentHistory(ctx, "A")
	if err != nil || len(history.Terms) != 1 {
		t.Fatalf("history: %+v %v", history, err)
	}
	if h := history.Terms[0]; h.TermCode != "HK02" || *h.Level != 4 || h.Score == nil || h.CriteriaSetCode != "TEST" || len(h.Evidence) != 5 || *h.CumulativeCredits != 7 || *h.YearLevel != 1 || !h.HasOfficialWarning || h.ReviewStatus != "CONFIRMED" {
		t.Fatalf("history term: %+v", h)
	}
	if len(history.Observations) != 1 || history.Observations[0].Kind != "OFFICIAL_WARNING" {
		t.Fatalf("observations: %+v", history.Observations)
	}
	exec(`INSERT INTO admin_accounts(id, username, password_hash) VALUES (2, 'advisor', 'x')`)
	advisor := auth.WithActor(ctx, auth.Actor{AdminID: 2, Roles: []auth.Role{auth.RoleAdvisor}})
	if hidden, err := service.StudentHistory(advisor, "A"); err != nil || len(hidden.Terms) != 0 {
		t.Fatalf("outside scope: %+v %v", hidden, err)
	}
	exec(`INSERT INTO advisor_assignments (account_id, student_class_id, academic_year_id, created_by)
 SELECT 2, id, (SELECT id FROM academic_years), 1 FROM student_classes WHERE code = 'CTK48A'`)
	if visible, err := service.StudentHistory(advisor, "A"); err != nil || len(visible.Terms) != 1 {
		t.Fatalf("in scope: %+v %v", visible, err)
	}

	// An early run on a term not finalized evaluates outstanding credits and registration only.
	exec(`UPDATE academic_terms SET scores_finalized_at = NULL WHERE code = 'HK02'`)
	if preview, err := service.PreviewRun(ctx, hk02, RunScope{}, 0); err != nil || preview.ScoresFinalized || preview.TermResultStudents != 0 {
		t.Fatalf("early preview: %+v %v", preview, err)
	}
	early, err := service.CreateRun(ctx, hk02, 0, RunScope{}, CopyRequest{}, "", 1)
	if err != nil || early.ScoresFinalized || early.StudentCount != 3 {
		t.Fatalf("early run: %+v %v", early, err)
	}
	page, err = service.ListResults(ctx, hk02, ResultFilter{Search: "SV A", Page: 1, PageSize: 20})
	if err != nil || len(page.Items) != 1 || page.Items[0].ScoresFinalized {
		t.Fatalf("early results: %+v %v", page, err)
	}
	a = page.Items[0]
	// A's term GPA 0.5 waits for the finalization; 3 outstanding credits are level 1.
	if e := evidence(a, TermGPA); e.Status != StatusPendingScores || e.Level != nil || levelOf(a) != 1 || *evidence(a, OutstandingFailedCredits).Level != 1 {
		t.Fatalf("early A: %+v", a)
	}
	if history, err = service.StudentHistory(ctx, "A"); err != nil || history.Terms[0].ScoresFinalized || history.Terms[0].CumulativeGPA4 != nil {
		t.Fatalf("early history: %+v %v", history, err)
	}
}

// previewIs compares the counts of a preview of a finalized term, which has no copy sources.
func previewIs(got, want RunPreview) bool {
	return len(got.CopySources) == 0 && got.ScoresFinalized == want.ScoresFinalized && got.StudentCount == want.StudentCount &&
		got.RegisteredStudents == want.RegisteredStudents && got.PendingStudents == want.PendingStudents && got.TermResultStudents == want.TermResultStudents && got.CopySourceStudents == want.CopySourceStudents
}

// An early run copies the chosen score criteria from the stored results of an earlier finalized
// term, linked to them, and evaluates the other criteria on its own term (SPEC 09 §5.1).
func TestRunCopiesScoreCriteria(t *testing.T) {
	ctx := context.Background()
	pool := warningTestPool(t)
	service := NewService(pool).WithActivities(fixedActivities{})
	exec := func(sql string) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	// A failed CT2 in HK01 with a low GPA; B did well; C starts in HK02 and has no HK01 result.
	exec(`CREATE TEMP TABLE regs(student text, term text, course text, credits numeric, status text);
 INSERT INTO regs VALUES ('A','HK01','CT1',3,'PASSED'), ('A','HK01','CT2',3,'FAILED'), ('B','HK01','CT1',3,'PASSED'),
  ('A','HK02','CT3',3,'PENDING'), ('B','HK02','CT3',3,'PENDING'), ('C','HK02','CT3',3,'PENDING');
 INSERT INTO student_course_registrations (student_id, academic_year_id, academic_term_id, student_class_id, study_unit_id, schedule_study_unit_id, course_code, course_name, credits, curriculum_group_code, study_program_code, is_non_accumulating, is_civic_activity, result_status, imported_by)
 SELECT s.id, t.academic_year_id, t.id, s.student_class_id, r.student || r.term || r.course, '', r.course, r.course, r.credits, '', '', false, false, r.status, 1
 FROM regs r JOIN students s ON s.student_id = r.student JOIN academic_terms t ON t.code = r.term;
 INSERT INTO student_term_results (student_id, academic_year_id, academic_term_id, student_class_id, term_gpa_4, cumulative_gpa_4, cumulative_passed_credits, imported_by)
 SELECT s.id, t.academic_year_id, t.id, s.student_class_id, CASE s.student_id WHEN 'A' THEN 0.9 ELSE 3.5 END, CASE s.student_id WHEN 'A' THEN 1.1 ELSE 3.5 END, 3, 1
 FROM students s, academic_terms t WHERE s.student_id IN ('A','B') AND t.code = 'HK01';
 UPDATE academic_terms SET scores_finalized_at = NULL WHERE code = 'HK02';`)
	var hk01, hk02, hk03 int64
	if err := pool.QueryRow(ctx, "SELECT (SELECT id FROM academic_terms WHERE code='HK01'), (SELECT id FROM academic_terms WHERE code='HK02'), (SELECT id FROM academic_terms WHERE code='HK03')").Scan(&hk01, &hk02, &hk03); err != nil {
		t.Fatal(err)
	}
	copyGPA := CopyRequest{SourceTermID: hk01, Criteria: []string{CumulativeGPAByYear, TermGPA, TermGPA}}
	rejected := func(label string, termID int64, req CopyRequest) {
		t.Helper()
		if _, err := service.CreateRun(ctx, termID, 0, RunScope{}, req, "", 1); !errors.Is(err, ErrInvalid) {
			t.Fatalf("%s: %v", label, err)
		}
	}
	// HK01 has no result evaluated on finalized scores yet (CBHT-25).
	rejected("source without results", hk02, copyGPA)
	if _, err := service.CreateRun(ctx, hk01, 0, RunScope{}, CopyRequest{}, "", 1); err != nil {
		t.Fatal(err)
	}
	rejected("no criteria", hk02, CopyRequest{SourceTermID: hk01})
	rejected("no source", hk02, CopyRequest{Criteria: []string{TermGPA}})
	rejected("criterion not copyable", hk02, CopyRequest{SourceTermID: hk01, Criteria: []string{NoRegistration}})
	rejected("source after target", hk02, CopyRequest{SourceTermID: hk03, Criteria: []string{TermGPA}})
	rejected("target finalized", hk03, CopyRequest{SourceTermID: hk01, Criteria: []string{TermGPA}})
	exec(`UPDATE academic_warning_criteria SET is_enabled = false WHERE criterion_type = 'TERM_GPA'`)
	rejected("criterion disabled", hk02, copyGPA)
	exec(`UPDATE academic_warning_criteria SET is_enabled = true; UPDATE academic_terms SET scores_finalized_at = NULL WHERE code = 'HK01'`)
	rejected("source not finalized", hk02, copyGPA)
	exec(`UPDATE academic_terms SET scores_finalized_at = now() WHERE code = 'HK01'`)
	if runs, err := service.ListRuns(ctx, hk02); err != nil || len(runs) != 0 {
		t.Fatalf("rejected runs were stored: %+v %v", runs, err)
	}

	// The preview of the early term lists HK01, not the later HK03, and counts A and B (CBHT-26).
	preview, err := service.PreviewRun(ctx, hk02, RunScope{}, hk01)
	if err != nil || preview.StudentCount != 3 || preview.CopySourceStudents != 2 || len(preview.CopySources) != 1 || preview.CopySources[0].AcademicTermID != hk01 || preview.CopySources[0].StudentCount != 2 {
		t.Fatalf("preview: %+v %v", preview, err)
	}
	if finalized, err := service.PreviewRun(ctx, hk01, RunScope{}, 0); err != nil || len(finalized.CopySources) != 0 {
		t.Fatalf("finalized preview: %+v %v", finalized, err)
	}

	run, err := service.CreateRun(ctx, hk02, 0, RunScope{}, copyGPA, "", 1)
	if err != nil || run.ScoresFinalized || run.CopySource == nil || run.CopySource.AcademicTermID != hk01 || !slices.Equal(run.CopySource.Criteria, []string{TermGPA, CumulativeGPAByYear}) {
		t.Fatalf("run: %+v %v", run, err)
	}
	if runs, err := service.ListRuns(ctx, hk02); err != nil || len(runs) != 1 || runs[0].CopySource == nil || runs[0].CopySource.TermCode != "HK01" || runs[0].CopySource.YearCode != "2024-2025" {
		t.Fatalf("listed run: %+v %v", runs, err)
	}
	page, err := service.ListResults(ctx, hk02, ResultFilter{Page: 1, PageSize: 20})
	if err != nil || len(page.Items) != 3 {
		t.Fatalf("results: %+v %v", page, err)
	}
	evidence := map[string]map[string]Evidence{}
	levels := map[string]*int16{}
	for _, item := range page.Items {
		var list []Evidence
		if err := json.Unmarshal(item.Evidence, &list); err != nil {
			t.Fatal(err)
		}
		evidence[item.StudentID] = map[string]Evidence{}
		for _, e := range list {
			evidence[item.StudentID][e.Type] = e
		}
		levels[item.StudentID] = item.Level
	}
	// A's first term GPA 0.9 is level 3 and its cumulative 1.1 at year 1 is level 4, as stored for HK01 (CBHT-23).
	a := evidence["A"]
	gpa, cumulative := a[TermGPA], a[CumulativeGPAByYear]
	if gpa.Level == nil || *gpa.Level != 3 || gpa.CopiedFrom == nil || gpa.CopiedFrom.AcademicTermID != hk01 || gpa.CopiedFrom.AssessmentID == nil || gpa.CopiedFrom.RunID == nil {
		t.Fatalf("A term GPA: %+v", gpa)
	}
	if cumulative.Level == nil || *cumulative.Level != 4 || cumulative.Value == nil || *cumulative.Value != 1.1 || cumulative.CopiedFrom == nil {
		t.Fatalf("A cumulative: %+v", cumulative)
	}
	if e := a[TermFailedCreditRatio]; e.Status != StatusPendingScores || e.CopiedFrom != nil {
		t.Fatalf("A failed ratio not copied: %+v", e)
	}
	if e := a[OutstandingFailedCredits]; e.Level == nil || *e.Level != 1 || e.CopiedFrom != nil {
		t.Fatalf("A debt on the term: %+v", e)
	}
	if levels["A"] == nil || *levels["A"] != 4 || levels["B"] == nil || *levels["B"] != 0 {
		t.Fatalf("levels: A %v, B %v", levels["A"], levels["B"])
	}
	// C has no HK01 result: the copied criteria have no data, linked to the term only (CBHT-24).
	if e := evidence["C"][TermGPA]; e.Status != StatusNoData || e.Level != nil || e.CopiedFrom == nil || e.CopiedFrom.AssessmentID != nil {
		t.Fatalf("C: %+v", e)
	}
	// Outstanding credits may be copied too, with the failed courses of the source result.
	if _, err = service.CreateRun(ctx, hk02, 0, RunScope{}, CopyRequest{SourceTermID: hk01, Criteria: []string{OutstandingFailedCredits}}, "", 1); err != nil {
		t.Fatal(err)
	}
	page, err = service.ListResults(ctx, hk02, ResultFilter{Search: "SV A", Page: 1, PageSize: 20})
	if err != nil || len(page.Items) != 1 {
		t.Fatalf("debt copy results: %+v %v", page, err)
	}
	var copiedDebt []Evidence
	if err = json.Unmarshal(page.Items[0].Evidence, &copiedDebt); err != nil {
		t.Fatal(err)
	}
	for _, e := range copiedDebt {
		switch e.Type {
		case OutstandingFailedCredits:
			if e.CopiedFrom == nil || e.CopiedFrom.AssessmentID == nil || e.Level == nil || *e.Level != 1 || len(e.Courses) != 1 || e.Courses[0].Code != "CT2" {
				t.Fatalf("copied debt: %+v", e)
			}
		case TermGPA:
			if e.Status != StatusPendingScores || e.CopiedFrom != nil {
				t.Fatalf("term GPA not copied: %+v", e)
			}
		}
	}
	// Running the term again without copying puts the score criteria back to pending.
	if _, err = service.CreateRun(ctx, hk02, 0, RunScope{}, CopyRequest{}, "", 1); err != nil {
		t.Fatal(err)
	}
	if runs, err := service.ListRuns(ctx, hk02); err != nil || runs[0].CopySource != nil {
		t.Fatalf("plain run: %+v %v", runs, err)
	}
}

// Warning decisions name the evaluated term in several ways; a later "Cứu xét" term is not it (SPEC 09 §4.6).
func TestDecisionTerm(t *testing.T) {
	pool := warningTestPool(t)
	for text, want := range map[string]string{
		"Cảnh báo học vụ(HK I, 2022-2023)":                           "1 2022-2023",
		"Cảnh báo học vụ(HK 1, 2022-2023)":                           "1 2022-2023",
		"Cảnh báo học vụ(HK 2, 2022-2023)":                           "2 2022-2023",
		"Cảnh báo học vụ(HK1, NH 2023-2024)":                         "1 2023-2024",
		"Cảnh báo học vụ(HK 2, 2024-2025 - Cứu xét HKI, 2025-2026)":  "2 2024-2025",
		"Cảnh báo học vụ(Cứu xét HK2, 2025-2026)":                    "2 2025-2026",
		"Cảnh báo học vụ(HK1, 2025-2026)":                            "1 2025-2026",
		"Cảnh báo học vụ(HK II, 2025-2026 (Cứu xét HK1, 2026-2027))": "2 2025-2026",
		"Cảnh báo học vụ(HK III, 2024-2025)":                         "3 2024-2025",
		"Cảnh báo học vụ(HK 02, 2024-2025)":                          "2 2024-2025",
		"Cảnh báo học vụ":                                            "",
	} {
		var got string
		if err := pool.QueryRow(context.Background(), "SELECT coalesce(array_to_string(academic_warning_decision_term($1), ' '), '')", text).Scan(&got); err != nil || got != want {
			t.Fatalf("%s: %q, want %q (%v)", text, got, want, err)
		}
	}
}
