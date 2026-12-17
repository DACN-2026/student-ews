package students

import (
	"context"
	"slices"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
)

// A student who registered nothing and has every required course and elective group, running
// courses counted as passed, has nothing to register: the progress list leaves them out. One
// short of elective credits stays.
func TestProgressLeavesOutStudentsWithNothingToRegister(t *testing.T) {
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
 INSERT INTO academic_years(code) VALUES ('2023-2024'),('2024-2025') ON CONFLICT DO NOTHING;
 INSERT INTO academic_terms(academic_year_id,code) SELECT id,'HK01' FROM academic_years WHERE code IN ('2023-2024','2024-2025') ON CONFLICT DO NOTHING;
 UPDATE academic_terms SET scores_finalized_at=NULL;
 INSERT INTO departments(code,name) VALUES ('DONE','Khoa') ON CONFLICT DO NOTHING;
 INSERT INTO majors(department_id,code,name) SELECT id,'DONE','Ngành' FROM departments WHERE code='DONE' ON CONFLICT DO NOTHING;
 INSERT INTO students(student_id,overview_data) VALUES ('900002','{}'),('900003','{}'),('900004','{}'),('900005','{}'),('900006','{}'),('900007','{}'),('900008','{}'),('900009','{}'),('900010','{}') ON CONFLICT DO NOTHING;
 UPDATE students SET student_class_id=(SELECT id FROM student_classes WHERE code='CTK46A'), is_in_class=true,
  overview_data=overview_data || '{"StudyProgramID":"CQ22CT-PM","StudyStatusID":"1"}' WHERE student_id LIKE '9000%';
 INSERT INTO curriculum_versions(kind,code,name,version,status,major_id,document,snapshot)
 SELECT 'FRAMEWORK','KHUNG-DONE','Khung',1,'PUBLISHED',m.id,d.doc,d.doc FROM majors m, (SELECT '{"graduation_credits":6,
  "blocks":[{"code":"B","name":"Chuyên nghiệp","required_credits":6}],
  "items":[{"course_code":"R1","course_name":"Bắt buộc","credits":3,"requirement":"REQUIRED","block_code":"B"},
   {"course_code":"E1","course_name":"Tự chọn 1","credits":3,"requirement":"ELECTIVE","block_code":"B"},
   {"course_code":"E2","course_name":"Tự chọn 2","credits":3,"requirement":"ELECTIVE","block_code":"B"}],
  "selection_groups":[{"code":"B","name":"Tự chọn chuyên ngành","block_code":"B","minimum_credits":3,"eligible_course_codes":["E1","E2"]}]}'::jsonb AS doc) d WHERE m.code='DONE';
 INSERT INTO curriculum_items(version_id,position,semester,course_code,course_name,credits,requirement,block_code)
 SELECT v.id,x.position,1,x.code,x.code,3,x.requirement,'B' FROM curriculum_versions v, (VALUES (0,'R1','REQUIRED'),(1,'E1','ELECTIVE'),(2,'E2','ELECTIVE')) x(position,code,requirement) WHERE v.code='KHUNG-DONE';
 INSERT INTO curriculum_versions(kind,code,name,version,status,major_id,cohort_id,framework_id,document,snapshot)
 SELECT 'APPLIED','CQ22CT-PM','CTĐT',1,'PUBLISHED',m.id,c.id,f.id,d.doc,d.doc FROM majors m, cohorts c, curriculum_versions f,
  (SELECT '{"semester_count":1,"items":[{"course_code":"R1","course_name":"Bắt buộc","credits":3,"semester":1},{"course_code":"E1","course_name":"Tự chọn 1","credits":3,"semester":1},{"course_code":"E2","course_name":"Tự chọn 2","credits":3,"semester":1}]}'::jsonb AS doc) d
 WHERE m.code='DONE' AND c.code='DHCQ2023' AND f.code='KHUNG-DONE';
 INSERT INTO curriculum_mappings(version_id,item_index,framework_item_id,mapping_type,status,admin_id)
 SELECT a.id,i.position,i.id,'SAME','CONFIRMED_EQUIVALENT',1 FROM curriculum_versions a, curriculum_items i JOIN curriculum_versions f ON f.id=i.version_id WHERE a.code='CQ22CT-PM' AND f.code='KHUNG-DONE';
 INSERT INTO curriculum_versions(kind,code,name,version,status,major_id,cohort_id,academic_term_id,document,snapshot)
 SELECT 'PLAN','KH-DONE','Kế hoạch',1,'PUBLISHED',m.id,c.id,t.id,'{"semester":1,"items":[{"course_code":"R1","course_name":"Bắt buộc","credits":3,"registration_rule":"MANDATORY"}]}','{}' FROM majors m, cohorts c, academic_terms t JOIN academic_years y ON y.id=t.academic_year_id WHERE m.code='DONE' AND c.code='DHCQ2023' AND y.code='2022-2023' AND t.code='HK01';
 INSERT INTO student_course_registrations (student_id,academic_year_id,academic_term_id,student_class_id,study_unit_id,schedule_study_unit_id,course_code,course_name,credits,curriculum_group_code,study_program_code,is_non_accumulating,is_civic_activity,result_status,imported_by)
 SELECT s.id,t.academic_year_id,t.id,s.student_class_id,s.student_id || v.code || y.code,'',v.code,v.code,3,'','CQ22CT-PM',false,false,v.result,1
 FROM (VALUES ('900001','R1','2022-2023','PASSED'),('900001','E1','2022-2023','PASSED'),
  ('900002','R1','2022-2023','PASSED'),
  ('900003','R1','2022-2023','PASSED'),('900003','E1','2022-2023','NO_RESULT'),
  ('900005','R1','2022-2023','PASSED'),('900005','E1','2022-2023','PASSED'),('900005','E2','2023-2024','PENDING'),
  ('900006','R1','2022-2023','FAILED'),('900006','E1','2022-2023','PASSED'),
  ('900007','R1','2022-2023','PASSED'),('900007','X9','2023-2024','PENDING'),
  ('900008','R1','2022-2023','FAILED'),('900008','R1','2023-2024','PENDING'),
  ('900009','R1','2022-2023','FAILED'),('900009','R1','2024-2025','PENDING'),
  ('900010','E1','2024-2025','PENDING'),('900010','X9','2023-2024','PENDING')) v(sid,code,year,result)
 JOIN students s ON s.student_id=v.sid JOIN academic_years y ON y.code=v.year JOIN academic_terms t ON t.academic_year_id=y.id AND t.code='HK01'`)
	var classID, termID int64
	if err := pool.QueryRow(ctx, `SELECT (SELECT id FROM student_classes WHERE code='CTK46A'),
 (SELECT t.id FROM academic_terms t JOIN academic_years y ON y.id=t.academic_year_id WHERE y.code='2023-2024' AND t.code='HK01')`).Scan(&classID, &termID); err != nil {
		t.Fatal(err)
	}
	report, err := NewService(pool).RegistrationProgress(ctx, RegistrationProgressParams{StudentClassID: classID, AcademicTermID: termID})
	if err != nil {
		t.Fatal(err)
	}
	listed := map[string]StudentRegistrationProgress{}
	ids := []string{}
	for _, item := range report.Items {
		listed[item.StudentID] = item
		ids = append(ids, item.StudentID)
	}
	slices.Sort(ids)
	if !slices.Equal(ids, []string{"900002", "900004", "900005", "900006", "900007", "900008", "900009", "900010"}) || report.Completed != 2 {
		t.Fatalf("listed %v, left out %d", ids, report.Completed)
	}
	short := listed["900002"]
	if !short.ProgramEnded || len(short.CurriculumShortGroups) != 1 ||
		short.CurriculumShortGroups[0] != (CurriculumShort{"B", "Tự chọn chuyên ngành", 0, 3}) {
		t.Fatalf("elective short: %+v", short)
	}
	// Past the last semester there is no plan to compare with: debts and elective credits decide.
	if got := listed["900005"].Status; got != ProgressOnTrack {
		t.Fatalf("registered and nothing left: %s", got)
	}
	if got := listed["900007"].Status; got != ProgressNeedsAttention {
		t.Fatalf("registered but short of electives: %s", got)
	}
	// A course registered again, in this term or a later one, is not owed.
	for _, id := range []string{"900008", "900009"} {
		if item := listed[id]; len(item.OutstandingDebts) != 0 {
			t.Fatalf("%s owes a registered course: %+v", id, item.OutstandingDebts)
		}
	}
	if failed := listed["900006"]; len(failed.OutstandingDebts) != 1 || failed.OutstandingDebts[0].CourseCode != "R1" {
		t.Fatalf("owed: %+v", failed)
	}
	// An elective registered for a later term counts, and a required course never taken is not a debt.
	if item := listed["900010"]; item.Status != ProgressOnTrack || len(item.CurriculumShortGroups) != 0 {
		t.Fatalf("never taken: %+v", item)
	}

	// A class whose intake is after the viewed term is not listed: it has nothing to register yet.
	exec(`INSERT INTO cohorts(code,name,enroll_year) VALUES ('LATE','Khóa sau',2024) ON CONFLICT DO NOTHING;
 INSERT INTO student_classes(cohort_id,code,name) SELECT id,'LATE1','Lớp khóa sau' FROM cohorts WHERE code='LATE' ON CONFLICT DO NOTHING;
 INSERT INTO students(student_id,overview_data) VALUES ('800001','{"StudyStatusID":"1"}') ON CONFLICT DO NOTHING;
 UPDATE students SET student_class_id=(SELECT id FROM student_classes WHERE code='LATE1'), is_in_class=true WHERE student_id='800001';
 INSERT INTO student_course_registrations (student_id,academic_year_id,academic_term_id,student_class_id,study_unit_id,schedule_study_unit_id,course_code,course_name,credits,curriculum_group_code,study_program_code,is_non_accumulating,is_civic_activity,result_status,imported_by)
 SELECT s.id,t.academic_year_id,t.id,s.student_class_id,'late-1','','R1','R1',3,'','CQ22CT-PM',false,false,'PENDING',1 FROM students s, academic_years y JOIN academic_terms t ON t.academic_year_id=y.id AND t.code='HK01' WHERE s.student_id='800001' AND y.code='2024-2025'`)
	// 800002 first registers in HK02: the school registers the first term, students do it from the second.
	exec(`INSERT INTO academic_terms(academic_year_id,code) SELECT id,'HK02' FROM academic_years WHERE code='2024-2025' ON CONFLICT DO NOTHING;
 INSERT INTO students(student_id,overview_data) VALUES ('800002','{"StudyStatusID":"1"}') ON CONFLICT DO NOTHING;
 UPDATE students SET student_class_id=(SELECT id FROM student_classes WHERE code='LATE1'), is_in_class=true WHERE student_id='800002';
 INSERT INTO student_course_registrations (student_id,academic_year_id,academic_term_id,student_class_id,study_unit_id,schedule_study_unit_id,course_code,course_name,credits,curriculum_group_code,study_program_code,is_non_accumulating,is_civic_activity,result_status,imported_by)
 SELECT s.id,t.academic_year_id,t.id,s.student_class_id,'late-2','','R1','R1',3,'','CQ22CT-PM',false,false,'PENDING',1 FROM students s, academic_years y JOIN academic_terms t ON t.academic_year_id=y.id AND t.code='HK02' WHERE s.student_id='800002' AND y.code='2024-2025'`)
	for year, want := range map[string]int{"2023-2024": 0, "2024-2025": 2} {
		var lateClass, lateTerm int64
		if err := pool.QueryRow(ctx, `SELECT (SELECT id FROM student_classes WHERE code='LATE1'),
 (SELECT t.id FROM academic_terms t JOIN academic_years y ON y.id=t.academic_year_id WHERE y.code=$1 AND t.code='HK01')`, year).Scan(&lateClass, &lateTerm); err != nil {
			t.Fatal(err)
		}
		late, err := NewService(pool).RegistrationProgress(ctx, RegistrationProgressParams{StudentClassID: lateClass, AcademicTermID: lateTerm})
		if err != nil {
			t.Fatal(err)
		}
		if len(late.Items)+late.Completed != want {
			t.Fatalf("%s: listed %d, left out %d, want %d", year, len(late.Items), late.Completed, want)
		}
	}
	for _, want := range []struct{ term, student, status string }{{"HK01", "800002", ProgressNotRequired}, {"HK02", "800001", ProgressNotRegistered}} {
		var lateClass, lateTerm int64
		if err := pool.QueryRow(ctx, `SELECT (SELECT id FROM student_classes WHERE code='LATE1'),
 (SELECT t.id FROM academic_terms t JOIN academic_years y ON y.id=t.academic_year_id WHERE y.code='2024-2025' AND t.code=$1)`, want.term).Scan(&lateClass, &lateTerm); err != nil {
			t.Fatal(err)
		}
		late, err := NewService(pool).RegistrationProgress(ctx, RegistrationProgressParams{StudentClassID: lateClass, AcademicTermID: lateTerm})
		if err != nil {
			t.Fatal(err)
		}
		at := slices.IndexFunc(late.Items, func(item StudentRegistrationProgress) bool { return item.StudentID == want.student })
		if at < 0 || late.Items[at].Status != want.status {
			t.Fatalf("%s %s: %+v", want.term, want.student, late.Items)
		}
	}

}

// A program listed only up to semester 5 of 9 (no specialization yet) has not ended.
func TestProgramEndsAfterItsLastSemesterOnly(t *testing.T) {
	program := curriculum.ProgressProgram{SemesterCount: 9,
		Courses:  map[string]curriculum.ProgramCourse{"R1": {Semester: 5}},
		Schedule: []curriculum.ScheduledTerm{{YearCode: "2025-2026", TermCode: "HK01", Semester: 5}}}
	if programEnded(program, "2026-2027", "HK01") {
		t.Fatal("ended after semester 5 of 9")
	}
	program.Schedule = append(program.Schedule, curriculum.ScheduledTerm{YearCode: "2027-2028", TermCode: "HK01", Semester: 9})
	if programEnded(program, "2027-2028", "HK01") || !programEnded(program, "2027-2028", "HK02") {
		t.Fatal("ends after the term of semester 9")
	}
}
