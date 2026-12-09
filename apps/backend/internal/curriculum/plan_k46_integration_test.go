package curriculum

import (
	"context"
	"os"
	"strings"
	"testing"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Walks the real K46 sources from framework to published term plans.
func TestK46TermPlansFromFrameworkToOverview(t *testing.T) {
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
	cleanup := "TRUNCATE curriculum_versions,courses CASCADE; DELETE FROM specializations WHERE code IN ('PM','MMT'); DELETE FROM majors WHERE code='K46-TEST'; DELETE FROM departments WHERE code='K46-TEST'; DELETE FROM cohorts WHERE code='DHCQ2022'; DELETE FROM academic_terms WHERE code IN ('HK01','HK02'); DELETE FROM academic_years WHERE code BETWEEN '2022-2023' AND '2026-2027'"
	if _, err = pool.Exec(ctx, cleanup); err != nil {
		t.Fatal(err)
	}
	defer pool.Exec(ctx, cleanup)
	if _, err = pool.Exec(ctx, "INSERT INTO admin_accounts(id,username,password_hash) VALUES(1,'curriculum-test','unused') ON CONFLICT(id) DO NOTHING"); err != nil {
		t.Fatal(err)
	}
	var majorID, cohortID, softwareID, networkID int64
	if err = pool.QueryRow(ctx, "WITH department AS (INSERT INTO departments(code,name) VALUES('K46-TEST','Test') RETURNING id) INSERT INTO majors(department_id,code,name) SELECT id,'K46-TEST','Test' FROM department RETURNING id").Scan(&majorID); err != nil {
		t.Fatal(err)
	}
	if err = pool.QueryRow(ctx, "INSERT INTO cohorts(code,name) VALUES('DHCQ2022','Khóa 46') RETURNING id").Scan(&cohortID); err != nil {
		t.Fatal(err)
	}
	if err = pool.QueryRow(ctx, "INSERT INTO specializations(major_id,code,name) VALUES($1,'PM','Phần mềm') RETURNING id", majorID).Scan(&softwareID); err != nil {
		t.Fatal(err)
	}
	if err = pool.QueryRow(ctx, "INSERT INTO specializations(major_id,code,name) VALUES($1,'MMT','Mạng') RETURNING id", majorID).Scan(&networkID); err != nil {
		t.Fatal(err)
	}
	for _, year := range []string{"2022-2023", "2023-2024", "2024-2025", "2025-2026", "2026-2027"} {
		if _, err = pool.Exec(ctx, "WITH y AS (INSERT INTO academic_years(code) VALUES($1) RETURNING id) INSERT INTO academic_terms(academic_year_id,code) SELECT id,c FROM y,unnest(ARRAY['HK01','HK02']) c", year); err != nil {
			t.Fatal(err)
		}
	}
	s := NewService(pool)
	q := db.New(pool)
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
			t.Fatalf("%s: %v", m.Action, err)
		}
		return result
	}
	publish := func(d Detail) Detail {
		t.Helper()
		for _, problem := range d.Issues {
			if problem.Status == "OPEN" && problem.Severity != "BLOCKER" {
				d = act(d, Mutation{Action: "resolve", IssueKey: problem.Key, Reason: "Giữ theo văn bản nguồn"})
			}
		}
		for _, action := range []string{"submit", "approve", "publish"} {
			d = act(d, Mutation{Action: action})
		}
		return d
	}
	raw, err := os.ReadFile("../../../../import-data/cntt-academic-360-k44.json")
	if err != nil {
		t.Fatal(err)
	}
	framework := publish(commit(Request{Kind: "FRAMEWORK", Raw: raw, MajorID: majorID, Key: "k46-framework"}))
	frameworkItems, err := q.ListCurriculumItems(ctx, framework.Version.ID)
	if err != nil {
		t.Fatal(err)
	}
	// Specialized curricula are full clones of the common part (SPEC 18).
	applied := func(file string, specialization, base int64) Detail {
		t.Helper()
		d := commit(Request{Kind: "APPLIED", PartOnly: true, Raw: fixture(t, file), MajorID: majorID, CohortID: cohortID, SpecializationID: specialization, FrameworkID: framework.Version.ID, BaseID: base, Clone: base > 0, Key: "k46-" + file})
		quick := []int{}
		for index := range quickMappingCandidates(d.Document, frameworkItems, nil) {
			quick = append(quick, index)
		}
		d = act(d, Mutation{Action: "mapping_quick", ItemIndexes: quick, MappingType: "SAME"})
		for index := range d.Document.Items {
			done := false
			for _, mapping := range d.Mappings {
				done = done || int(mapping.ItemIndex) == index
			}
			if !done {
				d = act(d, Mutation{Action: "mapping", ItemIndex: index, FrameworkItemID: frameworkItems[0].ID, MappingType: "EQUIVALENT", MappingStatus: "CONFIRMED_EQUIVALENT"})
			}
		}
		return publish(d)
	}
	common := applied("applied-curriculum-cq22ct-import.json", 0, 0)
	software := applied("applied-curriculum-cq22ct-pm-import.json", softwareID, common.Version.ID)
	network := applied("applied-curriculum-cq22ct-mmt-import.json", networkID, common.Version.ID)

	planRaw, err := os.ReadFile("../../../../import-data/2-ke-hoach-giang-day-theo-hoc-ky/cntt-academic-360-k46-ke-hoach-hoc-ky.json")
	if err != nil {
		t.Fatal(err)
	}
	source := string(planRaw)
	codes := func(result PlanImportResult) []string {
		all := []string{}
		for _, plan := range result.Plans {
			all = append(all, plan.Code)
		}
		return all
	}
	planCount := func() int {
		t.Helper()
		var count int
		if err := pool.QueryRow(ctx, "SELECT count(*) FROM curriculum_versions WHERE kind='PLAN'").Scan(&count); err != nil {
			t.Fatal(err)
		}
		return count
	}

	// A part without a curriculum is blocked but does not hide the others; selecting it fails the whole batch.
	partial := PlanImportRequest{SourceText: source, CommonBaseID: common.Version.ID, NetworkBaseID: network.Version.ID, Key: "k46-partial"}
	preview, err := s.PreviewPlanImport(ctx, partial)
	if err != nil {
		t.Fatal(err)
	}
	if len(preview.Plans) != 13 || preview.CanCommit {
		t.Fatalf("partial preview: %d plans, commit %v without a selection", len(preview.Plans), preview.CanCommit)
	}
	blocked := 0
	for _, plan := range preview.Plans {
		if plan.Action == "BLOCKED" {
			blocked++
			if plan.Track != "SOFTWARE" {
				t.Fatalf("%s blocked: %+v", plan.Code, plan.Issues)
			}
		}
	}
	if blocked != 4 {
		t.Fatalf("blocked software plans: %d", blocked)
	}
	partial.SelectedCodes = codes(preview)
	if preview, err = s.PreviewPlanImport(ctx, partial); err != nil || preview.CanCommit {
		t.Fatal("blocked selection can be committed", err)
	}
	partial.Token = preview.Token
	if _, err = s.CommitPlanImport(ctx, partial, 1, "test"); err == nil || !strings.Contains(err.Error(), "DHCQ2022-2024-2025-HK02-SOFTWARE") || planCount() != 0 {
		t.Fatal("blocked selection was written or not explained", err)
	}
	partial.SelectedCodes = []string{"DHCQ2022-2022-2023-HK01-COMMON", "NOT-IN-FILE"}
	if _, err = s.PreviewPlanImport(ctx, partial); err == nil {
		t.Fatal("selection outside the file accepted")
	}

	request := PlanImportRequest{SourceText: source, CommonBaseID: common.Version.ID, SoftwareBaseID: software.Version.ID, NetworkBaseID: network.Version.ID, SelectedCodes: codes(preview), Key: "k46-plans"}
	preview, err = s.PreviewPlanImport(ctx, request)
	if err != nil {
		t.Fatal(err)
	}
	if len(preview.Plans) != 13 || preview.SkippedRows != 0 || !preview.CanCommit {
		t.Fatalf("preview: %d plans, %d skipped, commit %v", len(preview.Plans), preview.SkippedRows, preview.CanCommit)
	}
	for _, plan := range preview.Plans {
		if plan.Action != "CREATE" {
			t.Fatalf("%s: %s", plan.Code, plan.Action)
		}
	}
	if _, err = s.CommitPlanImport(ctx, request, 1, "test"); err == nil {
		t.Fatal("commit without a preview token accepted")
	}
	request.Token = preview.Token
	saved, err := s.CommitPlanImport(ctx, request, 1, "test")
	if err != nil {
		t.Fatal(err)
	}
	replayed, err := s.CommitPlanImport(ctx, request, 1, "test")
	if err != nil || !replayed.Confirmed {
		t.Fatal("repeated batch not idempotent", err)
	}
	if count := planCount(); count != 13 {
		t.Fatal("repeated batch duplicated plans", count)
	}
	// The management pages read every plan's reconciliation without opening it (SPEC 20).
	summary, err := s.PlanSummary(ctx, cohortID)
	if err != nil {
		t.Fatal(err)
	}
	unreconciled, blocked := 0, 0
	for _, plan := range summary.Plans {
		unreconciled += plan.Unreconciled
		if plan.Blockers > 0 {
			blocked++
		}
		if !plan.BaseCurrent || plan.Status != "DRAFT" || plan.Semester == 0 || plan.Totals.ToRegister == 0 {
			t.Fatalf("summary of %s: %+v", plan.Code, plan)
		}
	}
	if len(summary.Plans) != 13 || len(summary.Curricula) != 3 || unreconciled != 10 || blocked == 0 || summary.Curricula[0].GraduationCredits == nil || summary.Curricula[0].SemesterCount != 9 {
		t.Fatalf("plan summary: %d plans, %d curricula, %d unreconciled", len(summary.Plans), len(summary.Curricula), unreconciled)
	}
	if other, err := s.PlanSummary(ctx, cohortID+1000); err != nil || len(other.Plans) != 0 {
		t.Fatal("summary of another cohort", err)
	}
	confirm := func(id int64) Detail {
		t.Helper()
		d, err := s.Get(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		items, err := q.ListCurriculumItems(ctx, d.Version.BaseID.Int64)
		if err != nil {
			t.Fatal(err)
		}
		for _, match := range d.PlanMatches {
			if match.Status == "CONFIRMED" {
				continue
			}
			row := d.Document.Items[match.ItemIndex]
			target := []int64{}
			for _, item := range items {
				if courseBaseCode(item.CourseCode) == courseBaseCode(row.Code) {
					target = append(target, item.ID)
				}
			}
			if len(target) != 1 {
				t.Fatalf("%s %s: %s, %d candidates", d.Version.Code, row.Code, match.Status, len(target))
			}
			d = act(d, Mutation{Action: "plan_mapping", ItemIndex: match.ItemIndex, AppliedItemIDs: target})
		}
		return d
	}
	automatic, manual := 0, 0
	for _, plan := range saved.Plans {
		if plan.VersionID == 0 {
			t.Fatal("missing version", plan.Code)
		}
		d, err := s.Get(ctx, plan.VersionID)
		if err != nil {
			t.Fatal(err)
		}
		if !d.Version.AcademicTermID.Valid || d.Document.Semester != plan.Semester {
			t.Fatalf("%s lost its term", plan.Code)
		}
		for _, match := range d.PlanMatches {
			if match.Status == "CONFIRMED" {
				automatic++
			} else {
				manual++
			}
		}
		if published := publish(confirm(plan.VersionID)); published.Version.Status != "PUBLISHED" {
			t.Fatal(plan.Code, published.Version.Status)
		}
	}
	if automatic != 74 || manual != 10 {
		t.Fatalf("reconciliation: %d automatic, %d manual", automatic, manual)
	}

	graduationWarning := func(o PlanOverview) bool {
		for _, problem := range o.Issues {
			if problem.Key == "overview-graduation" {
				return true
			}
		}
		return false
	}
	// Each specialized curriculum reads only its own plans until the common terms are copied (SPEC 19).
	if partOnly, err := s.PlanOverview(ctx, majorID, cohortID, softwareID); err != nil || len(partOnly.Terms) != 4 {
		t.Fatal("software overview mixed in common plans", len(partOnly.Terms), err)
	}
	var firstTerm int64
	if err = pool.QueryRow(ctx, "SELECT t.id FROM academic_terms t JOIN academic_years y ON y.id=t.academic_year_id WHERE y.code='2022-2023' AND t.code='HK01'").Scan(&firstTerm); err != nil {
		t.Fatal(err)
	}
	termPlan := func(program string) TermPlan {
		t.Helper()
		plan, err := PublishedTermPlan(ctx, q, program, firstTerm)
		if err != nil {
			t.Fatal(err)
		}
		return plan
	}
	if plan := termPlan(software.Version.Code); plan.Status != TermPlanNoPlan {
		t.Fatalf("specialized program borrowed %s", plan.Code)
	}
	if plan := termPlan(common.Version.Code); plan.Status != TermPlanFound || plan.Document.PlanTrack != "COMMON" {
		t.Fatal("common program lost its plan", plan.Status)
	}
	commonPlans := []int64{}
	for _, plan := range saved.Plans {
		if plan.Track == "COMMON" {
			commonPlans = append(commonPlans, plan.VersionID)
		}
	}
	clonePlans := func(target Detail) {
		t.Helper()
		r := PlanCloneRequest{TargetID: target.Version.ID, SourceIDs: commonPlans, Key: "k46-clone-" + target.Version.Code}
		p, err := s.PreviewPlanClone(ctx, r)
		if err != nil || !p.CanCommit || len(p.Plans) != 5 {
			t.Fatalf("clone preview into %s: %+v %v", target.Version.Code, p, err)
		}
		r.Token = p.Token
		copied, err := s.CommitPlanClone(ctx, r, 1, "test")
		if err != nil {
			t.Fatal(err)
		}
		for _, plan := range copied.Plans {
			d, err := s.Get(ctx, plan.VersionID)
			if err != nil {
				t.Fatal(err)
			}
			if plan.Action != "CREATE" || d.Version.BaseID.Int64 != target.Version.ID || d.Version.SpecializationID != target.Version.SpecializationID || d.Document.ClonedFrom == nil || d.Document.PlanTrack == "COMMON" || !strings.HasSuffix(d.Version.Code, "-"+d.Document.PlanTrack) || d.Version.Status != "DRAFT" {
				t.Fatalf("clone %s: %s, %+v", plan.Code, plan.Action, d.Version)
			}
			for _, match := range d.PlanMatches {
				for _, id := range match.AppliedItemIDs {
					item, err := q.GetCurriculumItem(ctx, id)
					if err != nil || item.VersionID != target.Version.ID {
						t.Fatalf("%s reconciled against another curriculum", plan.Code)
					}
				}
			}
			publish(confirm(plan.VersionID))
		}
		// The copied terms now have plans: copying again is blocked and writes nothing.
		before := planCount()
		r.Key += "-again"
		again, err := s.PreviewPlanClone(ctx, r)
		if err != nil || again.CanCommit || again.Plans[0].Action != "BLOCKED" {
			t.Fatal("clone over existing plans accepted", err)
		}
		r.Token = again.Token
		if _, err = s.CommitPlanClone(ctx, r, 1, "test"); err == nil || planCount() != before {
			t.Fatal("blocked clone was written", err)
		}
	}
	clonePlans(software)
	clonePlans(network)
	if plan := termPlan(software.Version.Code); plan.Status != TermPlanFound || plan.Code != "DHCQ2022-2022-2023-HK01-SOFTWARE" {
		t.Fatal("specialized program does not read its copied plan", plan.Status, plan.Code)
	}
	if _, err = s.PreviewPlanClone(ctx, PlanCloneRequest{TargetID: common.Version.ID, SourceIDs: commonPlans[:1]}); err == nil {
		t.Fatal("plan copied into its own scope")
	}
	if _, err = s.PreviewPlanClone(ctx, PlanCloneRequest{TargetID: commonPlans[0], SourceIDs: commonPlans[1:2]}); err == nil {
		t.Fatal("plan copied into a plan")
	}

	softwareView, err := s.PlanOverview(ctx, majorID, cohortID, softwareID)
	if err != nil {
		t.Fatal(err)
	}
	if len(softwareView.Terms) != 9 || len(softwareView.Document.Items) != 61 || softwareView.Totals.ToRegister != 152 || !graduationWarning(softwareView) {
		t.Fatalf("software overview: %d terms, %d rows, %g TC", len(softwareView.Terms), len(softwareView.Document.Items), softwareView.Totals.ToRegister)
	}
	networkView, err := s.PlanOverview(ctx, majorID, cohortID, networkID)
	if err != nil {
		t.Fatal(err)
	}
	if len(networkView.Terms) != 9 || networkView.Totals.ToRegister != 150 || graduationWarning(networkView) {
		t.Fatalf("network overview: %d terms, %g TC", len(networkView.Terms), networkView.Totals.ToRegister)
	}

	// An identical file changes nothing, even after publication.
	again := PlanImportRequest{SourceText: source, CommonBaseID: common.Version.ID, SoftwareBaseID: software.Version.ID, NetworkBaseID: network.Version.ID, SelectedCodes: codes(preview), Key: "k46-plans-again"}
	unchanged, err := s.PreviewPlanImport(ctx, again)
	if err != nil {
		t.Fatal(err)
	}
	for _, plan := range unchanged.Plans {
		if plan.Action != "UNCHANGED" {
			t.Fatalf("%s: %s", plan.Code, plan.Action)
		}
	}

	// A changed term becomes a new version and replaces the effective plan on publication.
	changed := PlanImportRequest{SourceText: strings.ReplaceAll(source, "Bổ trợ kiến thức chuyên ngành", "Môn bổ trợ"), CommonBaseID: common.Version.ID, SoftwareBaseID: software.Version.ID, NetworkBaseID: network.Version.ID, SelectedCodes: codes(preview), Key: "k46-plans-changed"}
	next, err := s.PreviewPlanImport(ctx, changed)
	if err != nil {
		t.Fatal(err)
	}
	changed.Token = next.Token
	stored, err := s.CommitPlanImport(ctx, changed, 1, "test")
	if err != nil {
		t.Fatal(err)
	}
	replaced := 0
	for n, plan := range stored.Plans {
		if plan.Action == "UNCHANGED" {
			continue
		}
		if plan.Action != "NEW_VERSION" || plan.Semester != 6 {
			t.Fatalf("%s: %s", plan.Code, plan.Action)
		}
		replaced++
		if published := publish(confirm(plan.VersionID)); published.Version.Status != "PUBLISHED" {
			t.Fatal(published.Version.Status)
		}
		old, err := s.Get(ctx, saved.Plans[n].VersionID)
		if err != nil {
			t.Fatal(err)
		}
		if old.Version.Status != "ARCHIVED" {
			t.Fatalf("%s stayed effective: %s", plan.Code, old.Version.Status)
		}
	}
	if replaced != 2 {
		t.Fatalf("expected the two HK6 plans to change, got %d", replaced)
	}
	// The specialization a plan belongs to must match its curriculum.
	wrong := PlanImportRequest{SourceText: source, CommonBaseID: common.Version.ID, SoftwareBaseID: network.Version.ID, NetworkBaseID: network.Version.ID, SelectedCodes: codes(preview)}
	mismatch, err := s.PreviewPlanImport(ctx, wrong)
	if err != nil {
		t.Fatal(err)
	}
	if mismatch.CanCommit {
		t.Fatal("software plans accepted against the network curriculum")
	}
}
