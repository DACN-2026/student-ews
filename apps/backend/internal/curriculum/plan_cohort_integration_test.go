package curriculum

import (
	"context"
	"encoding/json"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

// A plan names its cohort by intake ("DHCQ2024"); the catalog code adds the course ("DHCQ2024-K48").
func TestPlanFileNamesItsCohortByIntake(t *testing.T) {
	dsn := os.Getenv("CURRICULUM_TEST_DSN")
	if dsn == "" {
		t.Skip("set CURRICULUM_TEST_DSN to academic360_test with search_path=curriculum_verify")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal("invalid test DSN")
	}
	if cfg.ConnConfig.Database != "academic360_test" || cfg.ConnConfig.RuntimeParams["search_path"] != "curriculum_verify" {
		t.Fatal("test requires academic360_test and search_path=curriculum_verify")
	}
	ctx := context.Background()
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	cleanup := "TRUNCATE curriculum_versions CASCADE; DELETE FROM majors WHERE code='INTAKE-T'; DELETE FROM departments WHERE code='INTAKE-T'; DELETE FROM cohorts WHERE code='INTAKE-T-K01'; DELETE FROM academic_terms WHERE code='HK-INTAKE'; DELETE FROM academic_years WHERE code='2093-2094'"
	if _, err = pool.Exec(ctx, cleanup); err != nil {
		t.Fatal(err)
	}
	defer pool.Exec(ctx, cleanup)
	var major, cohort, term, framework, base int64
	insert := func(target *int64, query string, args ...any) {
		t.Helper()
		if err := pool.QueryRow(ctx, query, args...).Scan(target); err != nil {
			t.Fatal(err)
		}
	}
	insert(&major, "WITH d AS (INSERT INTO departments(code,name) VALUES('INTAKE-T','Test') RETURNING id) INSERT INTO majors(department_id,code,name) SELECT id,'INTAKE-T','Test' FROM d RETURNING id")
	insert(&cohort, "INSERT INTO cohorts(code,name) VALUES('INTAKE-T-K01','Test') RETURNING id")
	insert(&term, "WITH y AS (INSERT INTO academic_years(code) VALUES('2093-2094') RETURNING id) INSERT INTO academic_terms(academic_year_id,code) SELECT id,'HK-INTAKE' FROM y RETURNING id")
	version := `INSERT INTO curriculum_versions(kind,code,name,version,revision,status,major_id,cohort_id,framework_id,document,snapshot)
 VALUES($1,$2,$2,1,1,'PUBLISHED',$3,$4,$5,'{"items":[]}','{}') RETURNING id`
	insert(&framework, version, "FRAMEWORK", "INTAKE-F", major, nil, nil)
	insert(&base, version, "APPLIED", "INTAKE-A", major, cohort, framework)
	check := func(intake string) error {
		t.Helper()
		tx, err := pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback(ctx)
		raw, _ := json.Marshal(Document{Schema: "curriculum.v1", Kind: "PLAN", PlanTrack: "COMMON", CohortCode: intake})
		return validateReferences(ctx, tx, &Request{Kind: "PLAN", Raw: raw, BaseID: base, AcademicTermID: term})
	}
	for _, intake := range []string{"INTAKE-T", "INTAKE-T-K01", ""} {
		if err := check(intake); err != nil {
			t.Fatalf("%q: %v", intake, err)
		}
	}
	for _, intake := range []string{"INTAKE", "INTAKE-T-K02"} {
		if err := check(intake); err == nil {
			t.Fatalf("%q: another cohort was accepted", intake)
		}
	}
}
