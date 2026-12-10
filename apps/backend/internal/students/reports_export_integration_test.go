package students

import (
	"context"
	"encoding/json"
	"io"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/xlsx"
)

// SPEC 16: an export holds the same students as the list it comes from, states its context and
// is logged with who exported it.
func TestReportExportsMatchListsAndAreLogged(t *testing.T) {
	ctx := auth.WithActor(context.Background(), auth.Actor{AdminID: 1, Username: "test", FullName: "Chuyên viên A", Roles: []auth.Role{auth.RoleSpecialist}})
	pool := studentTestPool(t)
	s := NewService(pool)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := pool.Exec(context.Background(), sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO academic_years (code) VALUES ('2043-2044') ON CONFLICT (code) DO NOTHING`)
	exec(`INSERT INTO academic_terms (academic_year_id, code) SELECT id, 'HK01' FROM academic_years WHERE code = '2043-2044' ON CONFLICT (academic_year_id, code) DO NOTHING`)
	exec(`UPDATE academic_terms SET scores_finalized_at = now() WHERE academic_year_id IN (SELECT id FROM academic_years WHERE code = '2043-2044')`)
	var year, term int64
	if err := pool.QueryRow(ctx, `SELECT y.id, t.id FROM academic_years y JOIN academic_terms t ON t.academic_year_id = y.id WHERE y.code = '2043-2044' AND t.code = 'HK01'`).Scan(&year, &term); err != nil {
		t.Fatal(err)
	}
	exec(`INSERT INTO students (student_id, student_class_id, cohort_id, overview_data)
		SELECT v.sid, c.id, c.cohort_id, '{"StudentNameWithoutID":"Nguyễn Văn A"}'::jsonb FROM (VALUES ('9301'), ('9302')) v(sid) CROSS JOIN student_classes c WHERE c.code = 'CTK47C'`)
	exec(`INSERT INTO student_course_registrations (student_id, academic_year_id, academic_term_id, student_class_id, study_unit_id, schedule_study_unit_id, course_code, course_name, credits, curriculum_group_code, study_program_code, is_non_accumulating, is_civic_activity, result_status, imported_by)
		SELECT s.id, $1, $2, s.student_class_id, s.student_id || 'CT1', '', 'CT1', 'Lập trình', 3, '', '', false, false, 'FAILED', 1 FROM students s WHERE s.student_id = '9301'`, year, term)

	list, err := s.StatisticsStudents(ctx, StatisticsParams{AcademicTermID: term}, "registration:UNFINISHED")
	if err != nil {
		t.Fatal(err)
	}
	export, err := s.StatisticsStudentsExport(ctx, StatisticsParams{AcademicTermID: term}, "registration:UNFINISHED")
	if err != nil {
		t.Fatal(err)
	}
	sheet := export.Sheets[1]
	if len(list.Items) != 1 || len(sheet.Rows) != len(list.Items)+1 || sheet.Rows[1].Cells[1] != "9301" || sheet.Rows[1].Cells[6] != "1 học phần, 3 TC" {
		t.Fatalf("list %+v, sheet %+v", list.Items, sheet.Rows)
	}
	info := map[any]any{}
	for _, row := range export.Sheets[0].Rows {
		if len(row.Cells) == 2 {
			info[row.Cells[0]] = row.Cells[1]
		}
	}
	if info["Chỉ số"] != "Đăng ký: Có học phần chưa đạt" || info["Số sinh viên"] != 1 || info["Phạm vi"] != "Toàn Khoa" || info["Kỳ báo cáo"] != "HK01 · 2043-2044" || info["Người xuất"] != "Chuyên viên A (test)" {
		t.Errorf("info = %+v", info)
	}
	if export.FileName != "Danh sách SV - Đăng ký Có học phần chưa đạt - HK01 2043-2044 - Toàn Khoa.xlsx" {
		t.Errorf("file name = %q", export.FileName)
	}
	if err := xlsx.Write(io.Discard, export.Sheets); err != nil {
		t.Fatal(err)
	}
	if err := s.RecordExport(ctx, export, "req-1"); err != nil {
		t.Fatal(err)
	}
	var action string
	var data []byte
	if err := pool.QueryRow(ctx, `SELECT action, after_data FROM audit_events WHERE entity_type = 'report_export' AND entity_id = $1 AND request_id = 'req-1'`, term).Scan(&action, &data); err != nil {
		t.Fatal(err)
	}
	var logged struct {
		Kind   string         `json:"kind"`
		Rows   int            `json:"rows"`
		Params map[string]any `json:"params"`
	}
	if err := json.Unmarshal(data, &logged); err != nil || action != ExportStatisticsStudents || logged.Rows != 1 || logged.Params["metric"] != "registration:UNFINISHED" {
		t.Errorf("audit %s %s: %v", action, data, err)
	}

	report, err := s.StatisticsExport(ctx, StatisticsParams{AcademicTermID: term})
	if err != nil {
		t.Fatal(err)
	}
	if len(report.Sheets) != 4 || report.Sheets[2].Rows[1].Cells[0] != "CTK47C" || report.Sheets[3].Rows[1].Cells[0] != "CT1" || report.rows != 2 {
		t.Errorf("report sheets = %+v", report.Sheets[2:])
	}
	if header := report.Sheets[2].Rows[0].Cells; len(header) != 10 || header[8] != "Cảnh báo: Vi phạm" || header[9] != "Cảnh báo: Nguy cơ" {
		t.Errorf("class header = %v", header)
	}
	if _, err := s.StatisticsStudentsExport(ctx, StatisticsParams{AcademicTermID: term}, "nope"); err == nil {
		t.Error("an unknown metric must fail")
	}
}
