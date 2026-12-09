package curriculum

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestPostgresCurriculumLifecycle(t *testing.T) {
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
	_, err = pool.Exec(ctx, "TRUNCATE curriculum_versions,courses CASCADE")
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Exec(ctx, "TRUNCATE curriculum_versions,courses CASCADE")
	_, err = pool.Exec(ctx, "INSERT INTO admin_accounts(id,username,password_hash) VALUES(1,'curriculum-test','unused') ON CONFLICT(id) DO NOTHING")
	if err != nil {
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
			t.Fatalf("invalid fixture: %+v", p.Issues)
		}
		r.Token = p.Token
		result, err := s.Commit(ctx, r, 1, "test")
		if err != nil {
			t.Fatal(err)
		}
		return result
	}
	baseRequest := Request{Kind: "APPLIED", Raw: fixture(t, "applied-curriculum-cq22ct-import.json"), Key: "base"}
	base := commit(baseRequest)
	if len(base.Document.Items) != 48 {
		t.Fatal(len(base.Document.Items))
	}
	p, err := s.Preview(ctx, baseRequest)
	if err != nil {
		t.Fatal(err)
	}
	baseRequest.Token = p.Token
	again, err := s.Commit(ctx, baseRequest, 1, "retry")
	if err != nil || again.Version.ID != base.Version.ID {
		t.Fatal("idempotency failed", err)
	}
	specialization := Request{Kind: "APPLIED", Raw: fixture(t, "applied-curriculum-cq22ct-pm-import.json"), BaseID: base.Version.ID, Key: "pm"}
	pm := commit(specialization)
	if len(pm.Document.Items) != 64 {
		t.Fatal(len(pm.Document.Items))
	}
	if pm.Version.Status != "DRAFT" {
		t.Fatal(pm.Version.Status)
	}
	// A stale client preview must never overwrite a changed revision.
	updated := baseRequest
	updated.Key = "base-update"
	updated.TargetID = base.Version.ID
	updated.ExpectedRevision = base.Version.Revision
	previewBefore, err := s.Preview(ctx, specialization)
	if err != nil {
		t.Fatal(err)
	}
	_ = commit(updated)
	specialization.Key = "pm-stale"
	specialization.Token = previewBefore.Token
	if _, err = s.Commit(ctx, specialization, 1, "stale"); err == nil {
		t.Fatal("stale composition preview committed")
	}
	// Derived programs remain pinned to the source revision's stored effective rows.
	still, err := s.Get(ctx, pm.Version.ID)
	if err != nil || len(still.Document.Items) != 64 {
		t.Fatal(err)
	}
	_, err = s.Mutate(ctx, pm.Version.ID, Mutation{ExpectedRevision: pm.Version.Revision, Action: "submit"}, 1, "submit")
	if err != nil {
		t.Fatal(err)
	}
	_, err = s.Mutate(ctx, pm.Version.ID, Mutation{ExpectedRevision: pm.Version.Revision + 1, Action: "approve"}, 1, "approve")
	var blocked *Error
	if !errors.As(err, &blocked) || blocked.Status != 422 {
		t.Fatalf("expected publication blocker, got %v", err)
	}
	// A valid framework can be published, then edited only through a new version.
	credit := 3.0
	doc := Document{Schema: "curriculum.v1", Kind: "FRAMEWORK", Code: "TEST-FRAMEWORK", Name: "Test framework", SemesterCount: 8, Strategy: "SINGLE_SOURCE", GraduationCredits: &credit, FrameworkEvidence: "Test decision", Items: []Item{{Code: "TEST101", Name: "Test", Credits: 3, Requirement: "REQUIRED", Origin: "DIRECT"}}}
	doc.Items = append(doc.Items, Item{Code: "UNLISTED", Name: "Another required course", Credits: 3, Track: "SOFTWARE_ENGINEERING", Requirement: "REQUIRED", Origin: "DIRECT"})
	doc.Selections = []Selection{{Code: "FRAMEWORK-CHOICE", Track: "SOFTWARE_ENGINEERING", Minimum: &credit, Eligible: []string{"UNLISTED"}}}
	raw, _ := json.Marshal(doc)
	framework := commit(Request{Kind: "FRAMEWORK", Raw: raw, Key: "framework"})
	for _, action := range []string{"submit", "approve", "publish"} {
		framework, err = s.Mutate(ctx, framework.Version.ID, Mutation{ExpectedRevision: framework.Version.Revision, Action: action}, 1, action)
		if err != nil {
			t.Fatal(err)
		}
	}
	if framework.Version.Snapshot == nil {
		t.Fatal("snapshot missing")
	}
	edit := Request{Kind: "FRAMEWORK", Raw: raw, Key: "edit-published", TargetID: framework.Version.ID, ExpectedRevision: framework.Version.Revision}
	if _, err = s.Preview(ctx, edit); err == nil {
		t.Fatal("published version editable")
	}
	// A new elective is added to an elective group of the framework; courses of the framework and
	// required rows are not.
	additionDoc := doc
	additionDoc.Kind, additionDoc.Code, additionDoc.SemesterCount = "APPLIED", "TEST-ADDITION", 8
	additionDoc.Items = []Item{{Code: "TEST101D", Name: "Test", Credits: 3, Requirement: "ELECTIVE", Semester: 1, Origin: "DIRECT"}, {Code: "NEW201", Name: "New elective", Credits: 3, Requirement: "ELECTIVE", Semester: 2, Origin: "DIRECT"}, {Code: "NEW202", Name: "New required", Credits: 3, Requirement: "REQUIRED", Semester: 2, Origin: "DIRECT"}}
	additionRaw, _ := json.Marshal(additionDoc)
	addition := commit(Request{Kind: "APPLIED", PartOnly: true, Raw: additionRaw, FrameworkID: framework.Version.ID, Key: "addition"})
	add := func(index int, group string) (Detail, error) {
		return s.Mutate(ctx, addition.Version.ID, Mutation{ExpectedRevision: addition.Version.Revision, Action: "mapping", ItemIndex: index, MappingType: MappingAddition, SelectionCode: group, MappingStatus: "CONFIRMED_EQUIVALENT"}, 1, "addition")
	}
	for _, rejected := range []struct {
		index int
		group string
	}{{0, "FRAMEWORK-CHOICE"}, {2, "FRAMEWORK-CHOICE"}, {1, "MISSING"}} {
		if _, err = add(rejected.index, rejected.group); err == nil {
			t.Fatalf("addition accepted: %+v", rejected)
		}
	}
	addition, err = add(1, "FRAMEWORK-CHOICE")
	if err != nil {
		t.Fatal(err)
	}
	if m := addition.Mappings[0]; m.FrameworkItemID.Valid || m.FrameworkSelectionCode.String != "FRAMEWORK-CHOICE" {
		t.Fatalf("addition stored: %+v", m)
	}
	for _, i := range addition.Issues {
		if i.Key == "mapping:1" {
			t.Fatal("approved addition still blocks publication")
		}
	}
	// Quick approval is atomic, revision guarded, and preserves completed decisions.
	appliedDoc := doc
	appliedDoc.Kind = "APPLIED"
	appliedDoc.Code = "TEST-QUICK"
	appliedDoc.Items = append([]Item(nil), doc.Items[:1]...)
	appliedDoc.Items[0].Semester = 1
	appliedDoc.SemesterCount = 9
	wrongCredits := 999.0
	appliedDoc.GraduationCredits = &wrongCredits
	appliedRaw, _ := json.Marshal(appliedDoc)
	quick := commit(Request{Kind: "APPLIED", Raw: appliedRaw, FrameworkID: framework.Version.ID, Key: "quick"})
	if quick.Document.GraduationCredits == nil || *quick.Document.GraduationCredits != credit {
		t.Fatal("graduation credits must come from the linked framework")
	}
	decision := Mutation{ExpectedRevision: quick.Version.Revision, Action: "mapping_quick", ItemIndexes: []int{0, 99}, MappingType: "SAME", Evidence: "Test decision"}
	if _, err = s.Mutate(ctx, quick.Version.ID, decision, 1, "invalid-batch"); err == nil {
		t.Fatal("invalid batch accepted")
	}
	unchanged, err := s.Get(ctx, quick.Version.ID)
	if err != nil || len(unchanged.Mappings) != 0 || unchanged.Version.Revision != quick.Version.Revision {
		t.Fatal("failed batch changed data", err)
	}
	decision.ItemIndexes = []int{0}
	approved, err := s.Mutate(ctx, quick.Version.ID, decision, 1, "quick")
	if err != nil || len(approved.Mappings) != 1 || approved.Mappings[0].MappingType != "SAME" || approved.Mappings[0].Status != "CONFIRMED_EQUIVALENT" {
		t.Fatal("quick approval failed", err)
	}
	if _, err = s.Mutate(ctx, quick.Version.ID, decision, 1, "stale"); err == nil {
		t.Fatal("stale quick approval accepted")
	}
	decision.ExpectedRevision = approved.Version.Revision
	if _, err = s.Mutate(ctx, quick.Version.ID, decision, 1, "already-approved"); err == nil {
		t.Fatal("completed decision overwritten")
	}
	// Retain decisions for unchanged rows when rows shift, and invalidate changed rows.
	changed := appliedDoc
	changed.Items = append([]Item{{Code: "EXTRA", Name: "Extra", Credits: 2, Semester: 2, Requirement: "REQUIRED", Origin: "DIRECT"}}, appliedDoc.Items...)
	changedRaw, _ := json.Marshal(changed)
	retained := commit(Request{Kind: "APPLIED", PartOnly: true, Raw: changedRaw, FrameworkID: framework.Version.ID, TargetID: quick.Version.ID, ExpectedRevision: approved.Version.Revision, Key: "shift-row"})
	if len(retained.Mappings) != 1 || retained.Mappings[0].ItemIndex != 1 || retained.Mappings[0].Evidence != decision.Evidence {
		t.Fatal("unchanged shifted row lost its decision")
	}
	changed.Items[1].Name = "Updated name"
	changedRaw, _ = json.Marshal(changed)
	invalidated := commit(Request{Kind: "APPLIED", PartOnly: true, Raw: changedRaw, FrameworkID: framework.Version.ID, TargetID: quick.Version.ID, ExpectedRevision: retained.Version.Revision, Key: "change-row"})
	if len(invalidated.Mappings) != 0 {
		t.Fatal("changed row retained a stale decision")
	}
	restored := commit(Request{Kind: "APPLIED", PartOnly: true, Raw: appliedRaw, FrameworkID: framework.Version.ID, TargetID: quick.Version.ID, ExpectedRevision: invalidated.Version.Revision, Key: "restore-row"})
	decision.ExpectedRevision = restored.Version.Revision
	approved, err = s.Mutate(ctx, quick.Version.ID, decision, 1, "approve-restored")
	if err != nil {
		t.Fatal(err)
	}

	// Import each specialization file independently, preserving all its source rows.
	for _, fixtureName := range []string{"applied-curriculum-cq22ct-pm-import.json", "applied-curriculum-cq22ct-mmt-import.json"} {
		part := commit(Request{Kind: "APPLIED", PartOnly: true, Raw: fixture(t, fixtureName), FrameworkID: framework.Version.ID, Key: "part-" + fixtureName})
		if len(part.Document.Items) != 29 || part.Version.BaseID.Valid || part.Document.Strategy != "SINGLE_SOURCE" {
			t.Fatalf("part was unexpectedly composed: %s", fixtureName)
		}
	}
	// An unbranched base program can be approved without a specialization.
	var majorID, cohortID int64
	if err = pool.QueryRow(ctx, "WITH department AS (INSERT INTO departments(code,name) VALUES('CURRICULUM-TEST','Test') RETURNING id) INSERT INTO majors(department_id,code,name) SELECT id,'CURRICULUM-TEST','Test' FROM department RETURNING id").Scan(&majorID); err != nil {
		t.Fatal(err)
	}
	defer pool.Exec(ctx, "TRUNCATE curriculum_versions CASCADE; DELETE FROM majors WHERE code='CURRICULUM-TEST'; DELETE FROM departments WHERE code='CURRICULUM-TEST'; DELETE FROM cohorts WHERE code='CURRICULUM-TEST'")
	if err = pool.QueryRow(ctx, "INSERT INTO cohorts(code,name) VALUES('CURRICULUM-TEST','Test') RETURNING id").Scan(&cohortID); err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, "UPDATE curriculum_versions SET major_id=$2,cohort_id=$3 WHERE id=$1", quick.Version.ID, majorID, cohortID); err != nil {
		t.Fatal(err)
	}
	for _, action := range []string{"submit", "approve", "publish"} {
		approved, err = s.Mutate(ctx, quick.Version.ID, Mutation{ExpectedRevision: approved.Version.Revision, Action: action}, 1, action)
		if err != nil {
			t.Fatalf("base program %s without specialization: %v", action, err)
		}
	}
	if approved.Version.SpecializationID.Valid || approved.Version.Status != "PUBLISHED" {
		t.Fatal("base program publication incorrectly requires specialization")
	}
	var termID, specializationID int64
	defer pool.Exec(ctx, "TRUNCATE curriculum_versions CASCADE; DELETE FROM specializations WHERE code='MMT'; DELETE FROM academic_terms WHERE code='HK-TEST'; DELETE FROM academic_years WHERE code='2090-2091'")
	if err = pool.QueryRow(ctx, "WITH y AS (INSERT INTO academic_years(code) VALUES('2090-2091') RETURNING id) INSERT INTO academic_terms(academic_year_id,code) SELECT id,'HK-TEST' FROM y RETURNING id").Scan(&termID); err != nil {
		t.Fatal(err)
	}
	if err = pool.QueryRow(ctx, "INSERT INTO specializations(major_id,code,name) VALUES($1,'MMT','Mạng máy tính') RETURNING id", majorID).Scan(&specializationID); err != nil {
		t.Fatal(err)
	}
	// Plans inherit scope and approved applied mappings; differences require confirmation.
	planDoc := Document{Schema: "curriculum.v1", Kind: "PLAN", PlanTrack: "COMMON", Semester: 1, Code: "TEST-PLAN-COMMON", Name: "Common plan", SemesterCount: 9, DurationYears: 4.5, Strategy: "SINGLE_SOURCE",
		Items: []Item{{Code: "TEST101", Name: "Test", Credits: 4, Semester: 1, Track: "COMMON", Requirement: "REQUIRED", Origin: "DIRECT"}}}
	planRaw, _ := json.Marshal(planDoc)
	commonPlan := commit(Request{Kind: "PLAN", Track: "COMMON", Raw: planRaw, BaseID: quick.Version.ID, AcademicTermID: termID, Key: "plan-common"})
	if commonPlan.Version.CohortID.Int64 != cohortID || commonPlan.Version.FrameworkID.Int64 != framework.Version.ID || len(commonPlan.PlanMatches) != 1 || commonPlan.PlanMatches[0].Status != "CHANGED" {
		t.Fatal("plan scope or difference detection failed", commonPlan.PlanMatches)
	}
	review, err := s.Mutate(ctx, commonPlan.Version.ID, Mutation{ExpectedRevision: commonPlan.Version.Revision, Action: "submit"}, 1, "plan-submit")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.Mutate(ctx, commonPlan.Version.ID, Mutation{ExpectedRevision: review.Version.Revision, Action: "approve"}, 1, "plan-block"); err == nil {
		t.Fatal("unreconciled plan approved")
	}
	commonPlan, err = s.Mutate(ctx, commonPlan.Version.ID, Mutation{ExpectedRevision: review.Version.Revision, Action: "return"}, 1, "plan-return")
	if err != nil {
		t.Fatal(err)
	}
	var appliedItemID int64
	if err = pool.QueryRow(ctx, "SELECT id FROM curriculum_items WHERE version_id=$1 AND position=0", quick.Version.ID).Scan(&appliedItemID); err != nil {
		t.Fatal(err)
	}
	confirmation := Mutation{ExpectedRevision: commonPlan.Version.Revision, Action: "plan_mapping", ItemIndex: 0, AppliedItemIDs: []int64{appliedItemID}, Evidence: "Confirmed plan credits"}
	commonPlan, err = s.Mutate(ctx, commonPlan.Version.ID, confirmation, 1, "plan-confirm")
	if err != nil {
		t.Fatal(err)
	}
	if commonPlan.PlanMatches[0].Status != "CONFIRMED" || commonPlan.PlanMatches[0].Method != "MANUAL" {
		t.Fatal("plan confirmation failed")
	}
	if _, err = s.Mutate(ctx, commonPlan.Version.ID, confirmation, 1, "stale-plan-confirm"); err == nil {
		t.Fatal("stale plan confirmation accepted")
	}

	// A shifted unchanged row retains its confirmation.
	planDoc.Items = append([]Item{{Code: "EXTRA-PLAN", Name: "Extra plan course", Credits: 3, Semester: 1, Track: "COMMON", Requirement: "REQUIRED", Origin: "DIRECT"}}, planDoc.Items...)
	planRaw, _ = json.Marshal(planDoc)
	commonPlan = commit(Request{Kind: "PLAN", Track: "COMMON", Raw: planRaw, BaseID: quick.Version.ID, AcademicTermID: termID, TargetID: commonPlan.Version.ID, ExpectedRevision: commonPlan.Version.Revision, Key: "plan-shift"})
	if commonPlan.PlanMatches[0].Status != "NOT_FOUND" || commonPlan.PlanMatches[1].Method != "MANUAL" || commonPlan.PlanMatches[1].Status != "CONFIRMED" {
		t.Fatal("plan lost confirmation after row shift")
	}
	commonPlan, err = s.Mutate(ctx, commonPlan.Version.ID, Mutation{ExpectedRevision: commonPlan.Version.Revision, Action: "plan_mapping", ItemIndex: 0, AppliedItemIDs: []int64{appliedItemID}, Evidence: "Extra course satisfies the same applied requirement"}, 1, "plan-extra")
	if err != nil {
		t.Fatal(err)
	}
	for _, action := range []string{"submit", "approve", "publish"} {
		commonPlan, err = s.Mutate(ctx, commonPlan.Version.ID, Mutation{ExpectedRevision: commonPlan.Version.Revision, Action: action}, 1, action)
		if err != nil {
			t.Fatal("confirmed plan publication failed", err)
		}
	}

	branchDoc := appliedDoc
	branchDoc.Code = "TEST-NETWORK"
	branchRaw, _ := json.Marshal(branchDoc)
	branchBase := commit(Request{Kind: "APPLIED", PartOnly: true, Raw: branchRaw, FrameworkID: framework.Version.ID, MajorID: majorID, CohortID: cohortID, SpecializationID: specializationID, Key: "network-base"})
	branchBase, err = s.Mutate(ctx, branchBase.Version.ID, Mutation{ExpectedRevision: branchBase.Version.Revision, Action: "mapping_quick", ItemIndexes: []int{0}, MappingType: "SAME", Evidence: "Decision"}, 1, "network-map")
	if err != nil {
		t.Fatal(err)
	}
	for _, action := range []string{"submit", "approve", "publish"} {
		branchBase, err = s.Mutate(ctx, branchBase.Version.ID, Mutation{ExpectedRevision: branchBase.Version.Revision, Action: action}, 1, action)
		if err != nil {
			t.Fatal(err)
		}
	}
	planDoc.PlanTrack = "NETWORK"
	planDoc.Semester = 6
	planDoc.Code = "TEST-PLAN-NETWORK"
	planDoc.Name = "Network plan"
	planDoc.Items = []Item{{Code: "TEST101", Name: "Test", Credits: 3, Semester: 6, Track: "NETWORK", Requirement: "REQUIRED", Origin: "DIRECT"}}
	planRaw, _ = json.Marshal(planDoc)
	branchPlan := commit(Request{Kind: "PLAN", Track: "NETWORK", Raw: planRaw, BaseID: branchBase.Version.ID, AcademicTermID: termID, Key: "plan-network"})
	if branchPlan.PlanMatches[0].Status != "CONFIRMED" || branchPlan.PlanMatches[0].Method != "AUTO" {
		t.Fatal("exact row did not inherit applied decision")
	}
	overview, err := s.PlanOverview(ctx, majorID, cohortID, specializationID)
	if err != nil || len(overview.Document.Items) != 1 || len(overview.Matches) != 1 || len(overview.Terms) != 1 || overview.Terms[0].Track != "NETWORK" {
		t.Fatal("plan overview failed", err)
	}
	// The common scope keeps its own plans; a specialized scope never borrows them (SPEC 19).
	if commonView, err := s.PlanOverview(ctx, majorID, cohortID, 0); err != nil || len(commonView.Terms) != 1 || commonView.Terms[0].Track != "COMMON" || len(commonView.Document.Items) != 2 {
		t.Fatal("common plan overview failed", err)
	}
	if _, err = s.PlanOverview(ctx, majorID+1000, cohortID, 0); err == nil {
		t.Fatal("overview without plans accepted")
	}
	// A plan linked to another specialization's curriculum is rejected.
	softwareDoc := planDoc
	softwareDoc.PlanTrack = "SOFTWARE"
	softwareRaw, _ := json.Marshal(softwareDoc)
	if _, err = s.Preview(ctx, Request{Kind: "PLAN", Track: "SOFTWARE", Raw: softwareRaw, BaseID: branchBase.Version.ID, AcademicTermID: termID}); err == nil {
		t.Fatal("plan accepted against a curriculum of another specialization")
	}
	if _, err = s.Preview(ctx, Request{Kind: "PLAN", Track: "NETWORK", Raw: planRaw, BaseID: branchBase.Version.ID}); err == nil {
		t.Fatal("plan accepted without a term")
	}
	if _, err = s.Preview(ctx, Request{Kind: "PLAN", Track: "COMMON", Raw: fixture(t, "K46_ke_hoach_giang_day_chi_tiet.json"), BaseID: quick.Version.ID}); err == nil {
		t.Fatal("plan with mismatched source cohort accepted")
	}
	// Normalized data and audit must not retain uploads or file metadata.
	var count int
	if err = pool.QueryRow(ctx, "SELECT count(*) FROM information_schema.tables WHERE table_schema='curriculum_verify' AND table_name IN ('curriculum_sources','course_source_identities')").Scan(&count); err != nil || count != 0 {
		t.Fatal("source tables remain", err)
	}
	serialized, _ := json.Marshal(pm)
	for _, key := range []string{`"source_id"`, `"source_document_id"`, `"source_index"`, `"raw"`, `"filename"`} {
		if strings.Contains(string(serialized), key) {
			t.Fatalf("metadata retained: %s", key)
		}
	}
}
