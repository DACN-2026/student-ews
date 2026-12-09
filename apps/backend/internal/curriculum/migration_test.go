package curriculum

import (
	"context"
	"encoding/json"
	"os"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestRemoveSourcesMigrationPreservesAcademicData(t *testing.T) {
	dsn := os.Getenv("CURRICULUM_TEST_DSN")
	if dsn == "" {
		t.Skip("set CURRICULUM_TEST_DSN to run migration regression")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil || cfg.ConnConfig.Database != "academic360_test" || cfg.ConnConfig.RuntimeParams["search_path"] != "curriculum_verify" {
		t.Fatal("requires isolated curriculum test database")
	}
	ctx := context.Background()
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	exec := func(sql string) {
		t.Helper()
		if _, err := tx.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	// The temporary schema and all fixture data are rolled back after the test.
	exec(`CREATE SCHEMA curriculum_migration_regression; SET LOCAL search_path=curriculum_migration_regression;
 CREATE TABLE admin_accounts(id smallint PRIMARY KEY);
 CREATE TABLE majors(id bigint PRIMARY KEY); CREATE TABLE cohorts(id bigint PRIMARY KEY); CREATE TABLE specializations(id bigint PRIMARY KEY);
 CREATE TABLE audit_events(entity_type text,before_data jsonb,after_data jsonb,entity_id bigint,action text,admin_id smallint);`)
	apply := func(name string) {
		t.Helper()
		data, err := os.ReadFile("../../../db/migrations/" + name)
		if err != nil {
			t.Fatal(err)
		}
		exec(strings.Split(string(data), "-- +goose Down")[0])
	}
	apply("00015_curriculum.sql")
	exec(`INSERT INTO admin_accounts VALUES(1);
 INSERT INTO curriculum_sources(filename,sha256,raw_data,parser_version,admin_id) VALUES('original.json',repeat('a',64),'original upload','v1',1);
 INSERT INTO courses(canonical_code,canonical_name) VALUES('MIG101','Test');
 INSERT INTO course_source_identities(source_id,source_index,source_code,source_name,credits,course_id) VALUES(1,0,'MIG101','Test',3,1);
 INSERT INTO curriculum_versions(kind,code,name,version,source_id,document) VALUES('APPLIED','MIG101','Test',1,1,'{"schema_version":"curriculum.v1","kind":"APPLIED","code":"MIG101","name":"Test","semester_count":9,"source_cohort":"K46","source_notes":"discard","strategy":"SINGLE_SOURCE","items":[{"source_index":0,"source_document_id":1,"course_code":"MIG101","course_name":"Test","credits":3,"requirement":"REQUIRED","semester":1,"raw":{"LT":30,"TH":null,"theory_credits":2,"practice_credits":1,"continuous_assessment_percent":30,"final_exam_percent":70,"HPTienQuyet":"Intro"}}]}');
 INSERT INTO curriculum_items(version_id,source_index,source_identity_id,semester,course_code,course_name,credits,requirement,payload) VALUES(1,0,1,1,'MIG101','Test',3,'REQUIRED','{}');
 INSERT INTO audit_events(entity_type,before_data,after_data) SELECT 'curriculum',jsonb_build_object('document',encode(convert_to(document::text,'UTF8'),'base64'),'source_id',source_id),jsonb_build_object('document',document) FROM curriculum_versions;`)
	apply("00016_curriculum_remove_sources.sql")
	var raw []byte
	var courseID int64
	if err = tx.QueryRow(ctx, "SELECT document FROM curriculum_versions WHERE id=1").Scan(&raw); err != nil {
		t.Fatal(err)
	}
	var d Document
	if err = json.Unmarshal(raw, &d); err != nil {
		t.Fatal(err)
	}
	item := d.Items[0]
	if d.CohortCode != "K46" || item.TheoryPeriods == nil || *item.TheoryPeriods != 30 || item.PracticePeriods != nil || item.TheoryCredits == nil || *item.TheoryCredits != 2 || item.AssessmentPercent == nil || *item.AssessmentPercent != 30 {
		t.Fatal("academic values changed", d)
	}
	if strings.Contains(string(raw), "source_") || strings.Contains(string(raw), `"raw"`) {
		t.Fatal("metadata remains", string(raw))
	}
	if err = tx.QueryRow(ctx, "SELECT course_id FROM curriculum_items WHERE id=1").Scan(&courseID); err != nil || courseID != 1 {
		t.Fatal("course reference lost", err)
	}
	var auditClean bool
	if err = tx.QueryRow(ctx, `SELECT jsonb_typeof(before_data->'document')='object' AND NOT(before_data ? 'source_id') AND NOT(before_data->'document' ? 'source_notes') FROM audit_events`).Scan(&auditClean); err != nil || !auditClean {
		t.Fatal("audit metadata retained", err)
	}
	var removed bool
	if err = tx.QueryRow(ctx, `SELECT to_regclass('curriculum_sources') IS NULL AND to_regclass('course_source_identities') IS NULL`).Scan(&removed); err != nil || !removed {
		t.Fatal("source tables retained", err)
	}
	// An untouched K44 draft is repaired without replacing item IDs used by mappings.
	data, err := os.ReadFile("../../../../import-data/cntt-academic-360-k44.json")
	if err != nil {
		t.Fatal(err)
	}
	var legacy map[string]any
	if err = json.Unmarshal(data, &legacy); err != nil {
		t.Fatal(err)
	}
	legacy["outcomes"] = []any{"remove"}
	legacy["prerequisites"] = []any{"remove"}
	legacy["semester_summaries"] = nil
	for _, value := range legacy["items"].([]any) {
		item := value.(map[string]any)
		item["semester"] = float64(0)
		item["prerequisite"] = "remove"
	}
	encoded, _ := json.Marshal(legacy)
	var frameworkID int64
	if err = tx.QueryRow(ctx, "INSERT INTO curriculum_versions(kind,code,name,version,document) VALUES('FRAMEWORK','CDIO-CNTT-2020','K44',1,$1) RETURNING id", encoded).Scan(&frameworkID); err != nil {
		t.Fatal(err)
	}
	var firstItemID int64
	for _, value := range legacy["items"].([]any) {
		item := value.(map[string]any)
		var itemID int64
		err = tx.QueryRow(ctx, "INSERT INTO curriculum_items(version_id,position,course_code,course_name,credits,requirement,track) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id", frameworkID, int(item["position"].(float64)), item["course_code"], item["course_name"], item["credits"], item["requirement"], item["track"]).Scan(&itemID)
		if err != nil {
			t.Fatal(err)
		}
		if firstItemID == 0 {
			firstItemID = itemID
		}
	}
	if _, err = tx.Exec(ctx, "INSERT INTO curriculum_mappings(version_id,item_index,framework_item_id,mapping_type,status,admin_id) VALUES(1,0,$1,'SAME','CONFIRMED_EQUIVALENT',1)", firstItemID); err != nil {
		t.Fatal(err)
	}
	// Published copies are cleaned of unmanaged fields, but their semester plan is not rewritten.
	snapshot, _ := json.Marshal(map[string]any{"document": legacy})
	if _, err = tx.Exec(ctx, "INSERT INTO curriculum_versions(kind,code,name,version,status,document,snapshot) VALUES('FRAMEWORK','CDIO-CNTT-2020','Published',2,'PUBLISHED',$1,$2)", encoded, snapshot); err != nil {
		t.Fatal(err)
	}
	apply("00017_curriculum_framework_study_plan.sql")
	if err = tx.QueryRow(ctx, "SELECT document FROM curriculum_versions WHERE id=$1", frameworkID).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw), `"outcomes"`) || strings.Contains(string(raw), `"prerequisite"`) || strings.Contains(string(raw), `"prerequisites"`) {
		t.Fatal("unmanaged data retained")
	}
	if err = json.Unmarshal(raw, &d); err != nil {
		t.Fatal(err)
	}
	if len(d.Summaries) != 16 {
		t.Fatal("summaries not populated", len(d.Summaries))
	}
	for _, item := range d.Items {
		if item.Semester < 1 || item.Semester > 8 {
			t.Fatal(item)
		}
	}
	var firstSemester int
	var retainedID int64
	if err = tx.QueryRow(ctx, "SELECT i.semester,m.framework_item_id FROM curriculum_items i JOIN curriculum_mappings m ON m.framework_item_id=i.id WHERE i.id=$1", firstItemID).Scan(&firstSemester, &retainedID); err != nil || firstSemester != 1 || retainedID != firstItemID {
		t.Fatal("item ID/mapping not retained", err)
	}
	var publishedUnchanged bool
	if err = tx.QueryRow(ctx, `SELECT (document#>>'{items,0,semester}')::int=0 AND NOT(snapshot->'document' ? 'outcomes') FROM curriculum_versions WHERE code='CDIO-CNTT-2020' AND status='PUBLISHED'`).Scan(&publishedUnchanged); err != nil || !publishedUnchanged {
		t.Fatal("published study plan was overwritten", err)
	}

}
