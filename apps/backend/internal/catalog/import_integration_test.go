package catalog

import (
	"context"
	"encoding/json"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestCatalogTemplatesImportAtomically(t *testing.T) {
	dsn := os.Getenv("CATALOG_IMPORT_TEST_DSN")
	if dsn == "" {
		t.Skip("set CATALOG_IMPORT_TEST_DSN to run catalog import integration test")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	var dbName string
	if err := pool.QueryRow(ctx, "SELECT current_database()").Scan(&dbName); err != nil || dbName != "academic360_import_verify" {
		t.Fatalf("integration test requires academic360_import_verify, got %q: %v", dbName, err)
	}
	if _, err := pool.Exec(ctx, "TRUNCATE audit_events, academic_terms, academic_years, specializations, majors, departments, student_classes, cohorts, graduate_levels, study_types, campuses, admin_auth_events, admin_sessions, admin_accounts RESTART IDENTITY CASCADE"); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, "INSERT INTO admin_accounts (id, username, password_hash) VALUES (1, 'test-admin', 'test-hash')"); err != nil {
		t.Fatal(err)
	}
	service := NewService(pool)
	resources := []string{"departments", "majors", "specializations", "cohorts", "student-classes", "academic-years", "academic-terms", "graduate-levels", "study-types", "campuses"}
	for index, resource := range resources {
		contents, err := os.ReadFile("../../../frontend/public/catalog-templates/" + resource + ".json")
		if err != nil {
			t.Fatal(err)
		}
		var rows []json.RawMessage
		if err := json.Unmarshal(contents, &rows); err != nil {
			t.Fatal(err)
		}
		preview, err := service.Import(ctx, resource, rows, false, "preview", 1)
		if err != nil || preview.Create != 1 || len(preview.Errors) != 0 {
			t.Fatalf("%s preview = %+v, %v", resource, preview, err)
		}
		var count int
		if err := pool.QueryRow(ctx, "SELECT count(*) FROM audit_events").Scan(&count); err != nil || count != index {
			t.Fatalf("preview wrote audit event for %s: count %d, %v", resource, count, err)
		}
		confirmed, err := service.Import(ctx, resource, rows, true, "confirm-"+resource, 1)
		if err != nil || confirmed.Create != 1 || len(confirmed.Errors) != 0 {
			t.Fatalf("%s confirm = %+v, %v", resource, confirmed, err)
		}
		repeat, err := service.Import(ctx, resource, rows, true, "repeat-"+resource, 1)
		if err != nil || repeat.Unchanged != 1 || repeat.Create != 0 || len(repeat.Errors) != 0 {
			t.Fatalf("%s repeat = %+v, %v", resource, repeat, err)
		}
	}
	var count int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM audit_events").Scan(&count); err != nil || count != len(resources) {
		t.Fatalf("audit count = %d, want %d: %v", count, len(resources), err)
	}
	bad := []json.RawMessage{
		json.RawMessage(`{"code":"NEW","name":"New department"}`),
		json.RawMessage(`{"code":"KHOA001","name":"Different name"}`),
	}
	result, err := service.Import(ctx, "departments", bad, true, "conflict", 1)
	if err != nil || len(result.Errors) != 1 {
		t.Fatalf("conflicting import = %+v, %v", result, err)
	}
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM departments WHERE code = 'NEW'").Scan(&count); err != nil || count != 0 {
		t.Fatalf("partial import left %d rows: %v", count, err)
	}
	missingParent := []json.RawMessage{json.RawMessage(`{"department_code":"MISSING","code":"X","name":"X"}`)}
	result, err = service.Import(ctx, "majors", missingParent, false, "missing", 1)
	if err != nil || len(result.Errors) != 1 || result.Errors[0].Field != "department_code" {
		t.Fatalf("missing parent = %+v, %v", result, err)
	}
	duplicate := []json.RawMessage{bad[0], bad[0]}
	result, err = service.Import(ctx, "departments", duplicate, false, "duplicate", 1)
	if err != nil || len(result.Errors) != 1 || result.Errors[0].Row != 2 {
		t.Fatalf("duplicate code = %+v, %v", result, err)
	}
	uncoded := []json.RawMessage{json.RawMessage(`{"major_code":"NGANH001","name":"No code"}`)}
	result, err = service.Import(ctx, "specializations", uncoded, false, "uncoded", 1)
	if err != nil || len(result.Errors) != 1 || result.Errors[0].Field != "code" {
		t.Fatalf("uncoded specialization = %+v, %v", result, err)
	}
	var termID int64
	if err := pool.QueryRow(ctx, "SELECT id FROM academic_terms WHERE code = 'HK01'").Scan(&termID); err != nil {
		t.Fatal(err)
	}
	if _, err := service.SetCurrentTerm(ctx, termID, "set-current", 1); err != nil {
		t.Fatal(err)
	}
	history, err := service.History(ctx, "academic-terms", termID, 1, 10)
	if err != nil || len(history.Items) != 2 || history.Items[0].Action != "set_current" || history.Items[0].AdminID != 1 {
		t.Fatalf("current term audit = %+v, %v", history, err)
	}
	var departmentID int64
	if err := pool.QueryRow(ctx, "SELECT id FROM departments WHERE code = 'KHOA001'").Scan(&departmentID); err != nil {
		t.Fatal(err)
	}
	change := map[string]json.RawMessage{"name": json.RawMessage(`"Renamed department"`)}
	if _, err := service.Update(ctx, "departments", departmentID, change, "manual-update", 1); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Update(ctx, "departments", departmentID, change, "manual-repeat", 1); err != nil {
		t.Fatal(err)
	}
	history, err = service.History(ctx, "departments", departmentID, 1, 10)
	if err != nil || len(history.Items) != 2 || history.Items[0].Action != "update" || history.Items[0].RequestID == nil || *history.Items[0].RequestID != "manual-update" {
		t.Fatalf("manual update audit = %+v, %v", history, err)
	}
}
