package students

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/jackc/pgx/v5"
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

func TestStudentActivities(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedConductCatalog(t, pool)
	s := NewService(pool)
	exec := func(sql string) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	// 9001 is in the advisor's class, 9002 is not. Nobody was marked at activity 3.
	exec(`INSERT INTO students (student_id, student_class_id)
 SELECT v.code, c.id FROM (VALUES ('9001', 'CTK47C'), ('9002', 'CTK48C')) v(code, class) JOIN student_classes c ON c.code = v.class;
 INSERT INTO admin_accounts (id, username, password_hash) VALUES (2, 'gv', 'x');
 INSERT INTO account_roles (account_id, role) VALUES (2, 'ADVISOR');
 INSERT INTO advisor_assignments (account_id, student_class_id, academic_year_id, created_by)
 SELECT 2, c.id, y.id, 1 FROM student_classes c, academic_years y WHERE c.code = 'CTK47C' AND y.code = '2025-2026';
 INSERT INTO school_activities (id, academic_term_id, name, ended_at)
 SELECT v.id, t.id, v.name, v.ended::timestamptz
 FROM (VALUES (1, '2024-2025', 'HK02', 'Cũ', '2025-04-01T10:00:00Z'), (2, '2025-2026', 'HK01', 'Hội thao', '2025-10-01T10:00:00Z'),
   (3, '2025-2026', 'HK01', 'Chưa điểm danh', '2025-11-01T10:00:00Z')) v(id, year, term, name, ended)
 JOIN academic_years y ON y.code = v.year JOIN academic_terms t ON t.academic_year_id = y.id AND t.code = v.term;
 INSERT INTO activity_participations (id, activity_id, student_id, registration_status, attendance_status, evidence_status)
 SELECT v.id, v.activity, s.id, 'approved', 'present', v.evidence
 FROM (VALUES (1, 2, '9001', 'pending'), (2, 1, '9002', NULL)) v(id, activity, code, evidence) JOIN students s ON s.student_id = v.code;`)
	var emptyTerm int64
	if err := pool.QueryRow(ctx, "SELECT t.id FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id WHERE y.code = '2024-2025' AND t.code = 'HK01'").Scan(&emptyTerm); err != nil {
		t.Fatal(err)
	}
	advisor := auth.WithActor(ctx, auth.Actor{AdminID: 2, Roles: []auth.Role{auth.RoleAdvisor}})
	// The chosen term, the terms offered and each activity, as lines.
	shown := func(c context.Context, code string, term int64) (lines []string) {
		t.Helper()
		list, err := s.StudentActivities(c, code, term)
		if err != nil {
			t.Fatal(err)
		}
		chosen := "-"
		if list.Term != nil {
			chosen = list.Term.YearCode + " " + list.Term.TermCode
		}
		lines = []string{"term " + chosen}
		for _, term := range list.Terms {
			lines = append(lines, "offers "+term.YearCode+" "+term.TermCode)
		}
		text := func(v *string) string {
			if v == nil {
				return "-"
			}
			return *v
		}
		for _, a := range list.Items {
			lines = append(lines, fmt.Sprintf("%d %s %s %s %s recorded=%v joined=%v", a.ActivityID, a.Name,
				text(a.RegistrationStatus), text(a.AttendanceStatus), text(a.EvidenceStatus), a.AttendanceRecorded, a.Joined))
		}
		return lines
	}
	check := func(got []string, want ...string) {
		t.Helper()
		if !slices.Equal(got, want) {
			t.Fatalf("got %q, want %q", got, want)
		}
	}
	offers := []string{"offers 2025-2026 HK01", "offers 2024-2025 HK02"}

	latest := append(append([]string{"term 2025-2026 HK01"}, offers...),
		"3 Chưa điểm danh - - - recorded=false joined=false",
		"2 Hội thao approved present pending recorded=true joined=true")
	check(shown(ctx, "9001", 0), latest...)
	check(shown(advisor, "9001", 0), latest...)
	// An activity the student never registered for is listed all the same.
	list, err := s.StudentActivities(ctx, "9001", 0)
	if err != nil {
		t.Fatal(err)
	}
	check(shown(ctx, "9001", list.Terms[1].ID), append(append([]string{"term 2024-2025 HK02"}, offers...), "1 Cũ - - - recorded=true joined=false")...)
	check(shown(ctx, "9001", emptyTerm), append([]string{"term -"}, offers...)...)

	for name, call := range map[string]struct {
		ctx  context.Context
		code string
	}{"outside the advisor's classes": {advisor, "9002"}, "unknown student": {ctx, "0000"}} {
		if _, err := s.StudentActivities(call.ctx, call.code, 0); !errors.Is(err, pgx.ErrNoRows) {
			t.Fatalf("%s: %v", name, err)
		}
	}

	exec("DELETE FROM school_activities")
	check(shown(ctx, "9001", 0), "term -")
}
