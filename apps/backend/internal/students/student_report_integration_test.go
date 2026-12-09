package students

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/academicwarning"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/docx"
)

// SPEC 22: the report lays out the 360 profile, hides the scores of an unfinalized term and is
// logged before it is sent.
func TestStudentReport(t *testing.T) {
	ctx := auth.WithActor(context.Background(), auth.Actor{AdminID: 1, Username: "test", FullName: "Nguyễn Văn A", Roles: []auth.Role{auth.RoleAdmin}})
	pool := studentTestPool(t)
	s := NewService(pool)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO academic_years (code) VALUES ('2061-2062') ON CONFLICT (code) DO NOTHING`)
	exec(`INSERT INTO academic_terms (academic_year_id, code) SELECT id, c FROM academic_years, unnest(ARRAY['HK01', 'HK02']) c WHERE code = '2061-2062' ON CONFLICT (academic_year_id, code) DO NOTHING`)
	var year, term1, term2 int64
	if err := pool.QueryRow(ctx, `SELECT y.id, t1.id, t2.id FROM academic_years y JOIN academic_terms t1 ON t1.academic_year_id = y.id AND t1.code = 'HK01' JOIN academic_terms t2 ON t2.academic_year_id = y.id AND t2.code = 'HK02' WHERE y.code = '2061-2062'`).Scan(&year, &term1, &term2); err != nil {
		t.Fatal(err)
	}
	exec(`INSERT INTO students (student_id, student_class_id, cohort_id, overview_data, is_in_class)
		SELECT '9301', id, cohort_id, '{"StudentNameWithoutID":"Trần Thị B","Birthday":"01/02/2005"}', true FROM student_classes WHERE code = 'CTK47C'`)
	exec(`INSERT INTO student_term_results (student_id, academic_year_id, academic_term_id, student_class_id, term_gpa_4, cumulative_gpa_4, imported_by)
		SELECT id, $1, $2, student_class_id, 2.75, 2.75, 1 FROM students WHERE student_id = '9301'`, year, term1)
	exec(`INSERT INTO student_course_registrations (student_id, academic_year_id, academic_term_id, student_class_id, study_unit_id, schedule_study_unit_id, course_code, course_name, credits, curriculum_group_code, study_program_code, is_non_accumulating, is_civic_activity, result_status, imported_by)
		SELECT s.id, $1, v.term, s.student_class_id, s.student_id || v.unit, '', v.unit, v.name, 3, '', '', false, false, v.status, 1
		FROM (VALUES ($2::bigint, 'CT1', 'Cấu trúc dữ liệu', 'PASSED'), ($2::bigint, 'CT2', 'Mạng máy tính', 'FAILED'), ($3::bigint, 'CT3', 'Học phần đang học', 'PENDING')) v(term, unit, name, status), students s WHERE s.student_id = '9301'`, year, term1, term2)
	exec(`INSERT INTO student_decisions (student_id, decision_number, academic_year_id, academic_term_id, year_study, term_id, decision_type_id, sign_date, source_update_date, source_data, imported_by)
		SELECT id, 'QD-9301', $1, $2, '2061-2062', 'HK01', 1, '2062-01-15', '2062-01-15', '{"DecisionName":"Cảnh báo học vụ","FullText":"Cảnh báo học vụ lần 1"}', 1 FROM students WHERE student_id = '9301'`, year, term1)
	exec(`UPDATE academic_terms SET scores_finalized_at = CASE WHEN id = $1 THEN now() END WHERE id IN ($1, $2)`, term1, term2)

	level, score := int16(3), 0.62
	history := &academicwarning.StudentHistory{
		Terms:        []academicwarning.HistoryTerm{{YearStudy: "2061-2062", TermCode: "HK01", Level: &level, Score: &score, ScoresFinalized: true, HasOfficialWarning: true, ReviewStatus: "CONFIRMED"}},
		Observations: []academicwarning.Observation{{Kind: "OFFICIAL_WARNING", Tone: "WATCH", Text: "Đã có quyết định cảnh báo học vụ 1 kỳ liên tiếp."}},
	}
	export, err := s.StudentReport(ctx, "9301", term2, history)
	if err != nil {
		t.Fatal(err)
	}
	if export.FileName != "Báo cáo sinh viên - 9301 - Trần Thị B - HK02 2061-2062.docx" || export.termID != term2 || export.kind != ExportStudentReport {
		t.Fatalf("export = %q %d %s", export.FileName, export.termID, export.kind)
	}
	var buf bytes.Buffer
	if err := docx.Write(&buf, export.Document); err != nil {
		t.Fatal(err)
	}
	z, err := zip.NewReader(bytes.NewReader(buf.Bytes()), int64(buf.Len()))
	if err != nil {
		t.Fatal(err)
	}
	parts := map[string]string{}
	for _, f := range z.File {
		rc, _ := f.Open()
		body, _ := io.ReadAll(rc)
		parts[f.Name] = string(body)
	}
	doc := parts["word/document.xml"]
	// GPA, credits and warning index have data; conduct and letter grades have none, so a sentence
	// replaces those charts.
	if parts["word/charts/chart3.xml"] == "" || parts["word/charts/chart4.xml"] != "" || !strings.Contains(doc, "Chưa có dữ liệu điểm rèn luyện.") || !strings.Contains(doc, "Chưa có điểm chữ của kỳ đã chốt.") {
		t.Errorf("charts = %d parts", len(parts))
	}
	if gpa := parts["word/charts/chart1.xml"]; !strings.Contains(gpa, "<c:v>HK01 61-62</c:v>") || !strings.Contains(gpa, "<c:v>2.75</c:v>") {
		t.Errorf("GPA chart = %s", gpa)
	}
	if index := parts["word/charts/chart3.xml"]; !strings.Contains(index, "<c:v>0.62</c:v>") || !strings.Contains(index, "0%") {
		t.Errorf("warning chart = %s", index)
	}
	for _, want := range []string{"9301", "Trần Thị B", "01/02/2005", "2.75", "Mạng máy tính", "QD-9301", "15/01/2062", "Nguy cơ", "đã xác nhận",
		"Đã có quyết định cảnh báo học vụ 1 kỳ liên tiếp.", "HK02 2061-2062 (chưa chốt điểm)", "Nguyễn Văn A", "1 / 1 kỳ chính đã chốt đã đánh giá"} {
		if !strings.Contains(doc, want) {
			t.Errorf("report lacks %q", want)
		}
	}
	// The unfinalized term lists its course without a result (SPEC 08 §6).
	if strings.Contains(doc, ">Chưa có điểm<") {
		t.Error("unfinalized term must not show a result")
	}

	if err := s.RecordExport(ctx, export, "req-report"); err != nil {
		t.Fatal(err)
	}
	var action string
	var data []byte
	if err := pool.QueryRow(ctx, `SELECT action, after_data FROM audit_events WHERE entity_type = 'report_export' AND entity_id = $1 AND request_id = 'req-report'`, term2).Scan(&action, &data); err != nil {
		t.Fatal(err)
	}
	var after struct {
		Params map[string]any `json:"params"`
		Rows   int            `json:"rows"`
	}
	if err := json.Unmarshal(data, &after); err != nil || action != ExportStudentReport || after.Params["student_id"] != "9301" || after.Rows != 1 {
		t.Errorf("audit = %s %s %v", action, data, err)
	}

	if _, err := s.StudentReport(ctx, "9999", term2, nil); err == nil {
		t.Error("unknown student must fail")
	}
}
