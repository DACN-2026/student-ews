package students

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
)

// The three lists as the School sends them: more fields than the system reads, a draft activity, a
// cancelled registration and two evidence files for one participation.
const activityFixture = `{
 "activities": [
  {"activity_id":901,"activity_name":"Hội thao","year_study":"2025-2026","term_id":"HK01","end_time":"2025-10-25T18:00:00+07:00","is_draft":false,"activity_category":"Kỹ năng"},
  {"activity_id":902,"activity_name":"Bản nháp","year_study":"2025-2026","term_id":"HK01","end_time":"2025-10-26T18:00:00+07:00","is_draft":true}
 ],
 "participations": [
  {"participation_id":1,"activity_id":901,"student_code":"9990002","registration_status":"approved","attendance_status":"present","cancelled_at":null,"class_code":"CTK48C"},
  {"participation_id":2,"activity_id":901,"student_code":"9990003","registration_status":"approved","attendance_status":"not_checked","cancelled_at":null},
  {"participation_id":3,"activity_id":902,"student_code":"9990002","registration_status":"approved","attendance_status":"present","cancelled_at":null},
  {"participation_id":4,"activity_id":901,"student_code":"9990004","registration_status":"approved","attendance_status":"present","cancelled_at":"2025-10-20T00:00:00Z"}
 ],
 "evidence": [
  {"evidence_id":1,"participation_id":1,"evidence_status":"pending","file_name":"a"},
  {"evidence_id":2,"participation_id":1,"evidence_status":"approved","file_name":"b"}
 ]
}`

func TestActivityImportReplacesTerms(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedConductCatalog(t, pool)
	s := NewService(pool)
	if _, err := pool.Exec(ctx, "INSERT INTO students(student_id) VALUES ('9990002'),('9990003')"); err != nil {
		t.Fatal(err)
	}
	input := func() (in ActivityImportInput) {
		t.Helper()
		if err := json.Unmarshal([]byte(activityFixture), &in); err != nil {
			t.Fatal(err)
		}
		return in
	}
	run := func(in ActivityImportInput, confirm bool) ActivityImportResult {
		t.Helper()
		result, err := s.ImportActivities(ctx, in, confirm, "activity-test", 1)
		if err != nil {
			t.Fatal(err)
		}
		return result
	}
	stored := func() (line string) {
		t.Helper()
		err := pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM school_activities) || ' ' ||
 (SELECT coalesce(string_agg(s.student_id || ':' || p.attendance_status || ':' || coalesce(p.evidence_status, '-'), ',' ORDER BY p.id), '')
  FROM activity_participations p JOIN students s ON s.id = p.student_id)`).Scan(&line)
		if err != nil {
			t.Fatal(err)
		}
		return line
	}

	preview := run(input(), false)
	if preview.Activities != 1 || preview.Participations != 2 || preview.Evidence != 2 || preview.Replaced != 0 || preview.Confirmed || len(preview.Errors) != 0 {
		t.Fatalf("preview %+v", preview)
	}
	if got := stored(); got != "0 " {
		t.Fatalf("preview wrote %q", got)
	}
	if result := run(input(), true); !result.Confirmed {
		t.Fatalf("confirm %+v", result)
	}
	const first = "1 9990002:present:approved,9990003:not_checked:-"
	if got := stored(); got != first {
		t.Fatalf("stored %q, want %q", got, first)
	}

	// A registration gone from the School data leaves with the next import of its term.
	again := input()
	again.Participations = again.Participations[:1]
	if result := run(again, true); result.Replaced != 2 {
		t.Fatalf("replaced %+v", result)
	}
	const second = "1 9990002:present:approved"
	if got := stored(); got != second {
		t.Fatalf("stored %q, want %q", got, second)
	}
	var audits int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM audit_events WHERE entity_type='activity_import' AND action='import_replace'").Scan(&audits); err != nil || audits != 2 {
		t.Fatalf("audit %d %v", audits, err)
	}

	// An activity the School moved to another term leaves the old one instead of clashing with it.
	moved := input()
	moved.Activities[0].TermID = "HK02"
	moved.Participations = moved.Participations[:1]
	if result := run(moved, true); !result.Confirmed {
		t.Fatalf("moved %+v", result)
	}
	if got := stored(); got != second {
		t.Fatalf("after the move %q, want %q", got, second)
	}

	// Any bad row keeps the stored data as it is.
	for _, bad := range []struct {
		name, want string
		change     func(*ActivityImportInput)
	}{
		{"unknown student", "MSSV chưa có hồ sơ", func(in *ActivityImportInput) { in.Participations[0].StudentCode = "0000000" }},
		{"unknown term", "Học kỳ", func(in *ActivityImportInput) { in.Activities[0].TermID = "HK09" }},
		{"unknown evidence status", "Trạng thái minh chứng", func(in *ActivityImportInput) { in.Evidence[0].Status = "denied" }},
		{"evidence without participation", "không có trong danh sách Tham gia", func(in *ActivityImportInput) { in.Evidence[0].ParticipationID = 99 }},
		{"participation without activity", "không có trong danh sách Hoạt động", func(in *ActivityImportInput) { in.Participations[0].ActivityID = 99 }},
		{"repeated id", "bị lặp", func(in *ActivityImportInput) { in.Participations[1].ID = 1 }},
		{"same student twice", "hai lượt", func(in *ActivityImportInput) { in.Participations[1].StudentCode = "9990002" }},
		{"missing field", "Thiếu", func(in *ActivityImportInput) { in.Activities[0].Name = " " }},
	} {
		in := input()
		bad.change(&in)
		result := run(in, true)
		if result.Confirmed || len(result.Errors) == 0 || !strings.Contains(result.Errors[0].Message, bad.want) {
			t.Fatalf("%s: %+v", bad.name, result)
		}
		if got := stored(); got != second {
			t.Fatalf("%s changed data: %q", bad.name, got)
		}
	}
}
