package students

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/activityapi"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/jackc/pgx/v5"
)

// fixedActivities stands in for the activity-management system.
type fixedActivities struct {
	data activityapi.Data
	err  error
}

func (f fixedActivities) Load(context.Context) (activityapi.Data, error) { return f.data, f.err }

func activity(id int64, year, term, name, ended string) activityapi.Activity {
	at, err := time.Parse(time.RFC3339, ended)
	if err != nil {
		panic(err)
	}
	return activityapi.Activity{ID: id, Name: name, YearStudy: year, TermID: term, EndedAt: at}
}

func participation(activity int64, code, attendance, evidence string) activityapi.Participation {
	return activityapi.Participation{ActivityID: activity, StudentCode: code, RegistrationStatus: "approved", AttendanceStatus: attendance, EvidenceStatus: evidence}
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
 SELECT 2, c.id, y.id, 1 FROM student_classes c, academic_years y WHERE c.code = 'CTK47C' AND y.code = '2025-2026';`)
	// Activity 9 is of a term missing from the catalog and is left out.
	s.WithActivities(fixedActivities{data: activityapi.Data{
		Activities: []activityapi.Activity{activity(9, "2030-2031", "HK01", "Chưa có học kỳ", "2030-11-01T10:00:00Z"), activity(3, "2025-2026", "HK01", "Chưa điểm danh", "2025-11-01T10:00:00Z"),
			activity(2, "2025-2026", "HK01", "Hội thao", "2025-10-01T10:00:00Z"), activity(1, "2024-2025", "HK02", "Cũ", "2025-04-01T10:00:00Z")},
		Participations: []activityapi.Participation{participation(2, "9001", "present", "pending"), participation(1, "9002", "present", "")},
	}})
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

	s.WithActivities(fixedActivities{})
	check(shown(ctx, "9001", 0), "term -")
	s.WithActivities(fixedActivities{err: activityapi.ErrUnavailable})
	if _, err := s.StudentActivities(ctx, "9001", 0); !errors.Is(err, activityapi.ErrUnavailable) {
		t.Fatalf("API down: %v", err)
	}
}

func TestActivityLists(t *testing.T) {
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
	// 9001 is in the advisor's class, 9002 is not. Activity 3 has no attendance, activity 4 is to come.
	exec(`INSERT INTO students (student_id, student_class_id, overview_data)
 SELECT v.code, c.id, jsonb_build_object('StudentName', v.name)
 FROM (VALUES ('9001', 'CTK47C', 'Nguyễn Văn An'), ('9002', 'CTK48C', 'Trần Thị Bình')) v(code, class, name) JOIN student_classes c ON c.code = v.class;
 INSERT INTO admin_accounts (id, username, password_hash) VALUES (2, 'gv', 'x');
 INSERT INTO account_roles (account_id, role) VALUES (2, 'ADVISOR');
 INSERT INTO advisor_assignments (account_id, student_class_id, academic_year_id, created_by)
 SELECT 2, c.id, y.id, 1 FROM student_classes c, academic_years y WHERE c.code = 'CTK47C' AND y.code = '2025-2026';`)
	// 9999 has no student record and is not counted.
	s.WithActivities(fixedActivities{data: activityapi.Data{
		Activities: []activityapi.Activity{activity(4, "2025-2026", "HK01", "Sắp tới", "2099-01-01T10:00:00Z"), activity(3, "2025-2026", "HK01", "Chưa điểm danh", "2025-11-01T10:00:00Z"),
			activity(2, "2025-2026", "HK01", "Hội thao", "2025-10-01T10:00:00Z"), activity(1, "2024-2025", "HK02", "Cũ", "2025-04-01T10:00:00Z")},
		Participations: []activityapi.Participation{participation(2, "9001", "present", "pending"), participation(2, "9002", "present", ""),
			participation(3, "9002", "not_checked", ""), participation(1, "9002", "present", ""), participation(2, "9999", "present", "")},
	}})
	advisor := auth.WithActor(ctx, auth.Actor{AdminID: 2, Roles: []auth.Role{auth.RoleAdvisor}})
	check := func(got []string, want ...string) {
		t.Helper()
		if !slices.Equal(got, want) {
			t.Fatalf("got %q, want %q", got, want)
		}
	}
	// The chosen term, then each activity as "id name registered present recorded".
	listed := func(c context.Context, term int64) (lines []string) {
		t.Helper()
		list, err := s.Activities(c, term)
		if err != nil {
			t.Fatal(err)
		}
		chosen := "-"
		if list.Term != nil {
			chosen = list.Term.YearCode + " " + list.Term.TermCode
		}
		lines = []string{fmt.Sprintf("term %s of %d", chosen, len(list.Terms))}
		for _, a := range list.Items {
			lines = append(lines, fmt.Sprintf("%d %s %d %d %v", a.ActivityID, a.Name, a.Registered, a.Present, a.AttendanceRecorded))
		}
		return lines
	}
	check(listed(ctx, 0), "term 2025-2026 HK01 of 2", "4 Sắp tới 0 0 false", "3 Chưa điểm danh 1 0 false", "2 Hội thao 2 2 true")
	// An advisor counts their own students; whether attendance was taken is a fact of the activity.
	check(listed(advisor, 0), "term 2025-2026 HK01 of 2", "4 Sắp tới 0 0 false", "3 Chưa điểm danh 0 0 false", "2 Hội thao 1 1 true")

	// Without a term the current one is shown when it has activities, else the latest that has.
	exec(`UPDATE academic_terms SET is_current = false;
 UPDATE academic_terms t SET is_current = true FROM academic_years y WHERE y.id = t.academic_year_id AND y.code = '2024-2025' AND t.code = 'HK02'`)
	check(listed(ctx, 0), "term 2024-2025 HK02 of 2", "1 Cũ 1 1 true")
	exec(`UPDATE academic_terms SET is_current = false;
 UPDATE academic_terms t SET is_current = true FROM academic_years y WHERE y.id = t.academic_year_id AND y.code = '2024-2025' AND t.code = 'HK01'`)
	check(listed(ctx, 0)[:1], "term 2025-2026 HK01 of 2")
	var emptyTerm int64
	if err := pool.QueryRow(ctx, "SELECT id FROM academic_terms WHERE is_current").Scan(&emptyTerm); err != nil {
		t.Fatal(err)
	}
	check(listed(ctx, emptyTerm), "term - of 2")

	joined := func(c context.Context, id int64) (lines []string) {
		t.Helper()
		detail, err := s.Activity(c, id)
		if err != nil {
			t.Fatal(err)
		}
		lines = []string{fmt.Sprintf("%s %s %s recorded=%v", detail.Name, detail.Term.YearCode, detail.Term.TermCode, detail.AttendanceRecorded)}
		for _, p := range detail.Items {
			evidence := "-"
			if p.EvidenceStatus != nil {
				evidence = *p.EvidenceStatus
			}
			lines = append(lines, fmt.Sprintf("%s %s %s %s %s %s", p.StudentID, p.Name, p.ClassCode, p.RegistrationStatus, p.AttendanceStatus, evidence))
		}
		return lines
	}
	check(joined(ctx, 2), "Hội thao 2025-2026 HK01 recorded=true",
		"9001 Nguyễn Văn An CTK47C approved present pending", "9002 Trần Thị Bình CTK48C approved present -")
	check(joined(advisor, 2), "Hội thao 2025-2026 HK01 recorded=true", "9001 Nguyễn Văn An CTK47C approved present pending")
	check(joined(advisor, 3), "Chưa điểm danh 2025-2026 HK01 recorded=false")
	if _, err := s.Activity(ctx, 99); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("unknown activity: %v", err)
	}
}
