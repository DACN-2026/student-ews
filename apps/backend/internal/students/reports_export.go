package students

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/academicwarning"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/docx"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/xlsx"
	"github.com/jackc/pgx/v5/pgtype"
)

// Report export kinds; each is also the action of its audit event (SPEC 16 §3).
const (
	ExportStatistics         = "statistics"
	ExportStatisticsStudents = "statistics_students"
	ExportCurriculum         = "curriculum"
	ExportCurriculumStudents = "curriculum_students"
)

// ReportExport is a workbook, or a Word document when Document is set, with the file name it is
// sent under and what its audit event records.
type ReportExport struct {
	FileName string
	Sheets   []xlsx.Sheet
	Document []docx.Block
	kind     string
	termID   int64
	params   map[string]any
	rows     int
}

// Export times are written in Vietnam time, which has no daylight saving.
var vietnamTime = time.FixedZone("ICT", 7*3600)

func exportTime(value time.Time) string {
	return value.In(vietnamTime).Format("02/01/2006 15:04")
}

func sourceTime(value pgtype.Timestamptz) string {
	if !value.Valid {
		return "Chưa có dữ liệu"
	}
	return exportTime(value.Time)
}

func scopeLabel(ctx context.Context, scope StatisticsScope) string {
	parts := []string{}
	if scope.CohortCode != "" {
		parts = append(parts, "Khóa "+scope.CohortCode)
	}
	if scope.ClassCode != "" {
		parts = append(parts, "Lớp "+scope.ClassCode)
	}
	if scope.SpecializationCode != "" {
		parts = append(parts, "Chuyên ngành "+scope.SpecializationCode)
	}
	if scope.ProgramCode != "" {
		parts = append(parts, "CTĐT "+scope.ProgramCode)
	}
	// An advisor without a class filter reads their assigned classes only.
	if scope.ClassCode == "" && auth.ScopeAccountID(ctx).Valid {
		parts = append(parts, "Lớp được phân công")
	}
	if len(parts) == 0 {
		return "Toàn Khoa"
	}
	return strings.Join(parts, " · ")
}

func fileName(parts ...string) string { return cleanFileName(parts...) + ".xlsx" }

// cleanFileName joins the parts of a file name, dropping characters file systems reject.
func cleanFileName(parts ...string) string {
	return strings.Map(func(r rune) rune {
		if r == ':' {
			return -1
		}
		if strings.ContainsRune(`/\*?"<>|`, r) || r < 0x20 {
			return '-'
		}
		return r
	}, strings.Join(parts, " - "))
}

func percent(part, whole int) *float64 {
	if whole == 0 {
		return nil
	}
	value := math.Round(float64(part)/float64(whole)*1000) / 10
	return &value
}

// infoSheet states what the file contains: report, term, scope, when and by whom it was made, and
// when each source of the term was last imported (F07, A07).
func (s *Service) infoSheet(ctx context.Context, title string, scope StatisticsScope, extra ...xlsx.Row) (xlsx.Sheet, error) {
	times, err := s.q.StatisticsSourceTimes(ctx, scope.AcademicTermID)
	if err != nil {
		return xlsx.Sheet{}, err
	}
	actor, _ := auth.ActorFromContext(ctx)
	exporter := actor.Username
	if actor.FullName != "" {
		exporter = actor.FullName + " (" + actor.Username + ")"
	}
	rows := []xlsx.Row{
		xlsx.Header("Academic 360 — " + title),
		xlsx.Values("Kỳ báo cáo", scope.TermCode+" · "+scope.YearStudy),
		xlsx.Values("Phạm vi", scopeLabel(ctx, scope)),
	}
	rows = append(rows, extra...)
	rows = append(rows,
		xlsx.Values("Lập lúc", exportTime(scope.GeneratedAt)+" (giờ Việt Nam)"),
		xlsx.Values("Người xuất", exporter),
		xlsx.Values(),
		xlsx.Header("Thời điểm cập nhật dữ liệu của kỳ"),
		xlsx.Values("Hồ sơ sinh viên", sourceTime(times.Students)),
		xlsx.Values("Đăng ký học phần", sourceTime(times.CourseRegistrations)),
		xlsx.Values("Kết quả học kỳ", sourceTime(times.TermResults)),
		xlsx.Values("Điểm rèn luyện", sourceTime(times.ConductScores)),
		xlsx.Values("Quyết định sinh viên", sourceTime(times.StudentDecisions)),
		xlsx.Values(),
		xlsx.Values("Ghi chú", "Số liệu tính tại thời điểm lập; mỗi chỉ số đếm sinh viên phân biệt. Lớp, khóa và tình trạng học lấy theo hồ sơ hiện tại."),
	)
	return xlsx.Sheet{Name: "Thông tin", Widths: []float64{34, 80}, Rows: rows}, nil
}

func scopeParams(params StatisticsParams) map[string]any {
	return map[string]any{"academic_term_id": params.AcademicTermID, "cohort_id": params.CohortID, "student_class_id": params.StudentClassID, "specialization_id": params.SpecializationID}
}

func bucketRows(section string, buckets []StatisticsBucket, whole int) []xlsx.Row {
	rows := []xlsx.Row{}
	for _, b := range buckets {
		rows = append(rows, xlsx.Values(section, b.Label, b.Students, percent(b.Students, whole)))
	}
	return rows
}

// StatisticsExport writes the term report of a scope (SPEC 16 §3.1).
func (s *Service) StatisticsExport(ctx context.Context, params StatisticsParams) (ReportExport, error) {
	report, err := s.StatisticsReport(ctx, params)
	if err != nil {
		return ReportExport{}, err
	}
	info, err := s.infoSheet(ctx, "Báo cáo thống kê học kỳ", report.StatisticsScope)
	if err != nil {
		return ReportExport{}, err
	}
	e, active := report.Enrollment, report.Enrollment.Active.Students
	summary := []xlsx.Row{xlsx.Header("Nhóm", "Chỉ số", "Số SV", "Tỷ lệ (%)")}
	summary = append(summary, bucketRows("Sĩ số", append([]StatisticsBucket{e.Total, e.Active, e.Inactive}, e.Statuses...), e.Total.Students)...)
	summary = append(summary, bucketRows("Chuyên ngành", e.Specializations, active)...)
	summary = append(summary, bucketRows("Xếp loại (theo TB tích lũy)", report.Academic.Classifications, active)...)
	summary = append(summary, xlsx.Values("Kết quả học kỳ", "GPA học kỳ trung bình (hệ 4)", report.Academic.AverageTermGPA4), xlsx.Values("Kết quả học kỳ", "GPA tích lũy trung bình (hệ 4)", report.Academic.AverageCumulativeGPA4))
	summary = append(summary, bucketRows("Rèn luyện (ngưỡng quy chế)", report.Conduct.Ranks, active)...)
	summary = append(summary, xlsx.Values("Rèn luyện (ngưỡng quy chế)", "Điểm rèn luyện trung bình", report.Conduct.AverageScore))
	summary = append(summary, bucketRows("Đăng ký học phần", report.Registration.Statuses, active)...)
	summary = append(summary, xlsx.Values("Đăng ký học phần", "TC đăng ký", report.Registration.RegisteredCredits), xlsx.Values("Đăng ký học phần", "TC đạt", report.Registration.PassedCredits), xlsx.Values("Đăng ký học phần", "TC chưa đạt", report.Registration.UnfinishedCredits))
	if run := report.Warning.Run; run != nil {
		summary = append(summary, xlsx.Values("Cảnh báo học tập", "Đợt đánh giá mới nhất", exportTime(run.CreatedAt.Time)+" · "+run.CriteriaSetName))
		summary = append(summary, bucketRows("Cảnh báo học tập", report.Warning.Levels, active)...)
		summary = append(summary, bucketRows("Cảnh báo — xem xét", report.Warning.Reviews, active)...)
	} else {
		summary = append(summary, xlsx.Values("Cảnh báo học tập", "Chưa chạy đợt đánh giá"))
	}
	summary = append(summary, bucketRows("Cảnh báo học tập", []StatisticsBucket{report.Warning.OfficialWarnings}, active)...)
	summary = append(summary, bucketRows("Dữ liệu thiếu / mâu thuẫn", report.DataIssues, active)...)

	classes := []xlsx.Row{xlsx.Header("Lớp", "Sĩ số", "Hiện còn học", "Có KQ học kỳ", "GPA HK TB", "Điểm RL TB", "Chưa có đăng ký", "Có HP chưa đạt", "Cảnh báo: Vi phạm", "Cảnh báo: Nguy cơ")}
	for _, c := range report.ByClass {
		code := c.ClassCode
		if code == "" {
			code = "Chưa có lớp"
		}
		classes = append(classes, xlsx.Values(code, c.Total, c.Active, c.WithResult, c.AverageTermGPA, c.AverageConduct, c.NotRegistered, c.Unfinished, c.Violation, c.AtRisk))
	}
	courses := []xlsx.Row{xlsx.Header("Mã học phần", "Học phần", "Số SV", "Không đạt", "Vắng thi", "Không có kết quả")}
	for _, c := range report.Registration.TopUnfinished {
		courses = append(courses, xlsx.Values(c.CourseCode, c.CourseName, c.Students, c.Failed, c.Absent, c.NoResult))
	}
	return ReportExport{
		FileName: fileName("Báo cáo thống kê", report.TermCode+" "+report.YearStudy, scopeLabel(ctx, report.StatisticsScope)),
		Sheets: []xlsx.Sheet{info,
			{Name: "Tổng hợp", Widths: []float64{28, 46, 10, 10}, Rows: summary},
			{Name: "Theo lớp", Widths: []float64{16, 9, 13, 13, 11, 11, 15, 15, 18, 18}, Rows: classes},
			{Name: "Học phần chưa đạt", Widths: []float64{14, 46, 9, 11, 10, 16}, Rows: courses}},
		kind: ExportStatistics, termID: params.AcademicTermID, params: scopeParams(params), rows: report.Enrollment.Total.Students,
	}, nil
}

// statisticsMetricLabel names a metric of the term report, or returns it unchanged.
func statisticsMetricLabel(report StatisticsReport, courses map[string]*UnfinishedCourse, metric string) string {
	if code, ok := strings.CutPrefix(metric, "course:"); ok {
		if course := courses[code]; course != nil {
			return "Chưa đạt " + code + " — " + course.CourseName
		}
		return "Chưa đạt " + code
	}
	groups := []struct {
		prefix  string
		buckets []StatisticsBucket
	}{
		{"", []StatisticsBucket{report.Enrollment.Total, report.Enrollment.Active, report.Enrollment.Inactive, report.Warning.OfficialWarnings}},
		{"Tình trạng: ", report.Enrollment.Statuses}, {"Chuyên ngành: ", report.Enrollment.Specializations},
		{"Xếp loại: ", report.Academic.Classifications}, {"GPA học kỳ: ", report.Academic.TermGPABands}, {"GPA tích lũy: ", report.Academic.CumulativeGPABands},
		{"TC tích lũy: ", report.Academic.CreditBands}, {"Rèn luyện: ", report.Conduct.Ranks}, {"Đăng ký: ", report.Registration.Statuses},
		{"Cảnh báo: ", report.Warning.Levels}, {"Cảnh báo: ", report.Warning.Reviews}, {"Dữ liệu: ", report.DataIssues},
	}
	for _, group := range groups {
		for _, b := range group.buckets {
			if b.Metric == metric {
				return group.prefix + b.Label
			}
		}
	}
	return metric
}

// StatisticsStudentsExport writes the student list of one metric of the term report (SPEC 16 §3.2).
func (s *Service) StatisticsStudentsExport(ctx context.Context, params StatisticsParams, metric string) (ReportExport, error) {
	if !validStatisticsMetric(metric) {
		return ReportExport{}, invalid("Chỉ số báo cáo không hợp lệ.")
	}
	report, entries, courses, names, err := s.loadStatistics(ctx, params)
	if err != nil {
		return ReportExport{}, err
	}
	buildStatistics(&report, entries, courses, names)
	label := statisticsMetricLabel(report, courses, metric)
	rows := []xlsx.Row{xlsx.Header("STT", "MSSV", "Họ tên", "Lớp", "Chuyên ngành", "Tình trạng", "Chi tiết", "Xếp loại (TB TL)", "GPA HK", "GPA TL", "Điểm RL", "TC đăng ký", "TC chưa đạt", "Mức cảnh báo")}
	for _, entry := range entries {
		detail, ok := entry.metrics[metric]
		if !ok {
			continue
		}
		st := entry.student(detail)
		rows = append(rows, xlsx.Values(len(rows), st.StudentID, st.Name, st.ClassCode, st.SpecializationCode, st.Status, st.Detail, st.Classification, st.TermGPA4, st.CumulativeGPA4, st.ConductScore, st.RegisteredCredits, st.UnfinishedCredits, levelLabel(st.WarningLevel)))
	}
	count := len(rows) - 1
	info, err := s.infoSheet(ctx, "Danh sách sinh viên theo chỉ số", report.StatisticsScope, xlsx.Values("Chỉ số", label), xlsx.Values("Số sinh viên", count))
	if err != nil {
		return ReportExport{}, err
	}
	audit := scopeParams(params)
	audit["metric"] = metric
	return ReportExport{
		FileName: fileName("Danh sách SV", label, report.TermCode+" "+report.YearStudy, scopeLabel(ctx, report.StatisticsScope)),
		Sheets:   []xlsx.Sheet{info, {Name: "Danh sách", Widths: []float64{6, 12, 28, 12, 13, 14, 28, 12, 8, 8, 8, 11, 11, 16}, Rows: rows}},
		kind:     ExportStatisticsStudents, termID: params.AcademicTermID, params: audit, rows: count,
	}, nil
}

var requirementColumns = []struct{ Status, Label string }{{RequirementCompleted, "Đạt"}, {RequirementInProgress, "Đang học"}, {RequirementNotPassed, "Chưa đạt"}, {RequirementNotTaken, "Chưa học"}, {RequirementUnrecorded, "Cần nhập lại"}}

func frameworkInfo(report CurriculumStatisticsReport) xlsx.Row {
	name := report.FrameworkCode
	if report.FrameworkName != "" {
		name += " — " + report.FrameworkName
	}
	return xlsx.Values("Khung chương trình", name)
}

// CurriculumExport writes the framework statistics of a scope (SPEC 16 §3.3).
func (s *Service) CurriculumExport(ctx context.Context, params CurriculumStatisticsParams) (ReportExport, error) {
	report, err := s.CurriculumStatistics(ctx, params)
	if err != nil {
		return ReportExport{}, err
	}
	info, err := s.infoSheet(ctx, "Thống kê theo khung chương trình", report.StatisticsScope, frameworkInfo(report))
	if err != nil {
		return ReportExport{}, err
	}
	summary := []xlsx.Row{xlsx.Header("Nhóm", "Chỉ số", "Số SV", "Tỷ lệ (%)"),
		xlsx.Values("Tổng quan", "Sinh viên hiện còn học", report.Active),
		xlsx.Values("Tổng quan", "Đối chiếu được với khung", report.Evaluated, percent(report.Evaluated, report.Active)),
		xlsx.Values("Tổng quan", "TC tính vào khung trung bình", report.AverageCountedCredits),
		xlsx.Values("Tổng quan", "TC tốt nghiệp", report.GraduationCredits)}
	summary = append(summary, bucketRows("Trạng thái", report.Statuses, report.Active)...)
	summary = append(summary, bucketRows("Phạm vi đối chiếu", report.Scopes, report.Evaluated)...)
	summary = append(summary, bucketRows("Nhánh", report.Tracks, report.Evaluated)...)
	summary = append(summary, bucketRows("TC tính vào khung", report.CreditBands, report.Evaluated)...)
	summary = append(summary, bucketRows("Vấn đề dữ liệu", report.Issues, report.Evaluated)...)

	blocks := []xlsx.Row{xlsx.Header("Mã khối", "Khối cha", "Tên khối", "TC yêu cầu", "Không tích lũy", "Số SV", "TC tính vào khối TB", "Hoàn thành")}
	for _, b := range report.Blocks {
		blocks = append(blocks, xlsx.Values(b.Code, b.Parent, b.Name, b.RequiredCredits, yesNo(b.NonAccumulating), b.Students, b.AverageCounted, b.Completed))
	}
	header := []any{"Mã khung", "Học phần", "Khối", "TC", "Kỳ trong CTĐT", "Số SV"}
	for _, c := range requirementColumns {
		header = append(header, c.Label)
	}
	requirements := []xlsx.Row{xlsx.Header(append(header, "Tỷ lệ đạt (%)")...)}
	for _, r := range report.Requirements {
		row := []any{r.CourseCode, r.CourseName, r.Block, r.Credits, semesterValue(r.Semester), r.Students}
		for _, c := range requirementColumns {
			row = append(row, r.Statuses[c.Status])
		}
		requirements = append(requirements, xlsx.Values(append(row, percent(r.Statuses[RequirementCompleted], r.Students))...))
	}
	groups := []xlsx.Row{xlsx.Header("Mã nhóm", "Tên nhóm", "Khối", "TC tối thiểu", "Số SV", "TC đạt TB", "Đủ tối thiểu", "Chưa đủ", "Học phần được chọn (đạt + đang học)")}
	for _, g := range report.Groups {
		choices := []string{}
		for _, c := range g.Choices {
			choices = append(choices, fmt.Sprintf("%s (%d + %d)", c.CourseCode, c.Passed, c.InProgress))
		}
		groups = append(groups, xlsx.Values(g.Code, g.Name, g.Block, g.MinimumCredits, g.Students, g.AverageEarned, g.Met, g.Short, strings.Join(choices, "; ")))
	}
	mappings := []xlsx.Row{xlsx.Header("Vấn đề", "Mã", "Học phần", "Số SV")}
	for _, m := range []struct {
		label string
		items []MappingCourse
	}{{"Học phần ngoài CTĐT áp dụng", report.OutsideProgram}, {"Học phần chuyên ngành chưa tính vào khung", report.OutsideTrack}} {
		for _, item := range m.items {
			mappings = append(mappings, xlsx.Values(m.label, item.CourseCode, item.CourseName, item.Students))
		}
	}
	audit := scopeParams(params.StatisticsParams)
	audit["framework_code"] = report.FrameworkCode
	return ReportExport{
		FileName: fileName("Thống kê theo khung CTĐT", report.TermCode+" "+report.YearStudy, scopeLabel(ctx, report.StatisticsScope)),
		Sheets: []xlsx.Sheet{info,
			{Name: "Tổng hợp", Widths: []float64{22, 40, 10, 10}, Rows: summary},
			{Name: "Khối kiến thức", Widths: []float64{10, 10, 40, 11, 14, 8, 18, 12}, Rows: blocks},
			{Name: "Học phần bắt buộc", Widths: []float64{12, 40, 8, 6, 13, 8, 8, 10, 10, 10, 12, 18, 13}, Rows: requirements},
			{Name: "Nhóm tự chọn", Widths: []float64{10, 30, 8, 12, 8, 10, 12, 10, 50}, Rows: groups},
			{Name: "Ánh xạ CTĐT", Widths: []float64{34, 12, 40, 8}, Rows: mappings}},
		kind: ExportCurriculum, termID: params.AcademicTermID, params: audit, rows: report.Evaluated,
	}, nil
}

func yesNo(value bool) string {
	if value {
		return "Có"
	}
	return ""
}

func semesterValue(semester int) any {
	if semester == 0 {
		return nil
	}
	return semester
}

var requirementLabelsLower = map[string]string{RequirementCompleted: "đạt", RequirementInProgress: "đang học", RequirementNotPassed: "chưa đạt", RequirementNotTaken: "chưa học", RequirementUnrecorded: "cần nhập lại"}
var blockLabels = map[string]string{"COMPLETED": "hoàn thành", "INCOMPLETE": "chưa hoàn thành"}
var groupLabels = map[string]string{"MET": "đủ tối thiểu", "SHORT": "chưa đủ tối thiểu"}

// curriculumMetricLabel names a framework metric like the report page does.
func curriculumMetricLabel(report CurriculumStatisticsReport, metric string) string {
	for _, buckets := range [][]StatisticsBucket{report.Statuses, report.Scopes, report.Tracks, report.CreditBands, report.Issues} {
		for _, b := range buckets {
			if b.Metric == metric {
				return b.Label
			}
		}
	}
	parts := strings.SplitN(metric, ":", 3)
	kind, code, suffix := parts[0], "", ""
	if len(parts) > 1 {
		code = parts[1]
	}
	if len(parts) > 2 {
		suffix = parts[2]
	}
	mapping := func(items []MappingCourse) string {
		for _, item := range items {
			if item.CourseCode == code {
				return code + " " + item.CourseName
			}
		}
		return code
	}
	switch kind {
	case "block":
		for _, b := range report.Blocks {
			if b.Code == code {
				return "Khối " + code + " — " + b.Name + ": " + blockLabels[suffix]
			}
		}
	case "requirement":
		for _, r := range report.Requirements {
			if r.CourseCode == code {
				return code + " — " + r.CourseName + ": " + requirementLabelsLower[suffix]
			}
		}
	case "group":
		for _, g := range report.Groups {
			if g.Code == code {
				return "Nhóm " + g.Name + ": " + groupLabels[suffix]
			}
		}
	case "choice":
		return "Nhóm " + code + " — chọn " + suffix
	case "outside_program":
		return mapping(report.OutsideProgram) + ": ngoài CTĐT áp dụng"
	case "outside_track":
		return mapping(report.OutsideTrack) + ": học phần chuyên ngành chưa tính"
	}
	return metric
}

// CurriculumStudentsExport writes the student list of one framework metric (SPEC 16 §3.4).
func (s *Service) CurriculumStudentsExport(ctx context.Context, params CurriculumStatisticsParams, metric string) (ReportExport, error) {
	if !validCurriculumMetric(metric) {
		return ReportExport{}, invalid("Chỉ số báo cáo không hợp lệ.")
	}
	scope, entries, err := s.loadCurriculumStatistics(ctx, params)
	if err != nil {
		return ReportExport{}, err
	}
	report := CurriculumStatisticsReport{StatisticsScope: scope}
	options, code, err := selectFramework(entries, params.FrameworkCode)
	if err != nil {
		return ReportExport{}, err
	}
	report.Frameworks, report.FrameworkCode = options, code
	buildCurriculumStatistics(&report, entries)
	label := curriculumMetricLabel(report, metric)
	statusLabels := map[string]string{}
	for _, status := range progressStatuses {
		statusLabels[status.Key] = status.Label
	}
	rows := []xlsx.Row{xlsx.Header("STT", "MSSV", "Họ tên", "Lớp", "Chuyên ngành", "CTĐT", "Nhánh", "Trạng thái", "Kỳ thứ", "TC tính vào khung", "TC tốt nghiệp", "TC đang học", "Chi tiết")}
	for _, entry := range entries {
		detail, ok := entry.metrics[metric]
		if !ok {
			continue
		}
		st := entry.student(detail)
		track := trackLabels[cmp.Or(st.Track, trackNone)]
		if track == "" {
			track = st.Track
		}
		var semester any
		if st.EvaluationSemester != nil {
			semester = *st.EvaluationSemester
		}
		rows = append(rows, xlsx.Values(len(rows), st.StudentID, st.Name, st.ClassCode, st.SpecializationCode, st.StudyProgramCode, track, statusLabels[st.Status], semester, st.CountedCredits, st.GraduationCredits, st.InProgressCredits, st.Detail))
	}
	count := len(rows) - 1
	info, err := s.infoSheet(ctx, "Danh sách sinh viên theo khung CTĐT", scope, frameworkInfo(report), xlsx.Values("Chỉ số", label), xlsx.Values("Số sinh viên", count))
	if err != nil {
		return ReportExport{}, err
	}
	audit := scopeParams(params.StatisticsParams)
	audit["framework_code"], audit["metric"] = code, metric
	return ReportExport{
		FileName: fileName("Danh sách SV", label, scope.TermCode+" "+scope.YearStudy, scopeLabel(ctx, scope)),
		Sheets:   []xlsx.Sheet{info, {Name: "Danh sách", Widths: []float64{6, 12, 28, 12, 13, 14, 20, 22, 8, 16, 13, 12, 34}, Rows: rows}},
		kind:     ExportCurriculumStudents, termID: params.AcademicTermID, params: audit, rows: count,
	}, nil
}

// RecordExport logs who exported what before the file is sent (SPEC 16 §5, N03).
func (s *Service) RecordExport(ctx context.Context, export ReportExport, requestID string) error {
	actor, _ := auth.ActorFromContext(ctx)
	data, err := json.Marshal(map[string]any{"kind": export.kind, "params": export.params, "rows": export.rows, "file_name": export.FileName})
	if err != nil {
		return err
	}
	return s.q.RecordReportExportAudit(ctx, db.RecordReportExportAuditParams{AcademicTermID: export.termID, Action: export.kind, AfterData: data, AdminID: actor.AdminID, RequestID: pgtype.Text{String: requestID, Valid: requestID != ""}})
}

func levelLabel(level *int16) string {
	if level == nil {
		return ""
	}
	return academicwarning.LevelLabels[*level]
}
