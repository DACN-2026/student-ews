package students

import (
	"context"
	"encoding/json"
	"os"
	"strings"
	"testing"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5/pgxpool"
)

func seedDecisionCatalog(t *testing.T, pool *pgxpool.Pool) {
	t.Helper()
	_, err := pool.Exec(context.Background(), `
 INSERT INTO academic_years(code) VALUES ('2024-2025'),('2025-2026'),('2026-2027') ON CONFLICT DO NOTHING;
 INSERT INTO academic_terms(academic_year_id,code)
 SELECT id,'HK01' FROM academic_years WHERE code IN ('2024-2025','2025-2026','2026-2027')
 UNION ALL SELECT id,'HK02' FROM academic_years WHERE code IN ('2024-2025','2025-2026','2026-2027')
 ON CONFLICT DO NOTHING;`)
	if err != nil {
		t.Fatal(err)
	}
}

func TestDecisionAcademicPeriodsResolveS7AndKeepSource(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedDecisionCatalog(t, pool)
	s := NewService(pool)
	if _, err := pool.Exec(ctx, `INSERT INTO students(student_id) VALUES ('9990004'),('9990005')`); err != nil {
		t.Fatal(err)
	}
	sample, err := os.ReadFile("../../../../docs/import-json-structures/07-quan-ly-quyet-dinh-cua-sinh-vien.md")
	if err != nil {
		t.Fatal(err)
	}
	rows := []json.RawMessage{}
	for _, block := range strings.Split(string(sample), "```json")[1:] {
		var part []json.RawMessage
		if err = json.Unmarshal([]byte(strings.Split(block, "```")[0]), &part); err != nil {
			t.Fatal(err)
		}
		rows = append(rows, part...)
	}
	preview, err := s.ImportDecisions(ctx, rows, false, "", "sample", 1)
	if err != nil || preview.Create != 5 || len(preview.Errors) > 0 {
		t.Fatalf("%+v %v", preview, err)
	}
	r, err := s.ImportDecisions(ctx, rows, true, preview.PreviewToken, "sample", 1)
	if err != nil || !r.Confirmed {
		t.Fatalf("%+v %v", r, err)
	}
	var linked int
	err = pool.QueryRow(ctx, `SELECT count(*) FROM student_decisions d JOIN academic_years y ON y.id=d.academic_year_id AND y.code=d.year_study JOIN academic_terms a ON a.id=d.academic_term_id AND a.academic_year_id=d.academic_year_id AND a.code=d.term_id`).Scan(&linked)
	if err != nil || linked != 5 {
		t.Fatalf("linked=%d %v", linked, err)
	}
	page, err := s.ListDecisions(ctx, db.ListStudentDecisionsParams{Search: "340/Q", PageLimit: 20}, 1)
	if err != nil || len(page.Items) != 1 {
		t.Fatalf("%+v %v", page, err)
	}
	record := page.Items[0]
	var source DecisionSource
	if err = json.Unmarshal(record.SourceData, &source); err != nil || record.YearStudy != "2025-2026" || record.TermID != "HK02" || !strings.Contains(source.FullText, "HK1") {
		t.Fatalf("%+v %v", record, err)
	}
	var yearID, termID int64
	err = pool.QueryRow(ctx, `SELECT y.id,a.id FROM academic_years y JOIN academic_terms a ON a.academic_year_id=y.id WHERE y.code='2025-2026' AND a.code='HK02'`).Scan(&yearID, &termID)
	if err != nil || yearID != record.AcademicYearID || termID != record.AcademicTermID {
		t.Fatal("source period was replaced by content/date", err)
	}
	// Same source is a no-op; the new fields must be exposed in API and audit snapshots.
	preview, err = s.ImportDecisions(ctx, rows, false, "", "", 1)
	if err != nil || preview.Unchanged != 5 {
		t.Fatalf("%+v %v", preview, err)
	}
	if _, err = s.ImportDecisions(ctx, rows, true, preview.PreviewToken, "", 1); err != nil {
		t.Fatal(err)
	}
	after, err := s.GetDecision(ctx, record.ID)
	if err != nil || after.UpdatedAt != record.UpdatedAt {
		t.Fatal("no-op changed timestamp", err)
	}
	history, err := s.DecisionHistory(ctx, record.ID, 1, 20)
	if err != nil || len(history.Items) != 1 {
		t.Fatalf("%+v %v", history, err)
	}
	var saved Decision
	if err = json.Unmarshal(history.Items[0].AfterData, &saved); err != nil || saved.AcademicYearID != yearID || saved.AcademicTermID != termID {
		t.Fatalf("%+v %v", saved, err)
	}
	// Period corrections update the same decision, including its links and history.
	source.YearStudy = "2026-2027"
	source.TermID = "HK01"
	preview, err = s.ImportDecisions(ctx, decisionRows(source), false, "", "", 1)
	if err != nil || preview.Update != 1 || preview.Create != 0 {
		t.Fatalf("%+v %v", preview, err)
	}
	if _, err = s.ImportDecisions(ctx, decisionRows(source), true, preview.PreviewToken, "", 1); err != nil {
		t.Fatal(err)
	}
	after, err = s.GetDecision(ctx, record.ID)
	if err != nil || after.AcademicYearID == yearID || after.AcademicTermID == termID || after.ID != record.ID {
		t.Fatalf("%+v %v", after, err)
	}
	for _, query := range []string{
		`DELETE FROM academic_years WHERE code='2026-2027'`,
		`DELETE FROM academic_terms WHERE code='HK01' AND academic_year_id=(SELECT id FROM academic_years WHERE code='2026-2027')`,
		`UPDATE student_decisions SET academic_year_id=(SELECT id FROM academic_years WHERE code='2024-2025') WHERE decision_number='340/QÐ-ÐHÐL_03042026'`,
		`UPDATE student_decisions SET academic_term_id=NULL`,
	} {
		if _, err = pool.Exec(ctx, query); err == nil {
			t.Fatalf("FK did not protect %s", query)
		}
	}
}

func TestDecisionAcademicPeriodsRejectMissingCatalogAtomically(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedDecisionCatalog(t, pool)
	s := NewService(pool)
	if _, err := pool.Exec(ctx, `INSERT INTO students(student_id) VALUES ('001'); INSERT INTO academic_terms(academic_year_id,code) SELECT id,'OTHER-YEAR-ONLY' FROM academic_years WHERE code='2024-2025' ON CONFLICT DO NOTHING`); err != nil {
		t.Fatal(err)
	}
	valid := decisionFixture("001", "VALID")
	for _, change := range []func(*DecisionSource){
		func(s *DecisionSource) { s.YearStudy = "2098-2099" },
		func(s *DecisionSource) { s.TermID = "MISSING" },
		func(s *DecisionSource) { s.TermID = "OTHER-YEAR-ONLY" },
	} {
		bad := decisionFixture("001", "BAD")
		change(&bad)
		r, err := s.ImportDecisions(ctx, decisionRows(valid, bad), true, "", "", 1)
		if err != nil || len(r.Errors) != 1 || r.Errors[0].Row != 2 || r.Confirmed || r.PreviewToken != "" {
			t.Fatalf("%+v %v", r, err)
		}
		var count int
		err = pool.QueryRow(ctx, "SELECT count(*) FROM student_decisions").Scan(&count)
		if err != nil || count != 0 {
			t.Fatalf("partial write: %d %v", count, err)
		}
	}
	// Several rows with the same invalid period must each identify their own row.
	bad1, bad2 := decisionFixture("001", "BAD-1"), decisionFixture("001", "BAD-2")
	bad1.TermID = "MISSING"
	bad2.TermID = "MISSING"
	r, err := s.ImportDecisions(ctx, decisionRows(bad1, bad2), false, "", "", 1)
	if err != nil || len(r.Errors) != 2 || r.Errors[0].Row != 1 || r.Errors[1].Row != 2 {
		t.Fatalf("%+v %v", r, err)
	}
}

func TestDecisionAcademicPeriodsInvalidatePreviewWhenCatalogRecreated(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedDecisionCatalog(t, pool)
	s := NewService(pool)
	if _, err := pool.Exec(ctx, `INSERT INTO students(student_id) VALUES ('001')`); err != nil {
		t.Fatal(err)
	}
	rows := decisionRows(decisionFixture("001", "TEST"))
	preview, err := s.ImportDecisions(ctx, rows, false, "", "", 1)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, `DELETE FROM academic_terms WHERE code='HK02' AND academic_year_id=(SELECT id FROM academic_years WHERE code='2025-2026'); INSERT INTO academic_terms(academic_year_id,code) SELECT id,'HK02' FROM academic_years WHERE code='2025-2026'`); err != nil {
		t.Fatal(err)
	}
	r, err := s.ImportDecisions(ctx, rows, true, preview.PreviewToken, "", 1)
	if err != nil || r.Confirmed || !r.NeedsConfirmation {
		t.Fatalf("%+v %v", r, err)
	}
	// Empty arrays remain no-ops and do not require an arbitrary selected period.
	p, err := s.ImportDecisions(ctx, []json.RawMessage{}, false, "", "", 1)
	if err != nil {
		t.Fatal(err)
	}
	r, err = s.ImportDecisions(ctx, []json.RawMessage{}, true, p.PreviewToken, "", 1)
	if err != nil || !r.Confirmed || r.Create != 0 {
		t.Fatalf("%+v %v", r, err)
	}
}

func TestDecisionAcademicPeriodMigrationBackfillsWithoutChangingHistory(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedDecisionCatalog(t, pool)
	migration, err := os.ReadFile("../../../db/migrations/00014_student_decision_academic_period_links.sql")
	if err != nil {
		t.Fatal(err)
	}
	sections := strings.Split(string(migration), "-- +goose Down")
	up, down := sections[0], sections[1]
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err = tx.Exec(ctx, down); err != nil {
		t.Fatal(err)
	}
	_, err = tx.Exec(ctx, `INSERT INTO students(student_id) VALUES ('legacy'); INSERT INTO student_decisions(student_id,decision_number,year_study,term_id,decision_type_id,sign_date,source_update_date,source_data,imported_by,created_at,updated_at) SELECT id,'LEGACY','2025-2026','UNKNOWN',16,'2026-04-03','2026-04-06','{"FullText":"Trúng tuyển"}',1,'2026-01-01','2026-01-02' FROM students WHERE student_id='legacy'; INSERT INTO audit_events(entity_type,entity_id,action,after_data,admin_id) SELECT 'student_decision',id,'import_create','{"legacy":true}',1 FROM student_decisions`)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, "SAVEPOINT before_links"); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, up); err == nil {
		t.Fatal("migration accepted unresolved source codes")
	}
	if _, err = tx.Exec(ctx, "ROLLBACK TO SAVEPOINT before_links"); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, `UPDATE student_decisions SET term_id='HK02'`); err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec(ctx, up); err != nil {
		t.Fatal(err)
	}
	var ok bool
	err = tx.QueryRow(ctx, `SELECT d.academic_year_id=y.id AND d.academic_term_id=a.id AND d.source_data='{"FullText":"Trúng tuyển"}'::jsonb AND NOT d.is_academic_warning AND d.created_at='2026-01-01' AND d.updated_at='2026-01-02' AND (SELECT count(*) FROM audit_events)=1 AND (SELECT after_data FROM audit_events)='{"legacy":true}'::jsonb FROM student_decisions d JOIN academic_years y ON y.code='2025-2026' JOIN academic_terms a ON a.academic_year_id=y.id AND a.code='HK02'`).Scan(&ok)
	if err != nil || !ok {
		t.Fatalf("backfill changed source/history: %v %v", ok, err)
	}
	if _, err = tx.Exec(ctx, down); err != nil {
		t.Fatal(err)
	}
	var n int
	err = tx.QueryRow(ctx, "SELECT count(*) FROM student_decisions").Scan(&n)
	if err != nil || n != 1 {
		t.Fatalf("down lost records %d %v", n, err)
	}
}
