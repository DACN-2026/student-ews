package catalog

import (
	"context"
	"os"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The class filters of student data offer an advisor only the assigned classes.
func TestAssignedClassesLimitAdvisorOptions(t *testing.T) {
	dsn := os.Getenv("CATALOG_IMPORT_TEST_DSN")
	if dsn == "" {
		t.Skip("set CATALOG_IMPORT_TEST_DSN to run against academic360_import_verify")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	var dbName string
	if err := pool.QueryRow(ctx, "SELECT current_database()").Scan(&dbName); err != nil || dbName != "academic360_import_verify" {
		t.Fatalf("unsafe test database %q: %v", dbName, err)
	}
	for _, sql := range []string{
		"TRUNCATE audit_events, academic_terms, academic_years, student_classes, cohorts, admin_accounts RESTART IDENTITY CASCADE",
		"INSERT INTO admin_accounts (id, username, password_hash) VALUES (1, 'admin', 'x'), (2, 'gv', 'x')",
		"INSERT INTO cohorts (code, name) VALUES ('K47', 'Khóa 47')",
		"INSERT INTO student_classes (code, name, cohort_id) SELECT c, c, id FROM cohorts, unnest(ARRAY['A1','A2','A3']) c",
		"INSERT INTO academic_years (code) VALUES ('2031-2032'), ('2032-2033')",
		// The same class in two years counts once.
		"INSERT INTO advisor_assignments (account_id, student_class_id, academic_year_id, created_by) SELECT 2, c.id, y.id, 1 FROM student_classes c, academic_years y WHERE c.code = 'A2'",
	} {
		if _, err := pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	service := NewService(pool)
	advisor := auth.WithActor(ctx, auth.Actor{AdminID: 2, Roles: []auth.Role{auth.RoleAdvisor}})
	list := func(c context.Context, params ListParams) (string, int64) {
		t.Helper()
		page, err := service.List(c, "student-classes", params)
		if err != nil {
			t.Fatal(err)
		}
		codes := []string{}
		for _, item := range page.Items {
			for _, code := range []string{"A1", "A2", "A3"} {
				if strings.Contains(string(item), `"`+code+`"`) {
					codes = append(codes, code)
				}
			}
		}
		return strings.Join(codes, ","), page.Pagination.TotalCount
	}
	if codes, total := list(advisor, ListParams{Page: 1, PageSize: 20, Assigned: true}); codes != "A2" || total != 1 {
		t.Errorf("advisor options = %s (%d)", codes, total)
	}
	if codes, total := list(advisor, ListParams{Page: 2, PageSize: 1, Assigned: true}); codes != "" || total != 1 {
		t.Errorf("advisor second page = %s (%d)", codes, total)
	}
	// The catalog itself and full-scope accounts keep every class.
	if codes, total := list(advisor, ListParams{Page: 1, PageSize: 20}); codes != "A1,A2,A3" || total != 3 {
		t.Errorf("catalog list = %s (%d)", codes, total)
	}
	if codes, total := list(ctx, ListParams{Page: 1, PageSize: 20, Assigned: true}); codes != "A1,A2,A3" || total != 3 {
		t.Errorf("faculty options = %s (%d)", codes, total)
	}
}
