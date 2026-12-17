package students

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5/pgxpool"
)

func seedRegistrationCatalog(t *testing.T, pool *pgxpool.Pool) {
	t.Helper()
	_, err := pool.Exec(context.Background(), `
 DELETE FROM student_course_registrations;
 INSERT INTO academic_years(code) VALUES ('2022-2023') ON CONFLICT DO NOTHING;
 INSERT INTO academic_terms(academic_year_id,code) SELECT id,'HK01' FROM academic_years WHERE code='2022-2023' ON CONFLICT DO NOTHING;
 INSERT INTO student_classes(code,name,cohort_id) SELECT 'CTK46A','CTK46A',id FROM cohorts WHERE code='DHCQ2023' ON CONFLICT DO NOTHING;
 INSERT INTO students(student_id,overview_data) VALUES ('900001','{"StudentNameWithoutID":"Sinh Viên Mẫu"}');`)
	if err != nil {
		t.Fatal(err)
	}
}

func TestCourseRegistrationImportLifecycle(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedRegistrationCatalog(t, pool)
	s := NewService(pool)
	course := registrationRowJSON("")
	civic := registrationRowJSON(`"StudyUnitID":"221SHCD-CK1","CurriculumID":"SHCD-CK1","CurriculumName":"Sinh hoạt công dân 1","Credits":"0","NotScore":"1","NotComputeAverageScore":true`)
	file := registrationFileJSON(course, civic)
	run := func(contents string, confirm bool, token string) CourseRegistrationImportResult {
		t.Helper()
		result, err := s.ImportCourseRegistrations(ctx, []byte(contents), confirm, token, "registration-test", 1)
		if err != nil {
			t.Fatal(err)
		}
		return result
	}
	count := func(query string, want int) {
		t.Helper()
		var n int
		if err := pool.QueryRow(ctx, query).Scan(&n); err != nil || n != want {
			t.Fatalf("%s: %d want %d err %v", query, n, want, err)
		}
	}
	const rowsQuery = "SELECT count(*) FROM student_course_registrations"
	const auditQuery = "SELECT count(*) FROM audit_events WHERE entity_type='student_course_registration'"

	preview := run(file, false, "")
	if preview.Create != 2 || preview.StudentID != "900001" || preview.StudyProgramCode != "CQ22CT-PM" || len(preview.Terms) != 1 || preview.Terms[0].CivicActivities != 1 || preview.Terms[0].WithoutScore != 0 {
		t.Fatalf("%+v", preview)
	}
	count(rowsQuery, 0)
	if result := run(file, true, ""); !result.NeedsConfirmation || result.Confirmed {
		t.Fatalf("%+v", result)
	}
	if result := run(file, true, preview.PreviewToken); !result.Confirmed {
		t.Fatalf("%+v", result)
	}
	count(rowsQuery, 2)
	count(auditQuery, 2)

	// A token from before the write no longer matches the stored rows.
	if result := run(file, true, preview.PreviewToken); !result.NeedsConfirmation {
		t.Fatalf("stale token accepted: %+v", result)
	}
	again := run(file, false, "")
	if again.Unchanged != 2 || again.Create != 0 || again.Update != 0 {
		t.Fatalf("%+v", again)
	}
	if result := run(file, true, again.PreviewToken); !result.Confirmed {
		t.Fatalf("%+v", result)
	}
	count(auditQuery, 2)

	// A row absent from a later file stays stored and is reported.
	moved := registrationFileJSON(registrationRowJSON(`"ScheduleStudyUnitID":"22120CT110105"`))
	update := run(moved, false, "")
	if update.Update != 1 || update.MissingFromFile != 1 {
		t.Fatalf("%+v", update)
	}
	if result := run(moved, true, update.PreviewToken); !result.Confirmed {
		t.Fatalf("%+v", result)
	}
	count(rowsQuery, 2)
	count(auditQuery, 3)

	var unitID int64
	if err := pool.QueryRow(ctx, "SELECT id FROM student_course_registrations WHERE study_unit_id='22120CT1101'").Scan(&unitID); err != nil {
		t.Fatal(err)
	}
	history, err := s.CourseRegistrationHistory(ctx, unitID, 1, 20)
	if err != nil || len(history.Items) != 2 || history.Items[0].Action != "import_update" {
		t.Fatalf("%+v %v", history, err)
	}
	if strings.Contains(string(history.Items[0].AfterData), "MobilePhone") {
		t.Fatal("audit stored source fields")
	}

	list := func(params db.ListCourseRegistrationTermSummariesParams) CourseRegistrationTermSummaryPage {
		t.Helper()
		params.PageLimit = 20
		page, err := s.ListCourseRegistrationTermSummaries(ctx, params, 1)
		if err != nil {
			t.Fatal(err)
		}
		return page
	}
	summaries := list(db.ListCourseRegistrationTermSummariesParams{})
	if len(summaries.Items) != 1 || summaries.Pagination.TotalCount != 1 || len(summaries.StudyPrograms) != 1 {
		t.Fatalf("%+v", summaries)
	}
	row := summaries.Items[0]
	// The blank result of a term still open is awaited, not failed.
	if row.CourseCount != 1 || row.CivicActivities != 1 || row.AccumulatingCredits != 3 || row.WithoutScore != 1 || row.NotPassed != 0 || row.ClassCode != "CTK46A" || row.Comparison.Status != "NO_PROGRAM" || row.Comparison.ReviewCount != 0 {
		t.Fatalf("%+v", row)
	}
	// A course filter selects the term but keeps every row of it in the totals.
	if byCourse := list(db.ListCourseRegistrationTermSummariesParams{Course: "SHCD"}); len(byCourse.Items) != 1 || byCourse.Items[0].CourseCount != 1 || byCourse.Items[0].CivicActivities != 1 {
		t.Fatalf("%+v", byCourse)
	}
	for name, params := range map[string]db.ListCourseRegistrationTermSummariesParams{
		"course":  {Course: "KHONGCO"},
		"class":   {ClassCode: "KHONGCO"},
		"program": {StudyProgramCode: "KHONGCO"},
		"search":  {Search: "KHONGCO"},
		"term":    {AcademicTermID: 999999},
	} {
		if empty := list(params); len(empty.Items) != 0 {
			t.Fatalf("%s: %+v", name, empty)
		}
	}
	terms, err := s.CourseRegistrationTerms(ctx, "900001")
	if err != nil || terms.Name == "" || len(terms.Terms) != 1 || terms.Terms[0].CourseCount != 1 || terms.Terms[0].CivicActivities != 1 || terms.Terms[0].ClassCode != "CTK46A" {
		t.Fatalf("%+v %v", terms, err)
	}

	// Nothing has been published for this program, so no conclusion is drawn.
	comparison, err := s.CourseRegistrationComparison(ctx, "900001", 0)
	if err != nil || comparison.Status != "NO_PROGRAM" || comparison.Term == nil || len(comparison.Items) != 2 || comparison.Items[0].PlanStatus != "" || comparison.Credits.Total != 3 {
		t.Fatalf("%+v %v", comparison, err)
	}
	if _, err = s.CourseRegistrationComparison(ctx, "900001", 999999); !errors.Is(err, ErrInvalid) {
		t.Fatalf("unknown term: %v", err)
	}
}

func TestCourseRegistrationResultsAndRetakes(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedRegistrationCatalog(t, pool)
	if _, err := pool.Exec(ctx, `INSERT INTO academic_years(code) VALUES ('2023-2024') ON CONFLICT DO NOTHING;
 INSERT INTO academic_terms(academic_year_id,code) SELECT id,'HK01' FROM academic_years WHERE code='2023-2024' ON CONFLICT DO NOTHING;`); err != nil {
		t.Fatal(err)
	}
	s := NewService(pool)
	later := func(unit, code, overrides string) string {
		return registrationRowJSON(`"YearStudy":"2023-2024","StudyUnitID":"` + unit + `","CurriculumID":"` + code + `",` + overrides)
	}
	file := `[{"NamHoc":"2022-2023","DanhSachDiem":[{"HocKy":"HK01","DanhSachDiemHK":[` +
		registrationRowJSON(`"DiemTK_Chu":"F","IsPass":""`) + "," +
		registrationRowJSON(`"StudyUnitID":"22120CT1102","CurriculumID":"20CT1102","DiemTK_Chu":"VT","IsPass":""`) +
		`]}]},{"NamHoc":"2023-2024","DanhSachDiem":[{"HocKy":"HK01","DanhSachDiemHK":[` +
		later("23120CT1101", "20CT1101", `"DiemTK_Chu":"C","IsPass":"x"`) + "," +
		later("23120CT1102", "20CT1102", `"NotScore":"1","IsPass":null,"DiemTK_Chu":null`) +
		`]}]}]`
	preview, err := s.ImportCourseRegistrations(ctx, []byte(file), false, "", "registration-test", 1)
	if err != nil || len(preview.Errors) != 0 {
		t.Fatalf("%+v %v", preview, err)
	}
	if result, err := s.ImportCourseRegistrations(ctx, []byte(file), true, preview.PreviewToken, "registration-test", 1); err != nil || !result.Confirmed {
		t.Fatalf("%+v %v", result, err)
	}
	terms, err := s.CourseRegistrationTerms(ctx, "900001")
	if err != nil || terms.UnrecordedResults != 0 || len(terms.NotPassed) != 1 {
		t.Fatalf("%+v %v", terms, err)
	}
	if course := terms.NotPassed[0]; course.CourseCode != "20CT1102" || !course.Retaking || len(course.Attempts) != 2 || course.Attempts[0].ResultStatus != ResultAbsent {
		t.Fatalf("%+v", course)
	}
	if first := terms.Terms[1]; first.NotPassed != 2 || first.WithoutScore != 0 {
		t.Fatalf("%+v", first)
	}
	comparison, err := s.CourseRegistrationComparison(ctx, "900001", terms.Terms[0].AcademicTermID)
	if err != nil {
		t.Fatal(err)
	}
	for _, item := range comparison.Items {
		if item.Attempt != 2 || item.AttemptKind != AttemptRetake || item.PlanStatus != RegistrationRepeat {
			t.Fatalf("%+v", item)
		}
	}
	page, err := s.ListCourseRegistrationTermSummaries(ctx, db.ListCourseRegistrationTermSummariesParams{PageLimit: 20}, 1)
	if err != nil || len(page.Items) != 2 || page.Items[1].NotPassed != 2 || page.Items[0].WithoutScore != 1 {
		t.Fatalf("%+v %v", page, err)
	}

	// A row kept from before results were recorded asks for a new import and draws no conclusion.
	if _, err = pool.Exec(ctx, "UPDATE student_course_registrations SET result_status='UNRECORDED' WHERE study_unit_id='22120CT1102'"); err != nil {
		t.Fatal(err)
	}
	if terms, err = s.CourseRegistrationTerms(ctx, "900001"); err != nil || terms.UnrecordedResults != 1 || len(terms.NotPassed) != 0 {
		t.Fatalf("%+v %v", terms, err)
	}
	again, err := s.ImportCourseRegistrations(ctx, []byte(file), false, "", "registration-test", 1)
	if err != nil || again.Update != 1 || again.Unchanged != 3 {
		t.Fatalf("%+v %v", again, err)
	}
}

func TestCourseRegistrationImportBlocksWholeFile(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedRegistrationCatalog(t, pool)
	s := NewService(pool)
	for name, file := range map[string]string{
		"duplicate unit":  registrationFileJSON(registrationRowJSON(""), registrationRowJSON("")),
		"two students":    registrationFileJSON(registrationRowJSON(""), registrationRowJSON(`"StudentID":"900002","StudyUnitID":"22120CT1102"`)),
		"two programs":    registrationFileJSON(registrationRowJSON(""), registrationRowJSON(`"StudyProgramID":"CQ22CT-MMT","StudyUnitID":"22120CT1102"`)),
		"unknown student": registrationFileJSON(registrationRowJSON(`"StudentID":"900009"`)),
		"unknown class":   registrationFileJSON(registrationRowJSON(`"ClassStudentID":"KHONGCO"`)),
		"unknown year":    `[{"NamHoc":"2000-2001","DanhSachDiem":[{"HocKy":"HK01","DanhSachDiemHK":[` + registrationRowJSON(`"YearStudy":"2000-2001"`) + `]}]}]`,
	} {
		result, err := s.ImportCourseRegistrations(ctx, []byte(file), false, "", "registration-test", 1)
		if err != nil || len(result.Errors) == 0 || result.PreviewToken != "" {
			t.Fatalf("%s: %+v %v", name, result, err)
		}
	}
	var n int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM student_course_registrations").Scan(&n); err != nil || n != 0 {
		t.Fatal(n, err)
	}
}

func TestCourseRegistrationImportWarnings(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedRegistrationCatalog(t, pool)
	s := NewService(pool)
	file := registrationFileJSON(registrationRowJSON(`"StudentName":"TÊN KHÁC","StudyUnitID":"LECH-QUY-TAC"`))
	result, err := s.ImportCourseRegistrations(ctx, []byte(file), false, "", "registration-test", 1)
	if err != nil || len(result.Warnings) != 3 || result.PreviewToken == "" {
		t.Fatalf("%+v %v", result, err)
	}
}

func TestCourseRegistrationImportWarnsOnProgramConflict(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedRegistrationCatalog(t, pool)
	s := NewService(pool)
	if _, err := pool.Exec(ctx, `UPDATE students SET overview_data=overview_data||'{"StudyProgramID":"CQ22CT-MMT"}' WHERE student_id='900001'`); err != nil {
		t.Fatal(err)
	}
	conflict := func(file string) bool {
		t.Helper()
		result, err := s.ImportCourseRegistrations(ctx, []byte(file), false, "", "registration-test", 1)
		if err != nil || result.PreviewToken == "" {
			t.Fatalf("%+v %v", result, err)
		}
		return strings.Contains(strings.Join(result.Warnings, "|"), "khác mã CTĐT trong hồ sơ")
	}
	if !conflict(registrationFileJSON(registrationRowJSON(""))) {
		t.Fatal("program conflict not reported")
	}
	if conflict(registrationFileJSON(registrationRowJSON(`"StudyProgramID":"CQ22CT-MMT"`))) {
		t.Fatal("matching program reported")
	}
}

func TestRegistrationProgressForClass(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedRegistrationCatalog(t, pool)
	if _, err := pool.Exec(ctx, `INSERT INTO academic_years(code) VALUES ('2023-2024') ON CONFLICT DO NOTHING;
 INSERT INTO academic_terms(academic_year_id,code) SELECT id,'HK01' FROM academic_years WHERE code='2023-2024' ON CONFLICT DO NOTHING;
 INSERT INTO students(student_id,overview_data) VALUES ('900002','{"StudentNameWithoutID":"Chưa Đăng Ký"}');
 INSERT INTO students(student_id,is_in_class,overview_data) VALUES ('900003',false,'{"StudentNameWithoutID":"Đã Nghỉ"}');
 UPDATE students SET student_class_id=(SELECT id FROM student_classes WHERE code='CTK46A') WHERE student_id IN ('900001','900002','900003');`); err != nil {
		t.Fatal(err)
	}
	s := NewService(pool)
	file := registrationFileJSON(registrationRowJSON(`"NotScore":"1"`))
	preview, err := s.ImportCourseRegistrations(ctx, []byte(file), false, "", "progress-test", 1)
	if err != nil || len(preview.Errors) != 0 {
		t.Fatalf("%+v %v", preview, err)
	}
	if _, err = s.ImportCourseRegistrations(ctx, []byte(file), true, preview.PreviewToken, "progress-test", 1); err != nil {
		t.Fatal(err)
	}
	var classID, termID, emptyTermID int64
	if err = pool.QueryRow(ctx, `SELECT (SELECT id FROM student_classes WHERE code='CTK46A'),
 (SELECT t.id FROM academic_terms t JOIN academic_years y ON y.id=t.academic_year_id WHERE y.code='2022-2023' AND t.code='HK01'),
 (SELECT t.id FROM academic_terms t JOIN academic_years y ON y.id=t.academic_year_id WHERE y.code='2023-2024' AND t.code='HK01')`).Scan(&classID, &termID, &emptyTermID); err != nil {
		t.Fatal(err)
	}
	report, err := s.RegistrationProgress(ctx, RegistrationProgressParams{StudentClassID: classID, AcademicTermID: termID})
	if err != nil || !report.TermHasData || report.ClassCode != "CTK46A" || len(report.Items) != 3 {
		t.Fatalf("%+v %v", report, err)
	}
	// Most severe first: no plan is published for the program, so nothing can be concluded;
	// 900002 has no registration in any term, so its file was never imported.
	want := []struct{ student, status string }{{"900001", ProgressUndetermined}, {"900002", ProgressNoData}, {"900003", ProgressInactive}}
	for n, w := range want {
		if item := report.Items[n]; item.StudentID != w.student || item.Status != w.status {
			t.Fatalf("item %d: %+v", n, item)
		}
	}
	if first := report.Items[0]; first.Credits != 3 || first.PlanCredits != nil || first.PlanStatus != "NO_PROGRAM" || first.StudyProgramCode != "CQ22CT-PM" {
		t.Fatalf("%+v", first)
	}
	if report.Counts[ProgressNoData] != 1 || report.Counts[ProgressInactive] != 1 {
		t.Fatalf("%+v", report.Counts)
	}
	// A term without any imported registration concludes nothing about who did not register.
	empty, err := s.RegistrationProgress(ctx, RegistrationProgressParams{StudentClassID: classID, AcademicTermID: emptyTermID})
	if err != nil || empty.TermHasData || empty.Counts[ProgressNoData] != 2 || empty.Counts[ProgressNotRegistered] != 0 {
		t.Fatalf("%+v %v", empty, err)
	}
	// Once another class imports the later term, a student who registered before and not now is not registered.
	if _, err = pool.Exec(ctx, `INSERT INTO student_classes(code,name,cohort_id) SELECT 'CTK46B','CTK46B',id FROM cohorts WHERE code='DHCQ2023';
 INSERT INTO students(student_id,student_class_id,overview_data) SELECT '900004',id,'{}' FROM student_classes WHERE code='CTK46B';
 INSERT INTO student_course_registrations(student_id,academic_year_id,academic_term_id,student_class_id,study_unit_id,schedule_study_unit_id,course_code,course_name,credits,curriculum_group_code,study_program_code,is_non_accumulating,is_civic_activity,result_status,imported_by)
 SELECT s.id,t.academic_year_id,t.id,s.student_class_id,'23120CT1101','23120CT110101','20CT1101','Nhập môn',3,'NC','CQ22CT-PM',false,false,'PENDING',1
 FROM students s, academic_terms t JOIN academic_years y ON y.id=t.academic_year_id WHERE s.student_id='900004' AND y.code='2023-2024' AND t.code='HK01'`); err != nil {
		t.Fatal(err)
	}
	later, err := s.RegistrationProgress(ctx, RegistrationProgressParams{StudentClassID: classID, AcademicTermID: emptyTermID})
	if err != nil || !later.TermHasData || later.Items[0].StudentID != "900001" || later.Items[0].Status != ProgressNotRegistered || later.Counts[ProgressNoData] != 1 {
		t.Fatalf("%+v %v", later, err)
	}
	if _, err = s.RegistrationProgress(ctx, RegistrationProgressParams{StudentClassID: classID + 1000, AcademicTermID: termID}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("unknown class: %v", err)
	}
	// Without a class every class is checked: still most severe first, then by class. 900005 is in none.
	if _, err = pool.Exec(ctx, `INSERT INTO students(student_id,student_class_id,overview_data) SELECT '900000',id,'{}' FROM student_classes WHERE code='CTK46B';
 INSERT INTO students(student_id,overview_data) VALUES ('900005','{}');
 INSERT INTO admin_accounts(id,username,password_hash) VALUES (2,'gv','x')`); err != nil {
		t.Fatal(err)
	}
	all, err := s.RegistrationProgress(ctx, RegistrationProgressParams{AcademicTermID: emptyTermID})
	if err != nil || all.ClassCode != "" || all.StudentClassID != 0 {
		t.Fatalf("%+v %v", all, err)
	}
	var listed []string
	for _, item := range all.Items {
		listed = append(listed, item.ClassCode+"/"+item.StudentID)
	}
	if got := strings.Join(listed, " "); got != "CTK46A/900001 CTK46B/900004 CTK46A/900002 CTK46B/900000 CTK46A/900003" {
		t.Fatalf("every class = %s", got)
	}
	advisor := auth.WithActor(ctx, auth.Actor{AdminID: 2, Roles: []auth.Role{auth.RoleAdvisor}})
	if mine, err := s.RegistrationProgress(advisor, RegistrationProgressParams{AcademicTermID: emptyTermID}); err != nil || len(mine.Items) != 0 {
		t.Fatalf("an advisor without classes: %+v %v", mine, err)
	}
}
