package academicwarning

import (
	"context"
	"errors"
	"slices"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/jackc/pgx/v5/pgxpool"
)

// conductRun is a run fixture on the seeded students: A, B, C, D in CTK48A, E in CTK47A.
type conductRun struct {
	t       *testing.T
	ctx     context.Context
	pool    *pgxpool.Pool
	service *ConductService
}

func newConductRun(t *testing.T) conductRun {
	pool := conductTestPool(t)
	return conductRun{t, context.Background(), pool, NewConductService(pool)}
}

func (r conductRun) exec(sql string, args ...any) {
	r.t.Helper()
	if _, err := r.pool.Exec(r.ctx, sql, args...); err != nil {
		r.t.Fatal(err)
	}
}

func (r conductRun) id(sql string, args ...any) int64 {
	r.t.Helper()
	var id int64
	if err := r.pool.QueryRow(r.ctx, sql, args...).Scan(&id); err != nil {
		r.t.Fatal(err)
	}
	return id
}

func (r conductRun) term(code string) int64 {
	return r.id("SELECT id FROM academic_terms WHERE code = $1", code)
}

func (r conductRun) set(code string) int64 {
	return r.id("SELECT id FROM conduct_warning_criteria_sets WHERE code = $1", code)
}

// score imports the conduct record of a student in a term; source is the JSON of the school.
func (r conductRun) score(student, term, source string) {
	r.t.Helper()
	r.exec(`INSERT INTO student_conduct_scores (student_id, academic_year_id, academic_term_id, student_class_id, year_study, term_id, class_code, source_data, imported_by)
 SELECT s.id, t.academic_year_id, t.id, s.student_class_id, '2024-2025', t.code, 'X', $3::jsonb, 1 FROM students s, academic_terms t WHERE s.student_id = $1 AND t.code = $2`, student, term, source)
}

func (r conductRun) decision(student, term string, kind int) {
	r.t.Helper()
	r.exec(`INSERT INTO student_decisions (student_id, decision_number, academic_year_id, academic_term_id, year_study, term_id, decision_type_id, sign_date, source_update_date, source_data, imported_by)
 SELECT s.id, $2 || '-' || $3::int::text, t.academic_year_id, t.id, '2024-2025', t.code, $3::int, '2025-01-01', '2025-01-01', '{}', 1 FROM students s, academic_terms t WHERE s.student_id = $1 AND t.code = $2`, student, term, kind)
}

func (r conductRun) run(term, set string) Run {
	r.t.Helper()
	run, err := r.service.CreateRun(r.ctx, r.term(term), r.set(set), RunScope{}, "req", 1)
	if err != nil {
		r.t.Fatal(err)
	}
	return run
}

// levels reads the stored level of each student of a term; -1 stands for none.
func (r conductRun) levels(term string) map[string]int {
	r.t.Helper()
	rows, err := r.pool.Query(r.ctx, `SELECT s.student_id, coalesce(a.level, -1)::int FROM conduct_warning_assessments a
 JOIN students s ON s.id = a.student_id WHERE a.academic_term_id = $1`, r.term(term))
	if err != nil {
		r.t.Fatal(err)
	}
	defer rows.Close()
	result := map[string]int{}
	for rows.Next() {
		var student string
		var level int
		if err = rows.Scan(&student, &level); err != nil {
			r.t.Fatal(err)
		}
		result[student] = level
	}
	return result
}

func (r conductRun) wantLevels(term string, want map[string]int) {
	r.t.Helper()
	got := r.levels(term)
	if len(got) != len(want) {
		r.t.Fatalf("%s levels: %v, want %v", term, got, want)
	}
	for student, level := range want {
		if stored, ok := got[student]; !ok || stored != level {
			r.t.Fatalf("%s levels: %v, want %v", term, got, want)
		}
	}
}

func TestConductRun(t *testing.T) {
	r := newConductRun(t)
	r.score("A", "HK01", `{"LastScore": 64}`)
	r.score("B", "HK01", `{"LastScore": 45}`)
	r.decision("D", "HK01", 3)

	preview, err := r.service.PreviewRun(r.ctx, r.term("HK01"), RunScope{})
	if err != nil || preview != (ConductRunPreview{StudentCount: 3, ScoredStudents: 2, ExcludedStudents: 1}) {
		t.Fatalf("preview: %+v %v", preview, err)
	}
	run := r.run("HK01", "TT-40-2026")
	// A 64 is below the 70 of Theo dõi on TT 40 (50 + 20), B 45 is weak; C has no score.
	r.wantLevels("HK01", map[string]int{"A": 1, "B": 4, "C": -1})
	if run.StudentCount != 3 || !slices.Equal(run.LevelCounts, []int32{0, 1, 0, 0, 1}) || !run.ScoresFinalized || run.CopySource != nil ||
		run.CriteriaSetCode != "TT-40-2026" || run.TermCode != "HK01" || run.YearCode != "2024-2025" || len(run.Criteria.Criteria) != 4 {
		t.Fatalf("run: %+v", run)
	}
	var atRisk int
	var status, detail string
	if err = r.pool.QueryRow(r.ctx, `SELECT a.at_risk_count, a.review_status, a.evidence->0->>'detail' FROM conduct_warning_assessments a
 JOIN students s ON s.id = a.student_id WHERE s.student_id = 'B'`).Scan(&atRisk, &status, &detail); err != nil || atRisk != 3 || status != "PENDING" || detail == "" {
		t.Fatalf("stored result of B: %d %s %q %v", atRisk, status, detail, err)
	}
	if audits := r.id("SELECT count(*) FROM audit_events WHERE entity_type = 'conduct_warning_run'"); audits != 1 {
		t.Fatalf("audit events: %d", audits)
	}
	listed, err := r.service.ListRuns(r.ctx, r.term("HK01"))
	if err != nil || len(listed) != 1 || listed[0].ID != run.ID || listed[0].StudentCount != 3 || listed[0].TotalsHidden {
		t.Fatalf("runs: %+v %v", listed, err)
	}
	// The totals cover the whole faculty, so an advisor does not get them.
	r.exec("INSERT INTO admin_accounts(id, username, password_hash) VALUES (2, 'advisor', 'x')")
	advisor := auth.WithActor(r.ctx, auth.Actor{AdminID: 2, Roles: []auth.Role{auth.RoleAdvisor}})
	listed, err = r.service.ListRuns(advisor, 0)
	if err != nil || len(listed) != 1 || !listed[0].TotalsHidden || listed[0].StudentCount != 0 || len(listed[0].LevelCounts) != 0 {
		t.Fatalf("advisor runs: %+v %v", listed, err)
	}
}

func TestConductRunUsesEarlierTerms(t *testing.T) {
	r := newConductRun(t)
	// A: weak, then on leave without a score, then weak again: two weak terms in a row (Điều 13.4).
	r.exec("INSERT INTO academic_years (code) VALUES ('2025-2026')")
	r.exec("INSERT INTO academic_terms (academic_year_id, code) SELECT id, 'HK01' FROM academic_years WHERE code = '2025-2026'")
	next := r.id("SELECT t.id FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id WHERE y.code = '2025-2026'")
	score := func(student string, term int64, value int) {
		r.exec(`INSERT INTO student_conduct_scores (student_id, academic_year_id, academic_term_id, student_class_id, year_study, term_id, class_code, source_data, imported_by)
 SELECT s.id, t.academic_year_id, t.id, s.student_class_id, 'x', t.code, 'X', jsonb_build_object('LastScore', $3::int), 1 FROM students s, academic_terms t WHERE s.student_id = $1 AND t.id = $2`, student, term, value)
	}
	first := r.id("SELECT t.id FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id WHERE y.code = '2024-2025' AND t.code = 'HK01'")
	second := r.id("SELECT t.id FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id WHERE y.code = '2024-2025' AND t.code = 'HK02'")
	summer := r.id("SELECT t.id FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id WHERE y.code = '2024-2025' AND t.code = 'HK03'")
	score("A", first, 45)
	score("A", summer, 90) // summer counts nowhere
	score("A", next, 40)
	r.exec(`INSERT INTO student_decisions (student_id, decision_number, academic_year_id, academic_term_id, year_study, term_id, decision_type_id, sign_date, source_update_date, source_data, imported_by)
 SELECT s.id, 'L-' || t.id, t.academic_year_id, t.id, 'x', t.code, CASE WHEN t.id = $1 THEN 3 ELSE 4 END, '2025-01-01', '2025-01-01', '{}', 1 FROM students s, academic_terms t WHERE s.student_id = 'A' AND t.id IN ($1, $2)`, second, next)
	// B has no score in the second term and was not on leave, so the count stops there.
	score("B", first, 45)
	score("B", next, 40)

	if _, err := r.service.CreateRun(r.ctx, next, r.set("QD-99-2016"), RunScope{}, "req", 1); err != nil {
		t.Fatal(err)
	}
	details := func(student string) (level int, detail string) {
		if err := r.pool.QueryRow(r.ctx, `SELECT (e->>'level')::int, e->>'detail' FROM conduct_warning_assessments a JOIN students s ON s.id = a.student_id,
 jsonb_array_elements(a.evidence) e WHERE s.student_id = $1 AND e->>'criterion_type' = 'CONSECUTIVE_WEAK_CONDUCT'`, student).Scan(&level, &detail); err != nil {
			t.Fatal(err)
		}
		return level, detail
	}
	if level, detail := details("A"); level != 4 || detail != "2 học kỳ liên tiếp yếu, kém: diện tạm ngừng học." {
		t.Fatalf("A: %d %q", level, detail)
	}
	if level, detail := details("B"); level != 0 || detail != "1 học kỳ yếu, kém; từ 2 học kỳ liên tiếp mới xếp Loại yếu. Thiếu điểm kỳ HK02 2024-2025 nên chuỗi dừng ở đó." {
		t.Fatalf("B: %d %q", level, detail)
	}
}

func TestConductRunBadScores(t *testing.T) {
	r := newConductRun(t)
	r.score("A", "HK01", `{"LastScore": 80}`)
	r.score("B", "HK01", `{"LastScore": null}`)
	r.score("C", "HK01", `{}`)
	r.score("D", "HK01", `{"LastScore": "abc"}`)
	r.run("HK01", "TT-40-2026")
	r.wantLevels("HK01", map[string]int{"A": 0, "B": -1, "C": -1, "D": -1})
}

// The school lists a class whose scores it has not entered yet with records that have no score.
func TestConductRunClassNotGradedYet(t *testing.T) {
	r := newConductRun(t)
	r.score("A", "HK01", `{"LastScore": 80}`)
	r.score("E", "HK01", `{"LastScore": null}`)
	preview, err := r.service.PreviewRun(r.ctx, r.term("HK01"), RunScope{})
	if err != nil || preview != (ConductRunPreview{StudentCount: 4, ScoredStudents: 1}) {
		t.Fatalf("preview: %+v %v", preview, err)
	}
	r.run("HK01", "TT-40-2026")
	r.wantLevels("HK01", map[string]int{"A": 0, "B": -1, "C": -1, "D": -1})
}

func TestConductRunPastTerm(t *testing.T) {
	r := newConductRun(t)
	// The stored status is today's; a student who left since was still assessed for an earlier term.
	r.exec(`UPDATE students SET detail_data = '{"StudyStatusID": "3"}', is_in_class = false WHERE student_id = 'A'`)
	r.score("A", "HK01", `{"LastScore": 80}`)
	r.run("HK01", "TT-40-2026")
	r.wantLevels("HK01", map[string]int{"A": 0, "B": -1, "C": -1, "D": -1})
}

func TestConductRunRefused(t *testing.T) {
	r := newConductRun(t)
	r.score("A", "HK01", `{"LastScore": 80}`)
	r.run("HK01", "TT-40-2026")
	refused := func(label string, term, set int64, scope RunScope) {
		t.Helper()
		if _, err := r.service.CreateRun(r.ctx, term, set, scope, "req", 1); !errors.Is(err, ErrInvalid) {
			t.Fatalf("%s: %v", label, err)
		}
	}
	set := r.set("TT-40-2026")
	refused("term without scores", r.term("HK02"), set, RunScope{})
	r.score("A", "HK03", `{"LastScore": 80}`)
	refused("summer term", r.term("HK03"), set, RunScope{})
	refused("class without scores", r.term("HK01"), set, RunScope{StudentClassIDs: []int64{r.id("SELECT id FROM student_classes WHERE code = 'CTK47A'")}})
	refused("no set", r.term("HK01"), 0, RunScope{})
	refused("unknown set", r.term("HK01"), 999999, RunScope{})
	refused("unknown term", 999999, set, RunScope{})
	if _, err := r.service.PreviewRun(r.ctx, r.term("HK03"), RunScope{}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("summer preview: %v", err)
	}
	if preview, err := r.service.PreviewRun(r.ctx, r.term("HK02"), RunScope{}); err != nil || preview != (ConductRunPreview{}) {
		t.Fatalf("preview without scores: %+v %v", preview, err)
	}
	r.wantLevels("HK01", map[string]int{"A": 0, "B": -1, "C": -1, "D": -1})
	if runs := r.id("SELECT count(*) FROM conduct_warning_runs"); runs != 1 {
		t.Fatalf("refused runs were stored: %d", runs)
	}
}

func TestConductRerunKeepsReview(t *testing.T) {
	r := newConductRun(t)
	r.score("A", "HK01", `{"LastScore": 80}`)
	r.score("B", "HK01", `{"LastScore": 45}`)
	r.run("HK01", "TT-40-2026")
	r.exec(`UPDATE conduct_warning_assessments SET review_status = 'CONFIRMED', review_note = 'Đã gặp' WHERE student_id = (SELECT id FROM students WHERE student_id = 'B')`)
	r.exec(`UPDATE student_conduct_scores SET source_data = '{"LastScore": 80}' WHERE student_id = (SELECT id FROM students WHERE student_id = 'B')`)
	// C went on leave after the first run, so the earlier result goes.
	r.decision("C", "HK01", 3)
	r.run("HK01", "TT-40-2026")
	r.wantLevels("HK01", map[string]int{"A": 0, "B": 0, "D": -1})
	var status, note string
	if err := r.pool.QueryRow(r.ctx, `SELECT review_status, review_note FROM conduct_warning_assessments WHERE student_id = (SELECT id FROM students WHERE student_id = 'B')`).Scan(&status, &note); err != nil || status != "CONFIRMED" || note != "Đã gặp" {
		t.Fatalf("review: %s %q %v", status, note, err)
	}
}

func TestConductRunScopeAndAcademicData(t *testing.T) {
	r := newConductRun(t)
	r.score("A", "HK01", `{"LastScore": 80}`)
	r.score("E", "HK01", `{"LastScore": 45}`)
	r.run("HK01", "TT-40-2026")
	// A run on one cohort leaves the results of the others.
	cohort := r.id("SELECT id FROM cohorts WHERE code = 'DHCQ2024'")
	run, err := r.service.CreateRun(r.ctx, r.term("HK01"), r.set("TT-40-2026"), RunScope{CohortIDs: []int64{cohort}}, "req", 1)
	if err != nil || run.StudentCount != 4 || !slices.Equal(run.CohortCodes, []string{"DHCQ2024"}) {
		t.Fatalf("cohort run: %+v %v", run, err)
	}
	r.wantLevels("HK01", map[string]int{"A": 0, "B": -1, "C": -1, "D": -1, "E": 4})
	for _, table := range []string{"academic_warning_runs", "academic_warning_assessments"} {
		if rows := r.id("SELECT count(*) FROM " + table); rows != 0 {
			t.Fatalf("%s: %d rows", table, rows)
		}
	}
}
