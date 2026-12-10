package students

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestDecisionImportsAreAtomicIdempotentScopedAndVersioned(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedDecisionCatalog(t, pool)
	s := NewService(pool)
	if _, err := pool.Exec(ctx, `INSERT INTO students(student_id,overview_data,is_in_class,custom_student_phone) VALUES ('001','{"StudentNameWithoutID":"Nguyễn An"}',false,'0901234567'),('002','{"StudentName":"Bình"}',true,'')`); err != nil {
		t.Fatal(err)
	}
	a, b := decisionFixture("001", "SYS_29072024"), decisionFixture("002", "SYS_29072024")
	b.UpdateDate = "07/04/2026"
	c, d := decisionFixture("001", "340/QÐ-ÐHÐL_03042026"), decisionFixture("001", "1209/QÐ-ÐHÐL_12092025")
	e := decisionFixture("001", "1353/QÐ-ÐHÐL_28092026")
	e.DecisionTypeID = 5
	e.DecisionName = "Buộc thôi học"
	rows := decisionRows(a, b, c, d, e)
	run := func(rows []json.RawMessage, confirm bool, token string) DecisionImportResult {
		t.Helper()
		r, err := s.ImportDecisions(ctx, rows, confirm, token, "test", 1)
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	count := func(want int) {
		t.Helper()
		var n int
		if err := pool.QueryRow(ctx, "SELECT count(*) FROM student_decisions").Scan(&n); err != nil || n != want {
			t.Fatalf("count=%d want=%d err=%v", n, want, err)
		}
	}
	preview := run(rows, false, "")
	if preview.Create != 5 || len(preview.Errors) > 0 || preview.PreviewToken == "" {
		t.Fatalf("preview=%+v", preview)
	}
	count(0)
	missing := run(rows, true, "")
	if !missing.NeedsConfirmation || missing.Confirmed {
		t.Fatalf("missing=%+v", missing)
	}
	count(0)
	first := run(rows, true, preview.PreviewToken)
	if !first.Confirmed {
		t.Fatalf("first=%+v", first)
	}
	count(5)
	page, err := s.ListDecisions(ctx, db.ListStudentDecisionsParams{StudentCode: "001", PageLimit: 2}, 2)
	if err != nil || len(page.Items) != 2 || page.Pagination.TotalCount != 4 {
		t.Fatalf("page=%+v %v", page, err)
	}
	id := page.Items[0].ID
	before, err := s.GetDecision(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	repeated := run(rows, false, "")
	repeated = run(rows, true, repeated.PreviewToken)
	if !repeated.Confirmed || repeated.Unchanged != 5 {
		t.Fatalf("repeat=%+v", repeated)
	}
	after, err := s.GetDecision(ctx, id)
	if err != nil || before.UpdatedAt != after.UpdatedAt {
		t.Fatalf("no-op changed timestamp %v", err)
	}
	var audits int
	_ = pool.QueryRow(ctx, "SELECT count(*) FROM audit_events WHERE entity_type='student_decision'").Scan(&audits)
	if audits != 5 {
		t.Fatalf("audits=%d", audits)
	}
	changed := a
	changed.FullText = "Nội dung đã cập nhật"
	updateRows := decisionRows(changed)
	stale := run(updateRows, false, "")
	intervening := a
	intervening.Reason = "Bổ sung"
	p := run(decisionRows(intervening), false, "")
	r := run(decisionRows(intervening), true, p.PreviewToken)
	if !r.Confirmed {
		t.Fatal(r)
	}
	r = run(updateRows, true, stale.PreviewToken)
	if r.Confirmed || !r.NeedsConfirmation {
		t.Fatalf("stale=%+v", r)
	}
	fresh := run(updateRows, false, "")
	r = run(updateRows, true, fresh.PreviewToken)
	if !r.Confirmed || r.Update != 1 {
		t.Fatal(r)
	}
	count(5)
	page, err = s.ListDecisions(ctx, db.ListStudentDecisionsParams{StudentCode: "001", Search: "SYS_29072024", PageLimit: 20}, 1)
	if err != nil || len(page.Items) != 1 {
		t.Fatalf("search=%+v %v", page, err)
	}
	record := page.Items[0]
	var src DecisionSource
	if json.Unmarshal(record.SourceData, &src) != nil || src.FullText != changed.FullText || src.UpdateStaff != nil {
		t.Fatalf("source=%s", record.SourceData)
	}
	wire, _ := json.Marshal(record)
	var output map[string]any
	_ = json.Unmarshal(wire, &output)
	if output["student_id"] != "001" {
		t.Fatalf("wire=%s", wire)
	}
	if _, ok := output["source_data"].(map[string]any); !ok {
		t.Fatalf("source base64 encoded: %s", wire)
	}
	history, err := s.DecisionHistory(ctx, record.ID, 1, 2)
	if err != nil || len(history.Items) != 2 || history.Pagination.TotalCount != 3 || history.Items[0].Action != "import_update" {
		t.Fatalf("history=%+v %v", history, err)
	}
	var snapshot Decision
	if json.Unmarshal(history.Items[0].AfterData, &snapshot) != nil || snapshot.StudentID != "001" {
		t.Fatalf("audit=%s", history.Items[0].AfterData)
	}
	old := changed
	old.UpdateDate = "05/04/2026"
	if r = run(decisionRows(old), true, fresh.PreviewToken); r.Confirmed || len(r.Errors) != 1 {
		t.Fatalf("older=%+v", r)
	}
	unknown := decisionFixture("MISSING", "unknown")
	if r = run(decisionRows(changed, unknown), true, ""); r.Confirmed || len(r.Errors) != 1 {
		t.Fatalf("unknown=%+v", r)
	}
	count(5)
	if r = run(decisionRows(changed, changed), false, ""); len(r.Errors) != 1 {
		t.Fatalf("duplicate=%+v", r)
	}
	// A row whose referenced source changed must invalidate the token even if counts stay the same.
	p = run(decisionRows(changed), false, "")
	changed.Reason = "x"
	if r = run(decisionRows(changed), true, p.PreviewToken); r.Confirmed || !r.NeedsConfirmation {
		t.Fatalf("changed input=%+v", r)
	}
	// Force audit failure after the write; the data change must roll back.
	if _, err = pool.Exec(ctx, `CREATE FUNCTION reject_decision_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.entity_type='student_decision' THEN RAISE EXCEPTION 'test audit failure'; END IF; RETURN NEW; END $$;
 CREATE TRIGGER reject_decision_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_decision_audit()`); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), "DROP TRIGGER IF EXISTS reject_decision_audit ON audit_events; DROP FUNCTION IF EXISTS reject_decision_audit()")
	})
	p = run(decisionRows(changed), false, "")
	if _, err = s.ImportDecisions(ctx, decisionRows(changed), true, p.PreviewToken, "rollback", 1); err == nil {
		t.Fatal("expected audit failure")
	}
	unchanged, err := s.GetDecision(ctx, record.ID)
	if err != nil || string(unchanged.SourceData) != string(record.SourceData) {
		t.Fatalf("audit failure wrote data %v", err)
	}
	if _, err = pool.Exec(ctx, "DROP TRIGGER reject_decision_audit ON audit_events; DROP FUNCTION reject_decision_audit()"); err != nil {
		t.Fatal(err)
	}
	page, err = s.ListDecisions(ctx, db.ListStudentDecisionsParams{DecisionTypeID: pgtype.Int4{Int32: 5, Valid: true}, YearStudy: "2025-2026", TermID: "HK02", PageLimit: 20}, 1)
	if err != nil || len(page.Items) != 1 || page.Items[0].Name != "Nguyễn An" {
		t.Fatalf("filter=%+v %v", page, err)
	}
	page, err = s.ListDecisions(ctx, db.ListStudentDecisionsParams{StudentCode: "002", PageLimit: 20}, 1)
	if err != nil || len(page.Items) != 1 || page.Items[0].StudentID != "002" {
		t.Fatalf("scoping=%+v %v", page, err)
	}
	student, err := s.Get(ctx, "001")
	if err != nil || student.IsInClass || student.CustomStudentPhone != "0901234567" {
		t.Fatalf("student changed=%+v %v", student, err)
	}
	// A normal student source import must not delete or overwrite decisions.
	if _, err = s.Import(ctx, "overview", []json.RawMessage{json.RawMessage(`{"StudentID":"001","StudentName":"Tên mới"}`)}, true, "profile", 1); err != nil {
		t.Fatal(err)
	}
	count(5)
	if _, err = s.ListDecisions(ctx, db.ListStudentDecisionsParams{StudentCode: "MISSING", PageLimit: 20}, 1); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatal(err)
	}
	if _, err = s.ListDecisions(ctx, db.ListStudentDecisionsParams{TermID: "HK01", PageLimit: 20}, 1); !errors.Is(err, ErrInvalid) {
		t.Fatal(err)
	}
	if _, err = s.GetDecision(ctx, 999999); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatal(err)
	}
	empty := run([]json.RawMessage{}, false, "")
	if r = run([]json.RawMessage{}, true, empty.PreviewToken); !r.Confirmed {
		t.Fatal(r)
	}
	count(5)
}

func TestConcurrentDecisionConfirmsDoNotDuplicate(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedDecisionCatalog(t, pool)
	s := NewService(pool)
	if _, err := pool.Exec(ctx, "INSERT INTO students(student_id) VALUES ('001')"); err != nil {
		t.Fatal(err)
	}
	rows := decisionRows(decisionFixture("001", "SAME"))
	preview, err := s.ImportDecisions(ctx, rows, false, "", "preview", 1)
	if err != nil {
		t.Fatal(err)
	}
	type outcome struct {
		result DecisionImportResult
		err    error
	}
	results := make(chan outcome, 2)
	for i := 0; i < 2; i++ {
		go func() {
			r, e := s.ImportDecisions(ctx, rows, true, preview.PreviewToken, "concurrent", 1)
			results <- outcome{r, e}
		}()
	}
	confirmed, stale := 0, 0
	for i := 0; i < 2; i++ {
		r := <-results
		if r.err != nil {
			t.Fatal(r.err)
		}
		if r.result.Confirmed {
			confirmed++
		}
		if r.result.NeedsConfirmation {
			stale++
		}
	}
	if confirmed != 1 || stale != 1 {
		t.Fatalf("confirmed=%d stale=%d", confirmed, stale)
	}
	var count int
	if err = pool.QueryRow(ctx, "SELECT count(*) FROM student_decisions").Scan(&count); err != nil || count != 1 {
		t.Fatalf("count=%d err=%v", count, err)
	}
}

func TestAcademicWarningClassificationAndFilteredSummary(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedDecisionCatalog(t, pool)
	s := NewService(pool)
	if _, err := pool.Exec(ctx, "INSERT INTO students(student_id) VALUES ('001'),('002')"); err != nil {
		t.Fatal(err)
	}
	a := decisionFixture("001", "W-1")
	b := decisionFixture("001", "W-2")
	b.YearStudy = "2024-2025"
	b.TermID = "HK01"
	b.FullText = "\t CẢNH  BÁO\n HỌC\tVỤ: kết quả học tập"
	c := decisionFixture("001", "W-3")
	c.FullText = "Cảnh báo học vụ"
	d := decisionFixture("002", "W-1")
	admitted := decisionFixture("001", "N-1")
	admitted.FullText = "Trúng tuyển"
	dismissed := decisionFixture("001", "N-2")
	dismissed.DecisionTypeID = 5
	dismissed.DecisionName = "Buộc thôi học"
	dismissed.FullText = "Buộc thôi học(Cảnh báo học vụ nhiều học kỳ)"
	negated := decisionFixture("001", "N-3")
	negated.FullText = "Không cảnh báo học vụ"
	boundary := decisionFixture("001", "N-4")
	boundary.FullText = "Cảnh báo học vụng"
	rows := decisionRows(a, b, c, d, admitted, dismissed, negated, boundary)
	preview, err := s.ImportDecisions(ctx, rows, false, "", "preview", 1)
	if err != nil || len(preview.Errors) > 0 {
		t.Fatalf("preview=%+v %v", preview, err)
	}
	result, err := s.ImportDecisions(ctx, rows, true, preview.PreviewToken, "confirm", 1)
	if err != nil || !result.Confirmed {
		t.Fatalf("import=%+v %v", result, err)
	}
	list := func(params db.ListStudentDecisionsParams, wantTotal, wantWarnings, wantStudents int64) DecisionPage {
		t.Helper()
		params.PageLimit = 1
		page, err := s.ListDecisions(ctx, params, 1)
		if err != nil || page.Pagination.TotalCount != wantTotal || page.Summary.AcademicWarningCount != wantWarnings || page.Summary.AcademicWarningStudentCount != wantStudents {
			t.Fatalf("summary=%+v params=%+v err=%v", page, params, err)
		}
		return page
	}
	list(db.ListStudentDecisionsParams{}, 8, 4, 2)
	list(db.ListStudentDecisionsParams{StudentCode: "001"}, 7, 3, 1)
	list(db.ListStudentDecisionsParams{YearStudy: "2025-2026", TermID: "HK02"}, 7, 3, 2)
	warnings := list(db.ListStudentDecisionsParams{IsAcademicWarning: pgtype.Bool{Bool: true, Valid: true}}, 4, 4, 2)
	if len(warnings.Items) != 1 || !warnings.Items[0].IsAcademicWarning {
		t.Fatalf("warning=%+v", warnings)
	}
	other := list(db.ListStudentDecisionsParams{IsAcademicWarning: pgtype.Bool{Bool: false, Valid: true}}, 4, 0, 0)
	if len(other.Items) != 1 || other.Items[0].IsAcademicWarning {
		t.Fatalf("other=%+v", other)
	}
	list(db.ListStudentDecisionsParams{DecisionTypeID: pgtype.Int4{Int32: 5, Valid: true}}, 1, 0, 0)
	list(db.ListStudentDecisionsParams{Search: "N-"}, 4, 0, 0)
	// Every fixture is signed on 03/04/2026; both ends of the range count.
	signed := pgtype.Date{Time: time.Date(2026, 4, 3, 0, 0, 0, 0, time.UTC), Valid: true}
	list(db.ListStudentDecisionsParams{SignFrom: signed, SignTo: signed}, 8, 4, 2)
	list(db.ListStudentDecisionsParams{SignFrom: pgtype.Date{Time: signed.Time.AddDate(0, 0, 1), Valid: true}}, 0, 0, 0)
	list(db.ListStudentDecisionsParams{SignTo: pgtype.Date{Time: signed.Time.AddDate(0, 0, -1), Valid: true}}, 0, 0, 0)
	list(db.ListStudentDecisionsParams{Search: "NOT-FOUND"}, 0, 0, 0)
	normalized := list(db.ListStudentDecisionsParams{Search: "W-2"}, 1, 1, 1)
	detail, err := s.GetDecision(ctx, normalized.Items[0].ID)
	if err != nil || !detail.IsAcademicWarning {
		t.Fatalf("detail=%+v %v", detail, err)
	}
	// Same-day source corrections must recompute the derived flag without altering the source type.
	a.FullText = "Trúng tuyển"
	changed := decisionRows(a)
	preview, err = s.ImportDecisions(ctx, changed, false, "", "preview-update", 1)
	if err != nil {
		t.Fatal(err)
	}
	result, err = s.ImportDecisions(ctx, changed, true, preview.PreviewToken, "update", 1)
	if err != nil || !result.Confirmed {
		t.Fatalf("update=%+v %v", result, err)
	}
	list(db.ListStudentDecisionsParams{}, 8, 3, 2)
	updated := list(db.ListStudentDecisionsParams{StudentCode: "001", Search: "W-1"}, 1, 0, 0)
	if updated.Items[0].DecisionTypeID != 16 || updated.Items[0].IsAcademicWarning {
		t.Fatalf("source type changed=%+v", updated)
	}
	history, err := s.DecisionHistory(ctx, updated.Items[0].ID, 1, 20)
	if err != nil || len(history.Items) != 2 {
		t.Fatalf("history=%+v %v", history, err)
	}
	var before, after Decision
	if err = json.Unmarshal(history.Items[0].BeforeData, &before); err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(history.Items[0].AfterData, &after); err != nil {
		t.Fatal(err)
	}
	if !before.IsAcademicWarning || after.IsAcademicWarning {
		t.Fatalf("audit flags=%+v -> %+v", before, after)
	}
}
