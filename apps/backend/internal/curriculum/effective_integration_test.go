package curriculum

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestPublishingReplacesEffectiveCurriculum(t *testing.T) {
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
	cleanup := "TRUNCATE curriculum_versions,courses CASCADE; DELETE FROM majors WHERE code='EFFECTIVE-TEST'; DELETE FROM departments WHERE code='EFFECTIVE-TEST'; DELETE FROM cohorts WHERE code='EFFECTIVE-TEST'; DELETE FROM academic_terms WHERE code='HK-EFFECTIVE'; DELETE FROM academic_years WHERE code='2091-2092'"
	if _, err = pool.Exec(ctx, cleanup); err != nil {
		t.Fatal(err)
	}
	defer pool.Exec(ctx, cleanup)
	if _, err = pool.Exec(ctx, "INSERT INTO admin_accounts(id,username,password_hash) VALUES(1,'curriculum-test','unused') ON CONFLICT(id) DO NOTHING"); err != nil {
		t.Fatal(err)
	}
	var majorID, cohortID int64
	if err = pool.QueryRow(ctx, "WITH department AS (INSERT INTO departments(code,name) VALUES('EFFECTIVE-TEST','Test') RETURNING id) INSERT INTO majors(department_id,code,name) SELECT id,'EFFECTIVE-TEST','Test' FROM department RETURNING id").Scan(&majorID); err != nil {
		t.Fatal(err)
	}
	if err = pool.QueryRow(ctx, "INSERT INTO cohorts(code,name) VALUES('EFFECTIVE-TEST','Test') RETURNING id").Scan(&cohortID); err != nil {
		t.Fatal(err)
	}
	var termID int64
	if err = pool.QueryRow(ctx, "WITH y AS (INSERT INTO academic_years(code) VALUES('2091-2092') RETURNING id) INSERT INTO academic_terms(academic_year_id,code) SELECT id,'HK-EFFECTIVE' FROM y RETURNING id").Scan(&termID); err != nil {
		t.Fatal(err)
	}
	s := NewService(pool)
	source := func(kind, code string) []byte {
		return []byte(fmt.Sprintf(`{"schema_version":"curriculum.v1","kind":%q,"code":%q,"name":%q,"semester_count":8,"duration_years":4,"graduation_credits":3,"strategy":"SINGLE_SOURCE","framework_evidence":"","items":[{"position":0,"semester":1,"course_code":"20CT1101","course_name":"A","credits":3,"requirement":"REQUIRED","origin":"DIRECT","is_non_accumulating":false}]}`, kind, code, code))
	}
	commit := func(r Request) Detail {
		t.Helper()
		p, err := s.Preview(ctx, r)
		if err != nil {
			t.Fatal(err)
		}
		r.Token = p.Token
		result, err := s.Commit(ctx, r, 1, "test")
		if err != nil {
			t.Fatal(err)
		}
		return result
	}
	act := func(d Detail, m Mutation) Detail {
		t.Helper()
		m.ExpectedRevision = d.Version.Revision
		result, err := s.Mutate(ctx, d.Version.ID, m, 1, "test")
		if err != nil {
			t.Fatal(err)
		}
		return result
	}
	publish := func(d Detail) Detail {
		t.Helper()
		for _, action := range []string{"submit", "approve", "publish"} {
			d = act(d, Mutation{Action: action})
		}
		return d
	}
	publishApplied := func(code string) Detail {
		t.Helper()
		framework, err := db.New(pool).ListCurriculumVersions(ctx, db.ListCurriculumVersionsParams{Kind: "FRAMEWORK", PageLimit: 1})
		if err != nil {
			t.Fatal(err)
		}
		applied := commit(Request{Kind: "APPLIED", PartOnly: true, Raw: source("APPLIED", code), MajorID: majorID, CohortID: cohortID, FrameworkID: framework[0].ID, Key: code})
		return publish(act(applied, Mutation{Action: "mapping_quick", ItemIndexes: []int{0}, MappingType: "SAME"}))
	}
	publish(commit(Request{Kind: "FRAMEWORK", Raw: source("FRAMEWORK", "EFFECTIVE-F"), Key: "framework"}))
	first := publishApplied("EFFECTIVE-A")
	plan := commit(Request{Kind: "PLAN", Track: "COMMON", Raw: []byte(`{"schema_version":"curriculum.v1","kind":"PLAN","plan_track":"COMMON","semester":1,"code":"EFFECTIVE-P","name":"Plan","strategy":"SINGLE_SOURCE","items":[{"position":0,"semester":1,"course_code":"20CT1101","course_name":"Renamed","credits":3,"requirement":"REQUIRED","origin":"DIRECT","is_non_accumulating":false,"continuous_assessment_percent":40,"final_exam_percent":50}]}`), BaseID: first.Version.ID, AcademicTermID: termID, Key: "plan"})
	if _, err = s.Mutate(ctx, plan.Version.ID, Mutation{ExpectedRevision: plan.Version.Revision, Action: "resolve", IssueKey: "row:0:assessment"}, 1, "test"); err == nil {
		t.Fatal("warning confirmed without a reason")
	}
	plan = act(plan, Mutation{Action: "resolve", IssueKey: "row:0:assessment", Reason: "Source table"})
	appliedItems, err := db.New(pool).ListCurriculumItems(ctx, first.Version.ID)
	if err != nil {
		t.Fatal(err)
	}
	plan = act(plan, Mutation{Action: "plan_mapping", ItemIndex: 0, AppliedItemIDs: []int64{appliedItems[0].ID}})
	plan = publish(plan)

	second := publishApplied("EFFECTIVE-B")
	if second.Version.Status != "PUBLISHED" {
		t.Fatal(second.Version.Status)
	}
	replaced, err := s.Get(ctx, first.Version.ID)
	if err != nil {
		t.Fatal(err)
	}
	if replaced.Version.Status != "ARCHIVED" || len(replaced.Version.Snapshot) == 0 {
		t.Fatalf("previous curriculum stayed effective: %s", replaced.Version.Status)
	}
	history, err := s.History(ctx, first.Version.ID)
	if err != nil || len(history) == 0 {
		t.Fatal("replacement was not audited", err)
	}
	stillValid, err := s.Get(ctx, plan.Version.ID)
	if err != nil {
		t.Fatal(err)
	}
	for _, problem := range stillValid.Issues {
		if problem.Severity == "BLOCKER" {
			t.Fatalf("published plan gained a blocker: %+v", problem)
		}
	}
	_, err = pool.Exec(ctx, "UPDATE curriculum_versions SET status='PUBLISHED' WHERE id=$1", first.Version.ID)
	var pgerr *pgconn.PgError
	if !errors.As(err, &pgerr) || pgerr.Code != "23505" {
		t.Fatalf("database allowed two effective curricula: %v", err)
	}
}
