package students

import (
	"context"
	"testing"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
)

// The school marks some courses of the running term (thesis, internship) as graded before any
// grade exists. Until the term's scores are finalized they are awaited, not failed or owed.
func TestBlankResultOfOpenTermIsAwaited(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	seedRegistrationCatalog(t, pool)
	exec := func(sql string) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	exec(`DELETE FROM curriculum_versions;
 INSERT INTO academic_years(code) VALUES ('2023-2024') ON CONFLICT DO NOTHING;
 INSERT INTO academic_terms(academic_year_id,code) SELECT id,'HK01' FROM academic_years WHERE code='2023-2024' ON CONFLICT DO NOTHING;
 UPDATE academic_terms SET scores_finalized_at=NULL;
 INSERT INTO departments(code,name) VALUES ('OPEN','Khoa') ON CONFLICT DO NOTHING;
 INSERT INTO majors(department_id,code,name) SELECT id,'OPEN','Ngành' FROM departments WHERE code='OPEN' ON CONFLICT DO NOTHING;
 UPDATE students SET student_class_id=(SELECT id FROM student_classes WHERE code='CTK46A') WHERE student_id='900001';
 INSERT INTO curriculum_versions(kind,code,name,version,status,major_id,cohort_id,document,snapshot)
 SELECT 'APPLIED','CQ22CT-PM','CTĐT',1,'PUBLISHED',m.id,c.id,'{"items":[]}','{"items":[]}' FROM majors m, cohorts c WHERE m.code='OPEN' AND c.code='DHCQ2023';
 INSERT INTO curriculum_versions(kind,code,name,version,status,major_id,cohort_id,academic_term_id,document,snapshot)
 SELECT 'PLAN','KH-OPEN','Kế hoạch',1,'PUBLISHED',m.id,c.id,t.id,d.doc,d.doc FROM majors m, cohorts c, academic_terms t JOIN academic_years y ON y.id=t.academic_year_id,
 (SELECT '{"kind":"PLAN","items":[{"course_code":"20CT1101","course_name":"Nhập môn","credits":3,"registration_rule":"MANDATORY"}]}'::jsonb AS doc) d
 WHERE m.code='OPEN' AND c.code='DHCQ2023' AND y.code='2022-2023' AND t.code='HK01'`)
	s := NewService(pool)
	file := `[{"NamHoc":"2022-2023","DanhSachDiem":[{"HocKy":"HK01","DanhSachDiemHK":[` +
		registrationRowJSON("") +
		`]}]},{"NamHoc":"2023-2024","DanhSachDiem":[{"HocKy":"HK01","DanhSachDiemHK":[` +
		registrationRowJSON(`"YearStudy":"2023-2024","StudyUnitID":"23120CT1102","CurriculumID":"20CT1102","NotScore":"1"`) +
		`]}]}]`
	preview, err := s.ImportCourseRegistrations(ctx, []byte(file), false, "", "open-term", 1)
	if err != nil || len(preview.Errors) != 0 {
		t.Fatalf("%+v %v", preview, err)
	}
	if _, err = s.ImportCourseRegistrations(ctx, []byte(file), true, preview.PreviewToken, "open-term", 1); err != nil {
		t.Fatal(err)
	}
	var classID, nextTermID int64
	if err = pool.QueryRow(ctx, `SELECT (SELECT id FROM student_classes WHERE code='CTK46A'),
 (SELECT t.id FROM academic_terms t JOIN academic_years y ON y.id=t.academic_year_id WHERE y.code='2023-2024' AND t.code='HK01')`).Scan(&classID, &nextTermID); err != nil {
		t.Fatal(err)
	}

	// The same readings before and after the first term's scores are finalized.
	check := func(owed, waiting int, status string) {
		t.Helper()
		report, err := s.RegistrationProgress(ctx, RegistrationProgressParams{StudentClassID: classID, AcademicTermID: nextTermID})
		if err != nil || len(report.Items) != 1 || len(report.Items[0].OutstandingDebts) != owed {
			t.Fatalf("progress: %+v %v", report.Items, err)
		}
		terms, err := s.CourseRegistrationTerms(ctx, "900001")
		if err != nil || len(terms.NotPassed) != owed || int(terms.Terms[1].NotPassed) != owed || int(terms.Terms[1].WithoutScore) != waiting {
			t.Fatalf("terms: %+v %v", terms, err)
		}
		page, err := s.ListCourseRegistrationTermSummaries(ctx, db.ListCourseRegistrationTermSummariesParams{PageLimit: 20}, 1)
		if err != nil || len(page.Items) != 2 || int(page.Items[1].NotPassed) != owed || int(page.Items[1].WithoutScore) != waiting {
			t.Fatalf("list: %+v %v", page.Items, err)
		}
		scores, err := s.StudentCourseScores(ctx, "900001")
		if err != nil {
			t.Fatal(err)
		}
		comparison, err := s.CourseRegistrationComparison(ctx, "900001", terms.Terms[1].AcademicTermID)
		if err != nil || len(comparison.Items) != 1 || comparison.Items[0].ResultStatus != status {
			t.Fatalf("comparison: %+v %v %+v", comparison.Items, err, scores)
		}
		var termID int64
		if err = pool.QueryRow(ctx, "SELECT $1::bigint", terms.Terms[1].AcademicTermID).Scan(&termID); err != nil {
			t.Fatal(err)
		}
		q := db.New(pool)
		unfinished, err := q.UnfinishedCoursesForStatistics(ctx, db.UnfinishedCoursesForStatisticsParams{AcademicTermID: termID})
		if err != nil || len(unfinished) != owed {
			t.Fatalf("unfinished: %+v %v", unfinished, err)
		}
		statistics, err := q.StudentsForStatistics(ctx, db.StudentsForStatisticsParams{AcademicTermID: termID})
		if err != nil || len(statistics) != 1 || int(statistics[0].UnfinishedCount) != owed || int(statistics[0].PendingCount) != waiting {
			t.Fatalf("statistics: %+v %v", statistics, err)
		}
	}
	check(0, 1, ResultPending)
	exec("UPDATE academic_terms SET scores_finalized_at=now() WHERE id IN (SELECT t.id FROM academic_terms t JOIN academic_years y ON y.id=t.academic_year_id WHERE y.code='2022-2023')")
	check(1, 0, ResultNoResult)
}
