package students

import (
	"context"
	"encoding/json"
	"os"
	"testing"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5/pgxpool"
)

func studentTestPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("STUDENTS_TEST_DSN")
	if dsn == "" {
		t.Skip("set STUDENTS_TEST_DSN to run against academic360_students_verify")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	var name string
	if err = pool.QueryRow(ctx, "SELECT current_database()").Scan(&name); err != nil || name != "academic360_students_verify" {
		t.Fatalf("unsafe test database %q: %v", name, err)
	}
	// This database is dedicated to this suite and may be reset.
	if _, err = pool.Exec(ctx, "TRUNCATE students, student_classes, cohorts, school_activities, audit_events, admin_auth_events, admin_sessions, admin_accounts RESTART IDENTITY CASCADE"); err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, "INSERT INTO admin_accounts(id, username, password_hash) VALUES (1,'test','test')"); err != nil {
		t.Fatal(err)
	}

	if _, err = pool.Exec(ctx, "INSERT INTO cohorts (code, name) VALUES ('DHCQ2023', 'Khóa 47'), ('DHCQ2024', 'Khóa 48')"); err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, `INSERT INTO student_classes (code, name, cohort_id)
 SELECT 'CTK47C', 'CTK47C', id FROM cohorts WHERE code='DHCQ2023'
 UNION ALL SELECT 'CTK48C', 'CTK48C', id FROM cohorts WHERE code='DHCQ2024'`); err != nil {
		t.Fatal(err)
	}
	return pool
}

func TestImportPreservesContactsAndSources(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	service := NewService(pool)
	rows := func(body string) []json.RawMessage {
		var r []json.RawMessage
		if e := json.Unmarshal([]byte(body), &r); e != nil {
			t.Fatal(e)
		}
		return r
	}
	overview := rows(`[{"StudentID":"001","StudentNameWithoutID":"  Y-ba","BirthDay":"16/02/2005","StudyProgramID":"CQ23CT-PM","ClassStudentID":"CTK47C","IsInClass":true}]`)
	preview, err := service.Import(ctx, "overview", overview, false, "preview", 1)
	if err != nil || preview.Create != 1 {
		t.Fatalf("preview=%+v %v", preview, err)
	}
	var count int
	_ = pool.QueryRow(ctx, "SELECT count(*) FROM students").Scan(&count)
	if count != 0 {
		t.Fatal("preview wrote rows")
	}
	result, err := service.Import(ctx, "overview", overview, true, "first", 1)
	if err != nil || !result.Confirmed || result.Create != 1 {
		t.Fatalf("import=%+v %v", result, err)
	}
	_, err = service.Update(ctx, "001", map[string]json.RawMessage{"custom_student_phone": json.RawMessage(`"0901234567"`), "custom_temporary_address": json.RawMessage(`"Nhà trọ"`), "custom_parent_phone": json.RawMessage(`"0912345678"`)}, "contacts", 1)
	if err != nil {
		t.Fatal(err)
	}
	detail := rows(`[{"StudentID":"001","StudentName":"Y-ba","PW":"must-not-persist","MobilePhone":"0999999999","StudyStatusID":"1","StudyStatusName":"Còn học","StudyProgramID":"CQ23CT-MMT","Gender":true,"Genders":"Nam"}]`)
	_, err = service.Import(ctx, "detail", detail, true, "detail", 1)
	if err != nil {
		t.Fatal(err)
	}
	_, err = service.Import(ctx, "overview", rows(`[{"StudentID":"001","ClassStudentID":"CTK48C"}]`), true, "change", 1)
	if err != nil {
		t.Fatal(err)
	}
	p, err := service.Get(ctx, "001")
	if err != nil || p.Name != "Y-ba" || p.ProgramCode != "CQ23CT-MMT" || p.ClassCode != "CTK48C" || p.CourseCode != "DHCQ2024" || !p.StudentClassID.Valid || !p.CohortID.Valid || p.Birthday != "16/02/2005" || p.CustomStudentPhone != "0901234567" || p.CustomParentPhone != "0912345678" || p.CustomTemporaryAddress != "Nhà trọ" {
		t.Fatalf("profile=%+v err=%v", p, err)
	}
	repeat, err := service.Import(ctx, "detail", detail, true, "repeat", 1)
	if err != nil || repeat.Unchanged != 1 {
		t.Fatalf("repeat=%+v err=%v", repeat, err)
	}
	_ = pool.QueryRow(ctx, "SELECT count(*) FROM audit_events").Scan(&count)
	if count != 4 {
		t.Fatalf("audit count=%d", count)
	}
	var leaked bool
	_ = pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM students WHERE detail_data::text LIKE '%must-not-persist%') OR EXISTS(SELECT 1 FROM audit_events WHERE after_data::text LIKE '%must-not-persist%')`).Scan(&leaked)
	if leaked {
		t.Fatal("password leaked")
	}
	bad := rows(`[{"StudentID":"NEW"},{"StudentID":"BAD","Birthday":"31/02/2005"}]`)
	result, err = service.Import(ctx, "detail", bad, true, "invalid", 1)
	if err != nil || len(result.Errors) != 1 || result.Confirmed {
		t.Fatalf("invalid=%+v err=%v", result, err)
	}
	_ = pool.QueryRow(ctx, "SELECT count(*) FROM students WHERE student_id='NEW'").Scan(&count)
	if count != 0 {
		t.Fatal("partial invalid import")
	}
	result, err = service.Import(ctx, "overview", append(overview, overview...), true, "duplicate", 1)
	if err != nil || len(result.Errors) != 1 {
		t.Fatalf("duplicate=%+v %v", result, err)
	}
	response, err := service.History(ctx, "001")
	if err != nil {
		t.Fatal(err)
	}
	encoded, err := json.Marshal(response)
	if err != nil {
		t.Fatal(err)
	}
	var history struct {
		Items []struct {
			AfterData map[string]any `json:"after_data"`
		} `json:"items"`
	}
	if err := json.Unmarshal(encoded, &history); err != nil || len(history.Items) != 4 || history.Items[0].AfterData["student_id"] != "001" {
		t.Fatalf("history snapshots must be JSON objects: %s, %v", encoded, err)
	}
	// Force an audit failure and verify that the preceding upsert is rolled back.
	_, err = service.Import(ctx, "overview", rows(`[{"StudentID":"ROLLBACK"}]`), true, "audit-fail", 99)
	if err == nil {
		t.Fatal("expected audit FK error")
	}
	_ = pool.QueryRow(ctx, "SELECT count(*) FROM students WHERE student_id='ROLLBACK'").Scan(&count)
	if count != 0 {
		t.Fatal("audit failure did not roll back")
	}
	_, err = service.List(ctx, db.ListStudentsParams{Search: "Y-ba", PageLimit: 20})
	if err != nil {
		t.Fatal(err)
	}
	_, err = service.Update(ctx, "001", map[string]json.RawMessage{"custom_student_phone": json.RawMessage(`""`)}, "clear", 1)
	if err != nil {
		t.Fatal(err)
	}
	p, _ = service.Get(ctx, "001")
	if p.CustomStudentPhone != "" || p.CustomParentPhone != "0912345678" {
		t.Fatalf("partial clear=%+v", p)
	}
}

func TestStudentImportResolvesClassAndClassCohort(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	service := NewService(pool)
	var class47, class48, cohort47, cohort48 int64
	if err := pool.QueryRow(ctx, "SELECT id, cohort_id FROM student_classes WHERE code='CTK47C'").Scan(&class47, &cohort47); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, "SELECT id, cohort_id FROM student_classes WHERE code='CTK48C'").Scan(&class48, &cohort48); err != nil {
		t.Fatal(err)
	}
	run := func(kind, body string, confirm bool) ImportResult {
		t.Helper()
		var rows []json.RawMessage
		if err := json.Unmarshal([]byte(body), &rows); err != nil {
			t.Fatal(err)
		}
		result, err := service.Import(ctx, kind, rows, confirm, "class-cohort-test", 1)
		if err != nil {
			t.Fatal(err)
		}
		return result
	}
	assertLinks := func(id string, classID, cohortID int64, courseCode string) {
		t.Helper()
		p, err := service.Get(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		if p.StudentClassID.Valid != (classID != 0) || p.StudentClassID.Int64 != classID || p.CohortID.Valid != (cohortID != 0) || p.CohortID.Int64 != cohortID || p.CourseCode != courseCode {
			t.Fatalf("unexpected links for %s: %+v", id, p)
		}
	}
	body := `[{"StudentID":"LINKED","ClassStudentID":" CTK47C "}]`
	preview := run("overview", body, false)
	if preview.Create != 1 || len(preview.Errors) != 0 || preview.Confirmed {
		t.Fatalf("preview=%+v", preview)
	}
	var count int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM students").Scan(&count); err != nil || count != 0 {
		t.Fatalf("preview wrote students: %d %v", count, err)
	}
	if result := run("overview", body, true); !result.Confirmed {
		t.Fatalf("import=%+v", result)
	}
	assertLinks("LINKED", class47, cohort47, "DHCQ2023")
	// CourseID remains source data: the linked cohort always comes from the resolved class.
	if result := run("detail", `[{"StudentID":"LINKED","CourseID":"DHCQ2024"}]`, true); !result.Confirmed {
		t.Fatalf("detail=%+v", result)
	}
	assertLinks("LINKED", class47, cohort47, "DHCQ2023")
	var auditCourse string
	if err := pool.QueryRow(ctx, "SELECT after_data->>'course_code' FROM audit_events ORDER BY id DESC LIMIT 1").Scan(&auditCourse); err != nil || auditCourse != "DHCQ2023" {
		t.Fatalf("audit must use linked cohort: %q %v", auditCourse, err)
	}
	p, err := service.Get(ctx, "LINKED")
	if err != nil || p.Detail["CourseID"] != "DHCQ2024" {
		t.Fatalf("source CourseID lost: %+v %v", p, err)
	}
	page, err := service.List(ctx, db.ListStudentsParams{ClassCode: "CTK47C", CourseCode: "DHCQ2023", PageLimit: 20})
	if err != nil {
		t.Fatal(err)
	}
	encoded, err := json.Marshal(page)
	if err != nil {
		t.Fatal(err)
	}
	var listed struct {
		Items      []Profile `json:"items"`
		Pagination struct {
			Total int `json:"total_count"`
		} `json:"pagination"`
	}
	if err = json.Unmarshal(encoded, &listed); err != nil || len(listed.Items) != 1 || listed.Pagination.Total != 1 || listed.Items[0].CourseCode != "DHCQ2023" {
		t.Fatalf("linked filters=%s %v", encoded, err)
	}
	if result := run("detail", `[{"StudentID":"LINKED","ClassStudentID":"CTK48C"}]`, true); !result.Confirmed {
		t.Fatalf("class change=%+v", result)
	}
	assertLinks("LINKED", class48, cohort48, "DHCQ2024")
	if result := run("overview", body, true); result.Unchanged != 1 || !result.Confirmed {
		t.Fatalf("S1 should not override S2 class: %+v", result)
	}
	assertLinks("LINKED", class48, cohort48, "DHCQ2024")
	var beforeAudit int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM audit_events").Scan(&beforeAudit); err != nil {
		t.Fatal(err)
	}
	for _, confirm := range []bool{false, true} {
		result := run("overview", `[{"StudentID":"VALID","ClassStudentID":"CTK47C"},{"StudentID":"INVALID","ClassStudentID":"UNKNOWN"}]`, confirm)
		if result.Confirmed || len(result.Errors) != 1 || result.Errors[0].Row != 2 {
			t.Fatalf("missing class=%+v", result)
		}
		if err := pool.QueryRow(ctx, "SELECT count(*) FROM students WHERE student_id IN ('VALID','INVALID')").Scan(&count); err != nil || count != 0 {
			t.Fatalf("partial batch written: %d %v", count, err)
		}
	}
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM audit_events").Scan(&count); err != nil || count != beforeAudit {
		t.Fatalf("invalid batch changed audit: %d %v", count, err)
	}
	// Removing the S2 class falls back to S1; clearing both sources removes both links.
	if result := run("detail", `[{"StudentID":"LINKED","ClassStudentID":null}]`, true); !result.Confirmed {
		t.Fatalf("fallback=%+v", result)
	}
	assertLinks("LINKED", class47, cohort47, "DHCQ2023")
	if result := run("overview", `[{"StudentID":"LINKED","ClassStudentID":""}]`, true); !result.Confirmed {
		t.Fatalf("clear=%+v", result)
	}
	assertLinks("LINKED", 0, 0, "DHCQ2024")
	if result := run("detail", `[{"StudentID":"COURSE_ONLY","CourseID":"DHCQ2023"}]`, true); !result.Confirmed {
		t.Fatalf("course-only=%+v", result)
	}
	assertLinks("COURSE_ONLY", 0, 0, "DHCQ2023")
	// Reimporting an unlinked legacy snapshot repairs links even when its JSON is unchanged.
	if _, err := pool.Exec(ctx, `INSERT INTO students(student_id,overview_data) VALUES ('LEGACY','{"StudentID":"LEGACY","ClassStudentID":"CTK47C"}')`); err != nil {
		t.Fatal(err)
	}
	result := run("overview", `[{"StudentID":"LEGACY","ClassStudentID":"CTK47C"}]`, true)
	if !result.Confirmed || result.Update != 1 || result.Unchanged != 0 {
		t.Fatalf("repair=%+v", result)
	}
	assertLinks("LEGACY", class47, cohort47, "DHCQ2023")
	for _, statement := range []string{"UPDATE students SET student_class_id=999999 WHERE student_id='LEGACY'", "UPDATE students SET cohort_id=999999 WHERE student_id='LEGACY'"} {
		if _, err := pool.Exec(ctx, statement); err == nil {
			t.Fatal("foreign key accepted nonexistent catalog ID")
		}
	}
}

func TestRosterImportRequiresConfirmationWithinSelectedClasses(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	service := NewService(pool)
	parse := func(body string) []json.RawMessage {
		t.Helper()
		var rows []json.RawMessage
		if err := json.Unmarshal([]byte(body), &rows); err != nil {
			t.Fatal(err)
		}
		return rows
	}
	run := func(body string, confirm bool, options ImportOptions) ImportResult {
		t.Helper()
		result, err := service.Import(ctx, "overview", parse(body), confirm, "roster", 1, options)
		if err != nil {
			t.Fatal(err)
		}
		return result
	}
	get := func(id string) Profile {
		t.Helper()
		p, err := service.Get(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		return p
	}
	seed := `[{"StudentID":"A","StudentNameWithoutID":"Name A","ClassStudentID":"CTK47C"},{"StudentID":"B","StudentNameWithoutID":"Name B","ClassStudentID":"CTK47C","IsInClass":true},{"StudentID":"C","ClassStudentID":"CTK48C"},{"StudentID":"D"}]`
	if r := run(seed, true, ImportOptions{}); !r.Confirmed || r.Create != 4 {
		t.Fatalf("seed=%+v", r)
	}
	if p := get("B"); p.Status != "Còn học" || p.StatusCode != "1" || !p.IsInClass {
		t.Fatalf("default status=%+v", p)
	}
	if _, err := service.Update(ctx, "B", map[string]json.RawMessage{"custom_student_phone": json.RawMessage(`"0901234567"`)}, "contact", 1); err != nil {
		t.Fatal(err)
	}
	scope := ImportOptions{ClassCodes: []string{"CTK47C"}}
	body := `[{"StudentID":"A","StudentNameWithoutID":"Updated A","ClassStudentID":"CTK47C"}]`
	preview := run(body, false, scope)
	if preview.Confirmed || !preview.NeedsConfirmation || len(preview.MissingStudents) != 1 || preview.MissingStudents[0].StudentID != "B" || preview.MissingStudents[0].Name != "Name B" || preview.MissingStudents[0].ClassCode != "CTK47C" || preview.MissingToken == "" {
		t.Fatalf("preview=%+v", preview)
	}
	if !get("B").IsInClass || get("A").Name != "Name A" {
		t.Fatal("preview changed records")
	}
	for _, option := range []ImportOptions{scope, {ClassCodes: scope.ClassCodes, ConfirmMissing: true, MissingToken: "invalid"}} {
		result := run(body, true, option)
		if result.Confirmed || !result.NeedsConfirmation || !get("B").IsInClass || get("A").Name != "Name A" {
			t.Fatalf("unconfirmed write: %+v", result)
		}
	}
	accepted := scope
	accepted.ConfirmMissing = true
	accepted.MissingToken = preview.MissingToken
	result := run(body, true, accepted)
	if !result.Confirmed || result.NeedsConfirmation || result.MarkedAbsent != 1 {
		t.Fatalf("confirm=%+v", result)
	}
	b := get("B")
	if b.IsInClass || b.Status != "Không còn trong lớp" || b.StatusCode != "not_in_class" || b.CustomStudentPhone != "0901234567" || b.Overview["IsInClass"] != true {
		t.Fatalf("absence should preserve source/custom: %+v", b)
	}
	if !get("C").IsInClass || !get("D").IsInClass || get("A").Name != "Updated A" {
		t.Fatal("wrong roster scope")
	}
	var count int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM audit_events WHERE action='mark_absent_from_class'").Scan(&count); err != nil || count != 1 {
		t.Fatalf("missing audit=%d %v", count, err)
	}
	page, err := service.List(ctx, db.ListStudentsParams{ClassCode: "CTK47C", StatusCode: "not_in_class", PageLimit: 20})
	if err != nil {
		t.Fatal(err)
	}
	encoded, err := json.Marshal(page)
	if err != nil {
		t.Fatal(err)
	}
	var listed struct {
		Items []Profile `json:"items"`
	}
	if err = json.Unmarshal(encoded, &listed); err != nil || len(listed.Items) != 1 || listed.Items[0].StudentID != "B" {
		t.Fatalf("inactive filter=%s %v", encoded, err)
	}
	if result := run(body, true, scope); !result.Confirmed || len(result.MissingStudents) != 0 || result.MarkedAbsent != 0 || result.Unchanged != 1 {
		t.Fatalf("repeat=%+v", result)
	}
	// A batch import without a full-class scope does not mark omissions absent.
	reappear := `[{"StudentID":"B","StudentNameWithoutID":"Name B","ClassStudentID":"CTK47C","IsInClass":true}]`
	if result := run(reappear, true, ImportOptions{}); !result.Confirmed || result.Update != 1 {
		t.Fatalf("reactivation=%+v", result)
	}
	if p := get("B"); !p.IsInClass || p.Status != "Còn học" || p.CustomStudentPhone != "0901234567" {
		t.Fatalf("reactivated=%+v", p)
	}
	// A new class member between preview and confirmation invalidates the reviewed list.
	preview = run(body, false, scope)
	if result := run(`[{"StudentID":"E","ClassStudentID":"CTK47C"}]`, true, ImportOptions{}); !result.Confirmed {
		t.Fatalf("new member=%+v", result)
	}
	accepted.MissingToken = preview.MissingToken
	stale := run(body, true, accepted)
	if stale.Confirmed || !stale.NeedsConfirmation || len(stale.MissingStudents) != 2 || stale.MissingToken == preview.MissingToken || !get("B").IsInClass || !get("E").IsInClass {
		t.Fatalf("stale confirmation=%+v", stale)
	}
	if result := run(`[{"StudentID":"C","ClassStudentID":"CTK48C"}]`, true, scope); result.Confirmed || len(result.Errors) != 1 {
		t.Fatalf("out-of-scope row=%+v", result)
	}
	// An explicitly empty complete-class roster must also be previewed and confirmed.
	empty := run(`[]`, false, scope)
	if len(empty.MissingStudents) != 3 || !empty.NeedsConfirmation {
		t.Fatalf("empty roster=%+v", empty)
	}
	accepted.MissingToken = empty.MissingToken
	_, err = service.Import(ctx, "overview", parse(`[]`), true, "audit-failure", 99, accepted)
	if err == nil || !get("A").IsInClass || !get("B").IsInClass || !get("E").IsInClass {
		t.Fatal("audit failure should roll back roster changes")
	}
	if result := run(`[]`, true, accepted); !result.Confirmed || result.MarkedAbsent != 3 {
		t.Fatalf("empty confirm=%+v", result)
	}
	if !get("C").IsInClass || !get("D").IsInClass {
		t.Fatal("empty class roster affected other students")
	}
}
