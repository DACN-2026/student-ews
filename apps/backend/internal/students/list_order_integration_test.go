package students

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"testing"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
)

func TestStudentListOrdersByClassThenSpecializationThenGivenName(t *testing.T) {
	pool := studentTestPool(t)
	ctx := context.Background()
	// IDs run against the expected order, so ordering by ID cannot pass.
	if _, err := pool.Exec(ctx, `INSERT INTO students (student_id, detail_data, overview_data) VALUES
 ('01', '{"ClassStudentID":"CTK48C","StudyProgramID":"CQ24CT","StudentName":"Lê An"}', '{}'),
 ('02', '{"ClassStudentID":"CTK47C","StudyProgramID":"CQ23CT-PM","StudentName":"Hồ An"}', '{}'),
 ('03', '{"ClassStudentID":"CTK47C","StudyProgramID":"CQ23CT-MMT","StudentName":"Lê Thị Đào"}', '{}'),
 ('04', '{"ClassStudentID":"CTK47C","StudyProgramID":"CQ23CT-MMT","StudentName":"Trần Văn Bình"}', '{}'),
 ('05', '{"ClassStudentID":"CTK47C","StudyProgramID":"CQ23CT-MMT","StudentName":"Lê Văn Bình"}', '{}'),
 ('06', '{}', '{"ClassStudentID":"CTK47C","StudyProgramID":"CQ23CT-MMT","StudentNameWithoutID":"Nguyễn Văn Ân"}'),
 ('07', '{"ClassStudentID":"CTK47C","StudyProgramID":"CQ23CT-MMT","StudentName":"Vũ An"}', '{}')`); err != nil {
		t.Fatal(err)
	}
	var got []string
	// Two pages: the order has to hold across them, not only inside one.
	for _, offset := range []int32{0, 4} {
		page, err := NewService(pool).List(ctx, db.ListStudentsParams{PageLimit: 4, PageOffset: offset})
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
		if err = json.Unmarshal(encoded, &listed); err != nil {
			t.Fatal(err)
		}
		for _, item := range listed.Items {
			got = append(got, item.Name)
		}
	}
	want := []string{"Vũ An", "Nguyễn Văn Ân", "Lê Văn Bình", "Trần Văn Bình", "Lê Thị Đào", "Hồ An", "Lê An"}
	if !slices.Equal(got, want) {
		t.Fatalf("order = %q, want %q", got, want)
	}
}

func TestTermListsOrderByClassThenSpecializationThenGivenName(t *testing.T) {
	pool := studentTestPool(t)
	ctx := context.Background()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO academic_years (code) VALUES ('2051-2052') ON CONFLICT (code) DO NOTHING`)
	exec(`INSERT INTO academic_terms (academic_year_id, code) SELECT id, c FROM academic_years, unnest(ARRAY['HK01', 'HK02']) c WHERE code = '2051-2052' ON CONFLICT (academic_year_id, code) DO NOTHING`)
	// IDs run against the expected order.
	exec(`INSERT INTO students (student_id, student_class_id, overview_data)
 SELECT v.sid, c.id, jsonb_build_object('StudentNameWithoutID', v.name, 'StudyProgramID', v.program)
 FROM (VALUES ('01', 'CTK48C', 'CQ24CT', 'Lê An'), ('02', 'CTK47C', 'CQ23CT-PM', 'Hồ An'), ('03', 'CTK47C', 'CQ23CT-MMT', 'Lê Thị Đào'),
  ('04', 'CTK47C', 'CQ23CT-MMT', 'Trần Văn Bình'), ('05', 'CTK47C', 'CQ23CT-MMT', 'Nguyễn Văn Ân')) v(sid, class, program, name)
 JOIN student_classes c ON c.code = v.class`)
	const rows = ` FROM students s JOIN student_classes c ON c.id = s.student_class_id, academic_terms t JOIN academic_years y ON y.id = t.academic_year_id WHERE y.code = '2051-2052'`
	exec(`INSERT INTO student_term_results (student_id, academic_year_id, academic_term_id, student_class_id, imported_by) SELECT s.id, y.id, t.id, c.id, 1` + rows)
	exec(`INSERT INTO student_course_registrations (student_id, academic_year_id, academic_term_id, student_class_id, study_unit_id, schedule_study_unit_id, course_code, course_name, credits, curriculum_group_code, study_program_code, is_non_accumulating, is_civic_activity, result_status, imported_by)
 SELECT s.id, y.id, t.id, c.id, s.student_id || t.id, '', 'CT1', 'Lập trình', 3, '', s.overview_data->>'StudyProgramID', false, false, 'PASSED', 1` + rows)
	exec(`INSERT INTO student_conduct_scores (student_id, academic_year_id, academic_term_id, student_class_id, year_study, term_id, class_code, source_data, imported_by)
 SELECT s.id, y.id, t.id, c.id, y.code, t.code, c.code, '{}', 1` + rows + ` ORDER BY s.student_id DESC`)

	s := NewService(pool)
	// The newer term first, and inside a term: class, specialization, given name.
	want := []string{"HK02 05", "HK02 04", "HK02 03", "HK02 02", "HK02 01", "HK01 05", "HK01 04", "HK01 03", "HK01 02", "HK01 01"}
	check := func(name, termKey string, page any, err error) {
		t.Helper()
		if err != nil {
			t.Fatal(name, err)
		}
		data, err := json.Marshal(page)
		if err != nil {
			t.Fatal(err)
		}
		var listed struct {
			Items []map[string]any `json:"items"`
		}
		if err = json.Unmarshal(data, &listed); err != nil {
			t.Fatal(err)
		}
		var got []string
		for _, item := range listed.Items {
			got = append(got, fmt.Sprintf("%v %v", item[termKey], item["student_id"]))
		}
		if !slices.Equal(got, want) {
			t.Errorf("%s = %q, want %q", name, got, want)
		}
	}
	registrations, err := s.ListCourseRegistrationTermSummaries(ctx, db.ListCourseRegistrationTermSummariesParams{PageLimit: 20}, 1)
	check("registrations", "term_code", registrations, err)
	second, err := s.ListCourseRegistrationTermSummaries(ctx, db.ListCourseRegistrationTermSummariesParams{PageLimit: 3}, 2)
	if err != nil || second.Pagination.TotalCount != 10 || len(second.Items) != 3 || second.Items[0].StudentID != "02" || second.Items[2].TermCode != "HK01" {
		t.Errorf("second page = %+v, %v", second, err)
	}
	results, err := s.ListTermResults(ctx, db.ListTermResultsParams{PageLimit: 20}, 1)
	check("term results", "term_code", results, err)
	conduct, err := s.ListConductScores(ctx, db.ListConductScoresParams{PageLimit: 20}, 1)
	check("conduct scores", "term_id", conduct, err)
}
