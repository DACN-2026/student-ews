package students

import (
	"context"
	"encoding/json"
	"errors"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"os"
	"strings"
	"testing"
)

func TestTuitionImportsAndQueries(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	s := NewService(pool)
	if _, err := pool.Exec(ctx, `INSERT INTO students(student_id,overview_data,is_in_class) VALUES ('9990004','{"StudentNameWithoutID":"Nguyễn An"}',false),('002','{}',true)`); err != nil {
		t.Fatal(err)
	}
	sample, err := os.ReadFile("../../../../docs/import-json-structures/08-quan-ly-chinh-sach-mien-giam.md")
	if err != nil {
		t.Fatal(err)
	}
	body := strings.Split(strings.Split(string(sample), "```json")[1], "```")[0]
	var rows []json.RawMessage
	if err = json.Unmarshal([]byte(body), &rows); err != nil {
		t.Fatal(err)
	}
	run := func(rows []json.RawMessage, confirm bool, token string) TuitionExemptionImportResult {
		t.Helper()
		r, e := s.ImportTuitionExemptions(ctx, rows, confirm, token, "test", 1)
		if e != nil {
			t.Fatal(e)
		}
		return r
	}
	count := func(want int) {
		t.Helper()
		var n int
		if e := pool.QueryRow(ctx, "SELECT count(*) FROM student_tuition_exemptions").Scan(&n); e != nil || n != want {
			t.Fatalf("count=%d want=%d err=%v", n, want, e)
		}
	}
	p := run(rows, false, "")
	if p.Create != 4 || len(p.Errors) > 0 || p.PreviewToken == "" {
		t.Fatal(p)
	}
	count(0)
	if r := run(rows, true, ""); r.Confirmed || !r.NeedsConfirmation {
		t.Fatal(r)
	}
	if r := run(rows, true, p.PreviewToken); !r.Confirmed {
		t.Fatal(r)
	}
	count(4)
	list, e := s.ListTuitionExemptions(ctx, db.ListTuitionExemptionsParams{StudentCode: "9990004", PageLimit: 2}, 1)
	if e != nil || len(list.Items) != 2 || list.Pagination.TotalCount != 4 || list.Items[0].FeeObjectID != 8930 || list.Items[0].Name != "Nguyễn An" {
		t.Fatalf("list=%+v %v", list, e)
	}
	id := list.Items[0].ID
	before, e := s.GetTuitionExemption(ctx, id)
	if e != nil {
		t.Fatal(e)
	}
	p = run(rows, false, "")
	if r := run(rows, true, p.PreviewToken); !r.Confirmed || r.Unchanged != 4 {
		t.Fatal(r)
	}
	after, e := s.GetTuitionExemption(ctx, id)
	if e != nil || before.UpdatedAt != after.UpdatedAt {
		t.Fatalf("no-op changed timestamp: %v", e)
	}
	history, e := s.TuitionExemptionHistory(ctx, id, 1, 20)
	if e != nil || history.Pagination.TotalCount != 1 {
		t.Fatalf("history=%+v %v", history, e)
	}
	var a TuitionExemptionSource
	_ = json.Unmarshal(rows[0], &a)
	a.Coefficient = "70.5 %"
	incoming := exemptionRows(a)
	stale := run(incoming, false, "")
	other := a
	other.DecisionNumber = "Correction"
	p = run(exemptionRows(other), false, "")
	if r := run(exemptionRows(other), true, p.PreviewToken); !r.Confirmed {
		t.Fatal(r)
	}
	if r := run(incoming, true, stale.PreviewToken); r.Confirmed || !r.NeedsConfirmation {
		t.Fatal(r)
	}
	p = run(incoming, false, "")
	if r := run(incoming, true, p.PreviewToken); !r.Confirmed || r.Update != 1 {
		t.Fatal(r)
	}
	count(4)
	after, e = s.GetTuitionExemption(ctx, id)
	if e != nil || after.CoefficientBasisPoints != 7050 {
		t.Fatalf("points=%+v %v", after, e)
	}
	history, e = s.TuitionExemptionHistory(ctx, id, 1, 2)
	if e != nil || history.Pagination.TotalCount != 3 || len(history.Items) != 2 || history.Items[0].Action != "import_update" {
		t.Fatalf("history=%+v %v", history, e)
	}
	var snapshot TuitionExemption
	_ = json.Unmarshal(history.Items[0].AfterData, &snapshot)
	if snapshot.StudentID != "9990004" {
		t.Fatal("missing MSSV in audit")
	}
	a.FeeObjectID = 999
	a.FeeObjectDicID = "OTHER"
	b := a
	b.StudentID = "002"
	p = run(exemptionRows(a, b), false, "")
	if r := run(exemptionRows(a, b), true, p.PreviewToken); !r.Confirmed || r.Create != 2 {
		t.Fatal(r)
	}
	count(6)
	cats, e := s.TuitionExemptionCategories(ctx)
	if e != nil || len(cats) != 2 {
		t.Fatalf("categories=%+v %v", cats, e)
	}
	list, e = s.ListTuitionExemptions(ctx, db.ListTuitionExemptionsParams{FeeObjectDicID: "OTHER", YearStudy: "2025-2026", TermID: "HK02", Search: "Nguyễn", PageLimit: 20}, 1)
	if e != nil || len(list.Items) != 1 || list.Items[0].StudentID != "9990004" {
		t.Fatalf("filtered=%+v %v", list, e)
	}
	if r := run(exemptionRows(a, a), true, ""); len(r.Errors) != 1 || r.Confirmed {
		t.Fatal(r)
	}
	missing := a
	missing.StudentID = "MISSING"
	newRow := a
	newRow.FeeObjectID = 1000
	if r := run(exemptionRows(newRow, missing), true, ""); len(r.Errors) != 1 || r.Confirmed {
		t.Fatal(r)
	}
	count(6)
	if _, e = s.ListTuitionExemptions(ctx, db.ListTuitionExemptionsParams{TermID: "HK01", PageLimit: 20}, 1); !errors.Is(e, ErrInvalid) {
		t.Fatal(e)
	}
	if _, e = s.ListTuitionExemptions(ctx, db.ListTuitionExemptionsParams{StudentCode: "MISSING", PageLimit: 20}, 1); !errors.Is(e, pgx.ErrNoRows) {
		t.Fatal(e)
	}
	if _, e = s.GetTuitionExemption(ctx, 999999); !errors.Is(e, pgx.ErrNoRows) {
		t.Fatal(e)
	}
	// Audit failure must roll back a valid data write.
	_, e = pool.Exec(ctx, `CREATE FUNCTION reject_tuition_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.entity_type='student_tuition_exemption' THEN RAISE EXCEPTION 'audit failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER reject_tuition_audit BEFORE INSERT ON audit_events FOR EACH ROW EXECUTE FUNCTION reject_tuition_audit()`)
	if e != nil {
		t.Fatal(e)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), "DROP TRIGGER IF EXISTS reject_tuition_audit ON audit_events; DROP FUNCTION IF EXISTS reject_tuition_audit()")
	})
	p = run(exemptionRows(newRow), false, "")
	if _, e = s.ImportTuitionExemptions(ctx, exemptionRows(newRow), true, p.PreviewToken, "test", 1); e == nil {
		t.Fatal("expected audit failure")
	}
	count(6)
	_, e = pool.Exec(ctx, "DROP TRIGGER reject_tuition_audit ON audit_events; DROP FUNCTION reject_tuition_audit()")
	if e != nil {
		t.Fatal(e)
	}
	p = run([]json.RawMessage{}, false, "")
	if r := run([]json.RawMessage{}, true, p.PreviewToken); !r.Confirmed {
		t.Fatal(r)
	}
	count(6)
	student, e := s.Get(ctx, "9990004")
	if e != nil || student.IsInClass {
		t.Fatalf("student changed by exemption import: %+v %v", student, e)
	}
	if _, e = s.Import(ctx, "overview", []json.RawMessage{json.RawMessage(`{"StudentID":"9990004","StudentName":"Tên mới"}`)}, true, "profile", 1); e != nil {
		t.Fatal(e)
	}
	count(6)

}

func TestConcurrentTuitionConfirmsDoNotDuplicate(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	s := NewService(pool)
	if _, err := pool.Exec(ctx, "INSERT INTO students(student_id) VALUES ('001')"); err != nil {
		t.Fatal(err)
	}
	rows := exemptionRows(exemptionFixture("001", 8930))
	preview, err := s.ImportTuitionExemptions(ctx, rows, false, "", "preview", 1)
	if err != nil {
		t.Fatal(err)
	}
	type outcome struct {
		result TuitionExemptionImportResult
		err    error
	}
	results := make(chan outcome, 2)
	for i := 0; i < 2; i++ {
		go func() {
			r, e := s.ImportTuitionExemptions(ctx, rows, true, preview.PreviewToken, "concurrent", 1)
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
	if err = pool.QueryRow(ctx, "SELECT count(*) FROM student_tuition_exemptions").Scan(&count); err != nil || count != 1 {
		t.Fatalf("count=%d err=%v", count, err)
	}
}
