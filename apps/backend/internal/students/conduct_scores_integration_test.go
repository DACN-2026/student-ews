package students

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/jackc/pgx/v5/pgxpool"
	"os"
	"strings"
	"sync"
	"testing"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
)

func TestConductImportLifecycle(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedConductCatalog(t, pool)
	s := NewService(pool)
	input := conductFixture(t)
	_, err := pool.Exec(ctx, `INSERT INTO students(student_id,overview_data) VALUES ('9990002','{"StudentNameWithoutID":"Sinh Viên Mẫu","BirthDay":"15/09/2006"}'),('9990003','{"StudentNameWithoutID":"Khác nguồn","BirthDay":"01/01/2006"}')`)
	if err != nil {
		t.Fatal(err)
	}
	run := func(in ConductScoreImportInput, confirm bool, token string) ConductScoreImportResult {
		t.Helper()
		r, e := s.ImportConductScores(ctx, in, confirm, token, "conduct-test", 1)
		if e != nil {
			t.Fatal(e)
		}
		return r
	}
	count := func(want int) {
		t.Helper()
		var n int
		if e := pool.QueryRow(ctx, "SELECT count(*) FROM student_conduct_scores").Scan(&n); e != nil || n != want {
			t.Fatalf("count %d want %d err %v", n, want, e)
		}
	}
	p := run(input, false, "")
	if p.Create != 2 || len(p.Changes) != 2 || len(p.Changes[1].Warnings) != 2 {
		t.Fatal(p)
	}
	count(0)
	if r := run(input, true, ""); !r.NeedsConfirmation || r.Confirmed {
		t.Fatal(r)
	}
	if r := run(input, true, p.PreviewToken); !r.Confirmed {
		t.Fatal(r)
	}
	count(2)
	var yearID, termID int64
	if e := pool.QueryRow(ctx, "SELECT y.id, t.id FROM academic_years y JOIN academic_terms t ON t.academic_year_id = y.id WHERE y.code = '2024-2025' AND t.code = 'HK02'").Scan(&yearID, &termID); e != nil {
		t.Fatal(e)
	}
	list, e := s.ListConductScores(ctx, db.ListConductScoresParams{PageLimit: 20, AcademicYearID: yearID, AcademicTermID: termID, ClassCode: "CTK48A"}, 1)
	if e != nil || len(list.Items) != 2 || list.Pagination.TotalCount != 2 {
		t.Fatalf("%+v %v", list, e)
	}
	id := list.Items[1].ID
	before, e := s.GetConductScore(ctx, id)
	if e != nil {
		t.Fatal(e)
	}
	p = run(input, false, "")
	if r := run(input, true, p.PreviewToken); r.Unchanged != 2 || !r.Confirmed {
		t.Fatal(r)
	}
	after, e := s.GetConductScore(ctx, id)
	if e != nil || before.UpdatedAt != after.UpdatedAt {
		t.Fatal("no-op changed timestamp", e)
	}
	hist, e := s.ConductScoreHistory(ctx, id, 1, 20)
	if e != nil || len(hist.Items) != 1 || hist.Items[0].AdminID != 1 {
		t.Fatalf("%+v %v", hist, e)
	}
	staleInput := run(input, false, "")
	// Same key at a different source class updates only after confirmation.
	moved := input
	moved.Metadata.ClassID = "OLD-CLASS"
	moved.Rows = append([]json.RawMessage{}, input.Rows...)
	for i, raw := range moved.Rows {
		var m map[string]any
		_ = json.Unmarshal(raw, &m)
		m["ClassStudentID"] = "OLD-CLASS"
		m["LastScore"] = nil
		m["ClassScore"] = 0
		moved.Rows[i], _ = json.Marshal(m)
	}
	p = run(moved, false, "")
	if p.Update != 2 {
		t.Fatal(p)
	}
	// Another import invalidates the old token even when update counts match.
	other := moved
	other.Metadata.TermID = "HK01"
	q := run(other, false, "")
	run(other, true, q.PreviewToken)
	count(4)
	q = run(moved, false, "")
	run(moved, true, q.PreviewToken)
	if r := run(input, true, staleInput.PreviewToken); !r.NeedsConfirmation || r.Confirmed {
		t.Fatal(r)
	}
	count(4)
	after, e = s.GetConductScore(ctx, id)
	if e != nil || after.ClassCode != "OLD-CLASS" {
		t.Fatalf("%+v %v", after, e)
	}
	var src ConductScoreSource
	_ = json.Unmarshal(after.SourceData, &src)
	if src.LastScore != nil || src.ClassScore.String() != "0" || src.UpdateDay == nil || *src.UpdateDay != "2025-08-18T08:31:00" {
		t.Fatal(src)
	}
	hist, e = s.ConductScoreHistory(ctx, id, 1, 20)
	if e != nil || len(hist.Items) != 2 {
		t.Fatalf("%+v %v", hist, e)
	}
	// Omission, empty arrays, and profile changes do not remove results.
	empty := input
	empty.Rows = []json.RawMessage{}
	p = run(empty, false, "")
	run(empty, true, p.PreviewToken)
	count(4)
	partial := input
	partial.Rows = input.Rows[:1]
	p = run(partial, false, "")
	run(partial, true, p.PreviewToken)
	count(4)
	_, e = pool.Exec(ctx, `UPDATE students SET is_in_class=false, overview_data='{"StudentNameWithoutID":"Đã đổi lớp","ClassStudentID":"NEW"}' WHERE student_id='9990002'`)
	if e != nil {
		t.Fatal(e)
	}
	list, e = s.ListConductScores(ctx, db.ListConductScoresParams{StudentCode: "9990002", PageLimit: 1, Search: "Đã đổi"}, 1)
	if e != nil || list.Pagination.TotalCount != 2 || len(list.Items) != 1 || list.Items[0].Name != "Đã đổi lớp" {
		t.Fatalf("%+v %v", list, e)
	}
	// Unknown students and mixed valid/invalid rows block the whole batch.
	unknown := input
	unknown.Rows = append([]json.RawMessage{}, input.Rows...)
	unknown.Rows[1] = json.RawMessage(string(input.Rows[1]))
	var m map[string]any
	_ = json.Unmarshal(unknown.Rows[1], &m)
	m["StudentID"] = "missing"
	unknown.Rows[1], _ = json.Marshal(m)
	if r := run(unknown, true, ""); len(r.Errors) != 1 || r.Confirmed {
		t.Fatal(r)
	}
	count(4)
	// Audit failures must roll back the saved score.
	_, e = pool.Exec(ctx, `CREATE FUNCTION fail_conduct_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.entity_type='student_conduct_score' THEN RAISE EXCEPTION 'audit failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER fail_conduct_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION fail_conduct_audit()`)
	if e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `DROP TRIGGER IF EXISTS fail_conduct_audit ON audit_events; DROP FUNCTION IF EXISTS fail_conduct_audit()`)
	})
	fresh := input
	fresh.Metadata.YearStudy = "2025-2026"
	p = run(fresh, false, "")
	if _, e = s.ImportConductScores(ctx, fresh, true, p.PreviewToken, "test", 1); e == nil {
		t.Fatal("expected audit failure")
	}
	count(4)
	_, e = pool.Exec(ctx, `DROP TRIGGER fail_conduct_audit ON audit_events; DROP FUNCTION fail_conduct_audit()`)
	if e != nil {
		t.Fatal(e)
	}
	// Two confirms of the same preview create one version, with the other needing a new preview.
	p = run(fresh, false, "")
	var wg sync.WaitGroup
	results := make(chan ConductScoreImportResult, 2)
	errs := make(chan error, 2)
	for range 2 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			r, e := s.ImportConductScores(ctx, fresh, true, p.PreviewToken, "parallel", 1)
			results <- r
			errs <- e
		}()
	}
	wg.Wait()
	close(results)
	close(errs)
	for e := range errs {
		if e != nil {
			t.Fatal(e)
		}
	}
	confirmed, stale := 0, 0
	for r := range results {
		if r.Confirmed {
			confirmed++
		}
		if r.NeedsConfirmation {
			stale++
		}
	}
	if confirmed != 1 || stale != 1 {
		t.Fatalf("confirmed=%d stale=%d", confirmed, stale)
	}
	count(6)
}

func seedConductCatalog(t *testing.T, pool *pgxpool.Pool) {
	t.Helper()
	_, err := pool.Exec(context.Background(), `
 INSERT INTO academic_years(code) VALUES ('2024-2025'),('2025-2026') ON CONFLICT DO NOTHING;
 INSERT INTO academic_terms(academic_year_id,code)
 SELECT id,'HK01' FROM academic_years WHERE code IN ('2024-2025','2025-2026')
 UNION ALL SELECT id,'HK02' FROM academic_years WHERE code IN ('2024-2025','2025-2026')
 ON CONFLICT DO NOTHING;
 INSERT INTO student_classes(code,name,cohort_id)
 SELECT 'CTK48A','CTK48A',id FROM cohorts WHERE code='DHCQ2024'
 UNION ALL SELECT 'OLD-CLASS','OLD-CLASS',id FROM cohorts WHERE code='DHCQ2024'
 ON CONFLICT DO NOTHING;`)
	if err != nil {
		t.Fatal(err)
	}
}

func TestConductRequiresExistingCatalogAndStoresForeignKeys(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	s := NewService(pool)
	seedConductCatalog(t, pool)
	input := conductFixture(t)
	if _, err := pool.Exec(ctx, `INSERT INTO students(student_id) VALUES ('9990002'),('9990003')`); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO academic_terms(academic_year_id,code) SELECT id,'HK-OTHER-YEAR' FROM academic_years WHERE code='2025-2026' ON CONFLICT DO NOTHING`); err != nil {
		t.Fatal(err)
	}
	for _, change := range []func(*ConductScoreImportInput){
		func(in *ConductScoreImportInput) { in.Metadata.YearStudy = "2098-2099" },
		func(in *ConductScoreImportInput) { in.Metadata.TermID = "HK-MISSING" },
		func(in *ConductScoreImportInput) { in.Metadata.TermID = "HK-OTHER-YEAR" },
		func(in *ConductScoreImportInput) { in.Metadata.ClassID = "MISSING"; in.Rows = []json.RawMessage{} },
	} {
		in := input
		change(&in)
		if _, err := s.ImportConductScores(ctx, in, false, "", "", 1); !errors.Is(err, ErrInvalid) {
			t.Fatalf("accepted invalid catalog: %v", err)
		}
	}
	preview, err := s.ImportConductScores(ctx, input, false, "", "", 1)
	if err != nil {
		t.Fatal(err)
	}
	// Recreating a catalog entry with the same code invalidates its old preview.
	if _, err = pool.Exec(ctx, `DELETE FROM academic_terms WHERE academic_year_id=(SELECT id FROM academic_years WHERE code='2024-2025') AND code='HK02'; INSERT INTO academic_terms(academic_year_id,code) SELECT id,'HK02' FROM academic_years WHERE code='2024-2025'`); err != nil {
		t.Fatal(err)
	}
	stale, err := s.ImportConductScores(ctx, input, true, preview.PreviewToken, "", 1)
	if err != nil || !stale.NeedsConfirmation || stale.Confirmed {
		t.Fatalf("%+v %v", stale, err)
	}
	preview, err = s.ImportConductScores(ctx, input, false, "", "", 1)
	if err != nil {
		t.Fatal(err)
	}
	result, err := s.ImportConductScores(ctx, input, true, preview.PreviewToken, "", 1)
	if err != nil || !result.Confirmed {
		t.Fatalf("%+v %v", result, err)
	}
	var correct int
	err = pool.QueryRow(ctx, `SELECT count(*) FROM student_conduct_scores d JOIN academic_years y ON y.id=d.academic_year_id JOIN academic_terms a ON a.id=d.academic_term_id AND a.academic_year_id=d.academic_year_id JOIN student_classes c ON c.id=d.student_class_id WHERE y.code='2024-2025' AND a.code='HK02' AND c.code='CTK48A'`).Scan(&correct)
	if err != nil || correct != 2 {
		t.Fatalf("links=%d %v", correct, err)
	}
	// Catalog deletions and mismatched year/term IDs are rejected by the database.
	for _, query := range []string{
		`DELETE FROM academic_terms WHERE code='HK02' AND academic_year_id=(SELECT id FROM academic_years WHERE code='2024-2025')`,
		`DELETE FROM student_classes WHERE code='CTK48A'`,
		`DELETE FROM academic_years WHERE code='2024-2025'`,
		`UPDATE student_conduct_scores SET academic_year_id=(SELECT id FROM academic_years WHERE code='2025-2026')`,
	} {
		if _, err = pool.Exec(ctx, query); err == nil {
			t.Fatalf("foreign key did not protect %s", query)
		}
	}
	// Catalog code changes still address the same student/term, without duplicating results.
	if _, err = pool.Exec(ctx, `UPDATE academic_terms SET code='HK-RENAMED' WHERE code='HK02' AND academic_year_id=(SELECT id FROM academic_years WHERE code='2024-2025')`); err != nil {
		t.Fatal(err)
	}
	input.Metadata.TermID = "HK-RENAMED"
	preview, err = s.ImportConductScores(ctx, input, false, "", "", 1)
	if err != nil || preview.Update != 2 || preview.Create != 0 {
		t.Fatalf("%+v %v", preview, err)
	}
	result, err = s.ImportConductScores(ctx, input, true, preview.PreviewToken, "", 1)
	if err != nil || !result.Confirmed {
		t.Fatalf("%+v %v", result, err)
	}
	if _, err = pool.Exec(ctx, `UPDATE academic_terms SET code='HK02' WHERE code='HK-RENAMED'`); err != nil {
		t.Fatal(err)
	}
}

func TestConductCatalogMigrationBackfill(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedConductCatalog(t, pool)
	migration, err := os.ReadFile("../../../db/migrations/00013_conduct_score_catalog_links.sql")
	if err != nil {
		t.Fatal(err)
	}
	sections := strings.Split(string(migration), "-- +goose Down")
	up := sections[0]
	down := sections[1]
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Unwind the newer migrations that reference academic_terms(id, academic_year_id) first,
	// matching Goose's reverse order.
	for _, name := range []string{"00046_academic_warning_conduct_threshold.sql", "00044_academic_warning_activity_view.sql", "00042_academic_warning_conduct_view.sql", "00036_curriculum_progress_assessments.sql", "00033_academic_warning_levels.sql", "00030_course_recognitions.sql", "00026_academic_warnings.sql", "00025_course_scores.sql", "00023_student_course_registrations.sql", "00014_student_decision_academic_period_links.sql"} {
		laterMigration, err := os.ReadFile("../../../db/migrations/" + name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = tx.Exec(ctx, strings.Split(string(laterMigration), "-- +goose Down")[1]); err != nil {
			t.Fatal(name, err)
		}
	}
	if _, err = tx.Exec(ctx, down); err != nil {
		t.Fatal(err)
	}
	_, err = tx.Exec(ctx, `INSERT INTO students(student_id) VALUES ('legacy'); INSERT INTO student_conduct_scores(student_id,year_study,term_id,class_code,source_data,imported_by) SELECT id,'2024-2025','HK02','UNKNOWN','{"StudentID":"legacy"}',1 FROM students WHERE student_id='legacy'`)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, "SAVEPOINT before_migration"); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, up); err == nil {
		t.Fatal("migration must reject unresolved catalog links")
	}
	if _, err = tx.Exec(ctx, "ROLLBACK TO SAVEPOINT before_migration"); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, `UPDATE student_conduct_scores SET class_code='CTK48A'`); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, up); err != nil {
		t.Fatal(err)
	}
	var yearID, termID, classID int64
	var raw string
	err = tx.QueryRow(ctx, `SELECT academic_year_id,academic_term_id,student_class_id,source_data::text FROM student_conduct_scores`).Scan(&yearID, &termID, &classID, &raw)
	if err != nil || yearID < 1 || termID < 1 || classID < 1 || raw != `{"StudentID": "legacy"}` {
		t.Fatalf("%d %d %d %s %v", yearID, termID, classID, raw, err)
	}
	if _, err = tx.Exec(ctx, down); err != nil {
		t.Fatal(err)
	}
	var count int
	err = tx.QueryRow(ctx, "SELECT count(*) FROM student_conduct_scores").Scan(&count)
	if err != nil || count != 1 {
		t.Fatalf("down lost records: %d %v", count, err)
	}
}
