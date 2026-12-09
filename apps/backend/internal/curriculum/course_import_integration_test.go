package curriculum

import (
	"context"
	"encoding/json"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestStandardCourseImportLifecycle(t *testing.T) {
	dsn := os.Getenv("CURRICULUM_TEST_DSN")
	if dsn == "" {
		t.Skip("set CURRICULUM_TEST_DSN")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil || cfg.ConnConfig.Database != "academic360_test" || cfg.ConnConfig.RuntimeParams["search_path"] != "curriculum_verify" {
		t.Fatal("requires isolated curriculum test schema")
	}
	ctx := context.Background()
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if _, err = pool.Exec(ctx, "TRUNCATE curriculum_versions,courses CASCADE"); err != nil {
		t.Fatal(err)
	}
	defer pool.Exec(ctx, "TRUNCATE curriculum_versions,courses CASCADE")
	if _, err = pool.Exec(ctx, "INSERT INTO admin_accounts(id,username,password_hash) VALUES(1,'course-import-test','unused') ON CONFLICT(id) DO NOTHING"); err != nil {
		t.Fatal(err)
	}
	s := NewService(pool)
	data, err := os.ReadFile("../../../../import-data/cntt-academic-360-k44.json")
	if err != nil {
		t.Fatal(err)
	}
	frameRequest := Request{Kind: "FRAMEWORK", Raw: data, Key: "canonical-frame"}
	framePreview, err := s.Preview(ctx, frameRequest)
	if err != nil {
		t.Fatal(err)
	}
	frameRequest.Token = framePreview.Token
	frame, err := s.Commit(ctx, frameRequest, 1, "test")
	if err != nil {
		t.Fatal(err)
	}
	r := CourseImportRequest{FrameworkID: frame.Version.ID}
	preview, err := s.ImportCourses(ctx, r, false, 1, "preview")
	if err != nil {
		t.Fatal(err)
	}
	if preview.Total != 110 || preview.Unique != 95 || preview.Create != 95 || preview.LinkCount != 110 {
		t.Fatal(preview)
	}
	var count int
	if err = pool.QueryRow(ctx, "SELECT count(*) FROM courses").Scan(&count); err != nil || count != 0 {
		t.Fatal("preview wrote data", err)
	}
	r.Token = preview.Token
	result, err := s.ImportCourses(ctx, r, true, 1, "confirm")
	if err != nil || !result.Confirmed {
		t.Fatal(err)
	}
	if err = pool.QueryRow(ctx, "SELECT count(*) FROM courses").Scan(&count); err != nil || count != 95 {
		t.Fatal(count, err)
	}
	if err = pool.QueryRow(ctx, "SELECT count(*) FROM curriculum_items WHERE version_id=$1 AND course_id IS NOT NULL", frame.Version.ID).Scan(&count); err != nil || count != 110 {
		t.Fatal("framework links missing", count, err)
	}
	repeat, err := s.ImportCourses(ctx, r, false, 1, "repeat")
	if err != nil || repeat.Unchanged != 95 || repeat.Create != 0 || repeat.Update != 0 || repeat.LinkCount != 0 {
		t.Fatal(repeat, err)
	}
	r.Token = repeat.Token
	if _, err = s.ImportCourses(ctx, r, true, 1, "repeat-confirm"); err != nil {
		t.Fatal(err)
	}
	// Different existing values are proposed, then updated only on confirmation.
	row := StandardCourse{Code: "20CT1101", Name: "Updated name"}
	credits := 4.0
	row.Credits = &credits
	source, _ := json.Marshal([]StandardCourse{row})
	update := CourseImportRequest{Source: source}
	change, err := s.ImportCourses(ctx, update, false, 1, "change")
	if err != nil || change.Update != 1 || change.Changes[0].Before.Name == row.Name {
		t.Fatal(change, err)
	}
	update.Token = change.Token
	if _, err = s.ImportCourses(ctx, update, true, 1, "change-confirm"); err != nil {
		t.Fatal(err)
	}
	after, err := s.Get(ctx, frame.Version.ID)
	if err != nil {
		t.Fatal(err)
	}
	if after.Document.Items[0].Name != frame.Document.Items[0].Name || after.Document.Items[0].Credits != frame.Document.Items[0].Credits {
		t.Fatal("canonical import rewrote framework snapshot")
	}
	// A catalog edit after preview invalidates confirmation and creates nothing.
	staleSource := json.RawMessage(`[{"canonical_code":"NEW","canonical_name":"New course","credits":3}]`)
	stale := CourseImportRequest{Source: staleSource}
	old, err := s.ImportCourses(ctx, stale, false, 1, "stale-preview")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, "UPDATE courses SET revision=revision+1 WHERE canonical_code='20CT1101'"); err != nil {
		t.Fatal(err)
	}
	stale.Token = old.Token
	if _, err = s.ImportCourses(ctx, stale, true, 1, "stale-confirm"); err == nil {
		t.Fatal("stale preview committed")
	}
	if err = pool.QueryRow(ctx, "SELECT count(*) FROM courses WHERE canonical_code='NEW'").Scan(&count); err != nil || count != 0 {
		t.Fatal("partial write", err)
	}
	invalid := CourseImportRequest{Source: json.RawMessage(`[{"canonical_code":"BAD","canonical_name":"A","credits":3},{"canonical_code":"BAD","canonical_name":"B","credits":3}]`)}
	bad, err := s.ImportCourses(ctx, invalid, false, 1, "invalid")
	if err != nil || len(bad.Errors) == 0 {
		t.Fatal(bad, err)
	}
	invalid.Token = bad.Token
	if _, err = s.ImportCourses(ctx, invalid, true, 1, "invalid-confirm"); err == nil {
		t.Fatal("conflicting input committed")
	}
	// Reimported framework rows resolve exact canonical identities without approving applied equivalence.
	restore := CourseImportRequest{FrameworkID: frame.Version.ID}
	p, err := s.ImportCourses(ctx, restore, false, 1, "restore")
	if err != nil {
		t.Fatal(err)
	}
	restore.Token = p.Token
	if _, err = s.ImportCourses(ctx, restore, true, 1, "restore-confirm"); err != nil {
		t.Fatal(err)
	}
	frameRequest.Key = "new-framework"
	framePreview, err = s.Preview(ctx, frameRequest)
	if err != nil {
		t.Fatal(err)
	}
	frameRequest.Token = framePreview.Token
	newFrame, err := s.Commit(ctx, frameRequest, 1, "new-framework")
	if err != nil {
		t.Fatal(err)
	}
	if err = pool.QueryRow(ctx, "SELECT count(*) FROM curriculum_items WHERE version_id=$1 AND course_id IS NOT NULL", newFrame.Version.ID).Scan(&count); err != nil || count != 110 {
		t.Fatal("new framework did not use canonical catalog", count, err)
	}
}
