package curriculum

import (
	"context"
	"encoding/json"
	"os"
	"reflect"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestPostgresCloneFromCommonPart(t *testing.T) {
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
	cleanup := "TRUNCATE curriculum_versions,courses CASCADE; DELETE FROM specializations WHERE name='CLONE-TEST'; DELETE FROM majors WHERE code='CLONE-TEST'; DELETE FROM departments WHERE code='CLONE-TEST'; DELETE FROM cohorts WHERE code='CLONE-TEST'"
	if _, err = pool.Exec(ctx, cleanup); err != nil {
		t.Fatal(err)
	}
	defer pool.Exec(ctx, cleanup)
	if _, err = pool.Exec(ctx, "INSERT INTO admin_accounts(id,username,password_hash) VALUES(1,'curriculum-test','unused') ON CONFLICT(id) DO NOTHING"); err != nil {
		t.Fatal(err)
	}
	var majorID, cohortID, specializationID int64
	if err = pool.QueryRow(ctx, "WITH department AS (INSERT INTO departments(code,name) VALUES('CLONE-TEST','Test') RETURNING id) INSERT INTO majors(department_id,code,name) SELECT id,'CLONE-TEST','Test' FROM department RETURNING id").Scan(&majorID); err != nil {
		t.Fatal(err)
	}
	if err = pool.QueryRow(ctx, "INSERT INTO cohorts(code,name) VALUES('CLONE-TEST','Test') RETURNING id").Scan(&cohortID); err != nil {
		t.Fatal(err)
	}
	if err = pool.QueryRow(ctx, "INSERT INTO specializations(major_id,code,name) VALUES($1,'MMT','CLONE-TEST') RETURNING id", majorID).Scan(&specializationID); err != nil {
		t.Fatal(err)
	}
	s := NewService(pool)
	commit := func(r Request) Detail {
		t.Helper()
		p, err := s.Preview(ctx, r)
		if err != nil {
			t.Fatal(err)
		}
		if !p.CanCommit {
			t.Fatalf("invalid source: %+v", p.Issues)
		}
		r.Token = p.Token
		result, err := s.Commit(ctx, r, 1, "test")
		if err != nil {
			t.Fatal(err)
		}
		return result
	}
	source := func(kind, code string, items ...Item) []byte {
		raw, _ := json.Marshal(Document{Schema: "curriculum.v1", Kind: kind, Code: code, Name: code, SemesterCount: 9, DurationYears: 4.5, Strategy: "SINGLE_SOURCE", Items: items})
		return raw
	}
	row := func(semester int, code string) Item {
		return Item{Semester: semester, Code: code, Name: code, Credits: 3, Requirement: "REQUIRED", Origin: "DIRECT"}
	}
	codes := func(d Document) []string {
		result := []string{}
		for _, item := range d.Items {
			result = append(result, item.Code+"/"+item.Origin)
		}
		return result
	}
	framework := commit(Request{Kind: "FRAMEWORK", Raw: source("FRAMEWORK", "CLONE-F", row(1, "A")), Key: "framework"})
	commonRequest := Request{Kind: "APPLIED", PartOnly: true, Raw: source("APPLIED", "CLONE-C", row(1, "A"), row(5, "B")), MajorID: majorID, CohortID: cohortID, FrameworkID: framework.Version.ID, Key: "common"}
	common := commit(commonRequest)

	// A common part cannot inherit, and a specialization file is cloned from the common part.
	if _, err = s.Preview(ctx, Request{Kind: "APPLIED", PartOnly: true, Clone: true, Raw: source("APPLIED", "CLONE-X", row(1, "A")), MajorID: majorID, CohortID: cohortID, BaseID: common.Version.ID}); err == nil || !strings.Contains(err.Error(), "chuyên ngành") {
		t.Fatalf("a common part inherited: %v", err)
	}
	scope := Request{Kind: "APPLIED", PartOnly: true, MajorID: majorID, CohortID: cohortID, SpecializationID: specializationID, FrameworkID: framework.Version.ID, BaseID: common.Version.ID}
	cloneRequest := scope
	cloneRequest.Clone, cloneRequest.Key = true, "clone"
	cloneRequest.Raw = source("APPLIED", "CLONE-MMT", row(5, "BD"), row(6, "C"))
	clone := commit(cloneRequest)
	if want := []string{"A/INHERITED", "BD/REPLACED", "C/REPLACED"}; !reflect.DeepEqual(codes(clone.Document), want) {
		t.Fatalf("clone rows: %v", codes(clone.Document))
	}
	if !clone.Version.BaseID.Valid || clone.Version.BaseID.Int64 != common.Version.ID || clone.Document.BaseRevision != common.Version.Revision || clone.Document.Strategy != "CLONE_REPLACE" || !reflect.DeepEqual(clone.Document.Replacement, []int{5, 6}) {
		t.Fatalf("clone source not recorded: %+v %+v", clone.Version.BaseID, clone.Document)
	}

	// Saving without cloning keeps the rows as edited, including an adjusted copy.
	edited := clone.Document
	edited.Items[0].Origin, edited.Items[0].Credits = OriginAdjusted, 2
	editRequest := scope
	editRequest.Raw, _ = json.Marshal(edited)
	editRequest.TargetID, editRequest.ExpectedRevision, editRequest.Key = clone.Version.ID, clone.Version.Revision, "edit"
	saved := commit(editRequest)
	if want := []string{"A/ADJUSTED", "BD/REPLACED", "C/REPLACED"}; !reflect.DeepEqual(codes(saved.Document), want) || saved.Document.Items[0].Credits != 2 {
		t.Fatalf("edited rows: %v", codes(saved.Document))
	}

	// The common part changes; the clone stays as it was and warns.
	commonRequest.Raw = source("APPLIED", "CLONE-C", row(1, "A"), row(2, "N"), row(5, "B"))
	commonRequest.TargetID, commonRequest.ExpectedRevision, commonRequest.Key = common.Version.ID, common.Version.Revision, "common-2"
	common = commit(commonRequest)
	current, err := s.Get(ctx, saved.Version.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(current.Document.Items) != 3 {
		t.Fatalf("clone followed its common part: %v", codes(current.Document))
	}
	found := false
	for _, i := range current.Issues {
		found = found || strings.HasPrefix(i.Key, "base:changed:") && i.Severity == "WARNING"
	}
	if !found {
		t.Fatalf("changed common part not reported: %+v", current.Issues)
	}
	coverage, err := s.Coverage(ctx, saved.Version.ID)
	if err != nil {
		t.Fatal(err)
	}
	if coverage.Base == nil || coverage.Base.ID != common.Version.ID || coverage.Base.Revision == coverage.Base.ClonedRevision || coverage.Origins[OriginAdjusted] != 1 || coverage.Reconciliation.Total != 3 {
		t.Fatalf("coverage does not read the clone alone: %+v %+v", coverage.Base, coverage.Origins)
	}

	// Cloning again picks up the new common row and keeps the specialization's own rows.
	again := scope
	again.Clone, again.Raw = true, editRequest.Raw
	again.TargetID, again.ExpectedRevision, again.Key = saved.Version.ID, saved.Version.Revision, "clone-again"
	recloned := commit(again)
	if want := []string{"A/ADJUSTED", "N/INHERITED", "BD/REPLACED", "C/REPLACED"}; !reflect.DeepEqual(codes(recloned.Document), want) || recloned.Document.BaseRevision != common.Version.Revision {
		t.Fatalf("clone again: %v", codes(recloned.Document))
	}
}
