package students

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/academicwarning"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/docx"
)

// ExportStudentReport is the kind and audit action of the student report (SPEC 22).
const ExportStudentReport = "student_report"

// atRiskLevel is the first warning level counted as at risk (Nguy cơ, SPEC 09).
const atRiskLevel = 3

var resultLabels = map[string]string{ResultPassed: "Đạt", ResultFailed: "Không đạt", ResultAbsent: "Vắng thi", ResultNoResult: "Không có kết quả", ResultPending: "Chưa có điểm", ResultUnrecorded: "Cần nhập lại"}

// StudentReport writes the 360 profile of one student as a Word document (SPEC 22): the whole
// course, then the detail of the term (current term when 0). It only lays out what the profile
// shows; history is the stored warning results, nil when warnings are not available.
func (s *Service) StudentReport(ctx context.Context, studentCode string, termID int64, history *academicwarning.StudentHistory) (ReportExport, error) {
	student, err := s.Get(ctx, studentCode)
	if err != nil {
		return ReportExport{}, err
	}
	dash, err := s.StudentDashboard(ctx, student.StudentID, termID)
	if err != nil {
		return ReportExport{}, err
	}
	scores, err := s.StudentCourseScores(ctx, student.StudentID)
	if err != nil {
		return ReportExport{}, err
	}
	decisions, err := s.allDecisions(ctx, student.StudentID)
	if err != nil {
		return ReportExport{}, err
	}
	exemptions, err := s.allTuitionExemptions(ctx, student.StudentID)
	if err != nil {
		return ReportExport{}, err
	}
	if history == nil {
		history = &academicwarning.StudentHistory{}
	}
	actor, _ := auth.ActorFromContext(ctx)
	r := studentReport{student: student, dash: dash, scores: scores, decisions: decisions, exemptions: exemptions, history: *history, actor: actor, now: time.Now()}
	term := dash.TermCode + " " + dash.YearStudy
	return ReportExport{
		FileName: cleanFileName("Báo cáo sinh viên", student.StudentID, student.Name, term) + ".docx",
		Document: r.blocks(),
		kind:     ExportStudentReport, termID: dash.AcademicTermID,
		params: map[string]any{"student_id": student.StudentID, "academic_term_id": dash.AcademicTermID}, rows: 1,
	}, nil
}

func (s *Service) allDecisions(ctx context.Context, studentCode string) ([]Decision, error) {
	items := []Decision{}
	for page := int32(1); ; page++ {
		result, err := s.ListDecisions(ctx, db.ListStudentDecisionsParams{StudentCode: studentCode, PageLimit: 100}, page)
		if err != nil {
			return nil, err
		}
		items = append(items, result.Items...)
		if len(result.Items) < 100 {
			return items, nil
		}
	}
}

func (s *Service) allTuitionExemptions(ctx context.Context, studentCode string) ([]TuitionExemption, error) {
	items := []TuitionExemption{}
	for page := int32(1); ; page++ {
		result, err := s.ListTuitionExemptions(ctx, db.ListTuitionExemptionsParams{StudentCode: studentCode, PageLimit: 100}, page)
		if err != nil {
			return nil, err
		}
		items = append(items, result.Items...)
		if len(result.Items) < 100 {
			return items, nil
		}
	}
}

type studentReport struct {
	student    Profile
	dash       StudentDashboard
	scores     StudentCourseScores
	decisions  []Decision
	exemptions []TuitionExemption
	history    academicwarning.StudentHistory
	actor      auth.Actor
	now        time.Time
}

// number writes a source value as stored; a missing value is "—", never 0.
func number[T float64 | int64](value *T) string {
	if value == nil {
		return "—"
	}
	return strconv.FormatFloat(float64(*value), 'f', -1, 64)
}

func orDash(text string) string {
	if strings.TrimSpace(text) == "" {
		return "—"
	}
	return text
}

func termName(year, code string) string { return code + " " + year }

func note(text string) docx.Paragraph {
	return docx.Paragraph{Runs: []docx.Run{{Text: text, Italic: true}}}
}

func bullet(text string) docx.Paragraph {
	return docx.Paragraph{Runs: []docx.Run{{Text: "- " + text}}, Indent: 10}
}

func labelTable(rows [][2]string) docx.Table {
	table := docx.Table{Widths: []float64{38, 62}}
	for _, row := range rows {
		table.Rows = append(table.Rows, docx.TableRow{Cells: []docx.Cell{{Paragraphs: []docx.Paragraph{{Runs: []docx.Run{{Text: row[0], Bold: true, Size: 12}}}}}, {Paragraphs: []docx.Paragraph{{Runs: []docx.Run{{Text: row[1], Size: 12}}}}}}})
	}
	return table
}

func (r studentReport) blocks() []docx.Block {
	blocks := r.header()
	blocks = append(blocks, r.profile()...)
	blocks = append(blocks, r.course()...)
	blocks = append(blocks, r.charts()...)
	blocks = append(blocks, r.termSeries()...)
	blocks = append(blocks, r.notPassed()...)
	blocks = append(blocks, r.warnings()...)
	blocks = append(blocks, r.decisionList()...)
	blocks = append(blocks, r.exemptionList()...)
	blocks = append(blocks, r.termDetail()...)
	blocks = append(blocks, r.courseScores()...)
	return append(blocks, r.footer()...)
}

func (r studentReport) header() []docx.Block {
	center := func(text string, bold, underline bool) docx.Paragraph {
		return docx.Paragraph{Runs: []docx.Run{{Text: text, Bold: bold, Underline: underline, Size: 11}}, Center: true, After: 0.1}
	}
	now := r.now.In(vietnamTime)
	return []docx.Block{
		docx.Table{Widths: []float64{44, 56}, NoBorders: true, Rows: []docx.TableRow{{Cells: []docx.Cell{
			{Paragraphs: []docx.Paragraph{center("TRƯỜNG ĐẠI HỌC ĐÀ LẠT", false, false), center("KHOA CÔNG NGHỆ THÔNG TIN", true, true)}},
			{Paragraphs: []docx.Paragraph{center("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", true, false), center("Độc lập - Tự do - Hạnh phúc", true, true)}},
		}}}},
		docx.Paragraph{Runs: []docx.Run{{Text: fmt.Sprintf("Đà Lạt, ngày %02d tháng %02d năm %d", now.Day(), now.Month(), now.Year()), Italic: true}}, Right: true, After: 12},
		docx.Paragraph{Runs: []docx.Run{{Text: "BÁO CÁO TÌNH HÌNH HỌC TẬP SINH VIÊN", Bold: true, Size: 14}}, Center: true},
		docx.Paragraph{Runs: []docx.Run{{Text: fmt.Sprintf("Sinh viên %s — MSSV %s · Học kỳ xem chi tiết: %s", r.student.Name, r.student.StudentID, termName(r.dash.YearStudy, r.dash.TermCode)), Italic: true}}, Center: true, After: 12},
	}
}

func (r studentReport) profile() []docx.Block {
	return []docx.Block{
		docx.Heading("I. THÔNG TIN SINH VIÊN"),
		labelTable([][2]string{
			{"Mã sinh viên", r.student.StudentID}, {"Họ và tên", orDash(r.student.Name)},
			{"Ngày sinh", orDash(r.student.Birthday)}, {"Giới tính", orDash(r.student.Gender)},
			{"Lớp", orDash(r.student.ClassCode)}, {"Khóa", orDash(r.student.CourseCode)},
			{"CTĐT trong hồ sơ", orDash(r.student.ProgramCode)}, {"Tình trạng", orDash(r.student.Status)},
		}),
	}
}

// course is the whole-course part of the overview (SPEC 21 §4.1).
func (r studentReport) course() []docx.Block {
	var latest *StudentDashboardTerm
	studied, main, registered := 0, 0, 0.0
	for i, term := range r.dash.Terms {
		if term.ScoresFinalized && term.CumulativeGPA4 != nil {
			latest = &r.dash.Terms[i]
		}
		if term.RegisteredCredits != nil {
			studied++
			registered += *term.RegisteredCredits
			if term.TermCode != summerTermCode {
				main++
			}
		}
	}
	rows := [][2]string{}
	if latest == nil {
		rows = append(rows, [2]string{"TB tích lũy (hệ 4)", "Chưa có kỳ đã chốt điểm"})
	} else {
		from := " (" + termName(latest.YearStudy, latest.TermCode) + ")"
		rows = append(rows,
			[2]string{"TB tích lũy (hệ 4)", number(latest.CumulativeGPA4) + " · Xếp loại: " + orDash(latest.Classification) + from},
			[2]string{"TC đạt tích lũy", number(latest.CumulativePassedCredits) + from})
	}
	semesters := strconv.Itoa(main)
	if studied > main {
		semesters += fmt.Sprintf(" kỳ chính, thêm %d kỳ hè", studied-main)
	}
	notPassedCredits, retaking := 0.0, 0
	for _, course := range r.dash.NotPassed {
		notPassedCredits += course.Credits
		if course.Retaking {
			retaking++
		}
	}
	atRisk, assessed := 0, 0
	for _, term := range r.history.Terms {
		if term.TermCode != summerTermCode && term.ScoresFinalized && term.Level != nil {
			assessed++
			if *term.Level >= atRiskLevel {
				atRisk++
			}
		}
	}
	rows = append(rows,
		[2]string{"Số học kỳ đã học", semesters},
		[2]string{"TC đã đăng ký", strconv.FormatFloat(registered, 'f', -1, 64)},
		[2]string{"Học phần chưa đạt", fmt.Sprintf("%d học phần, %s TC (%d đang học lại)", len(r.dash.NotPassed), strconv.FormatFloat(notPassedCredits, 'f', -1, 64), retaking)},
		[2]string{"Học phần học nhiều lần", strconv.Itoa(r.dash.RepeatedCourses)},
		[2]string{"Kỳ cảnh báo từ mức Nguy cơ", fmt.Sprintf("%d / %d kỳ chính đã chốt đã đánh giá", atRisk, assessed)},
		[2]string{"Quyết định cảnh báo học vụ", strconv.FormatInt(r.dash.Decisions.AcademicWarnings, 10)},
		[2]string{"Miễn giảm học phí", fmt.Sprintf("%d bản ghi", len(r.exemptions))},
	)
	return []docx.Block{docx.Heading("II. KẾT QUẢ TOÀN KHÓA"), labelTable(rows)}
}

// Colors of the first and second series, as on the profile charts (validated categorical slots).
const seriesBlue, seriesOrange = "2A78D6", "EB6834"

// letterGrades orders the letter-grade chart; other grades follow in the order met.
var letterGrades = []string{"A", "B+", "B", "C+", "C", "D+", "D", "F"}

// shortTerm names a term on a chart axis: "HK01 25-26".
func shortTerm(year, code string) string {
	if len(year) == 9 {
		return code + " " + year[2:4] + "-" + year[7:9]
	}
	return termName(year, code)
}

// charts draws the series of the profile (SPEC 22 §3): one measure per chart, missing values as
// gaps; a chart without any value is replaced by a sentence.
func (r studentReport) charts() []docx.Block {
	blocks := []docx.Block{docx.Heading("III. BIỂU ĐỒ")}
	figure := 0
	add := func(caption, empty string, chart docx.Chart) {
		figure++
		blocks = append(blocks, docx.Paragraph{Runs: []docx.Run{{Text: fmt.Sprintf("Biểu đồ %d: %s", figure, caption), Bold: true, Italic: true, Size: 12}}, Center: true, After: 2, KeepNext: true})
		for _, s := range chart.Series {
			for _, v := range s.Values {
				if v != nil {
					blocks = append(blocks, chart)
					return
				}
			}
		}
		blocks = append(blocks, docx.Paragraph{Runs: []docx.Run{{Text: empty, Italic: true}}, Center: true})
	}
	terms := []string{}
	var termGPA, cumulativeGPA, registered, passed, conduct []*float64
	for _, t := range r.dash.Terms {
		terms = append(terms, shortTerm(t.YearStudy, t.TermCode))
		termGPA, cumulativeGPA = append(termGPA, t.TermGPA4), append(cumulativeGPA, t.CumulativeGPA4)
		registered, passed, conduct = append(registered, t.RegisteredCredits), append(passed, t.TermPassedCredits), append(conduct, t.ConductScore)
	}
	add("Điểm trung bình hệ 4 theo học kỳ", "Chưa có dữ liệu điểm trung bình.", docx.Chart{Kind: docx.ChartLine, Categories: terms, Max: 4,
		Series: []docx.Series{{Name: "TB học kỳ", Color: seriesBlue, Values: termGPA}, {Name: "TB tích lũy", Color: seriesOrange, Values: cumulativeGPA}}})
	add("Tín chỉ theo học kỳ", "Chưa có dữ liệu tín chỉ.", docx.Chart{Kind: docx.ChartBar, Categories: terms,
		Series: []docx.Series{{Name: "TC đăng ký", Color: seriesBlue, Values: registered}, {Name: "TC đạt trong kỳ", Color: seriesOrange, Values: passed}}})
	add("Điểm rèn luyện theo học kỳ", "Chưa có dữ liệu điểm rèn luyện.", docx.Chart{Kind: docx.ChartBar, Categories: terms, Max: 100, Labels: true,
		Series: []docx.Series{{Name: "Điểm rèn luyện", Color: seriesBlue, Values: conduct}}})

	// The warning index of the main terms, as on the warning tab with summer terms hidden.
	warningTerms, index := []string{}, []*float64{}
	for _, t := range r.history.Terms {
		if t.TermCode != summerTermCode {
			warningTerms, index = append(warningTerms, shortTerm(t.YearStudy, t.TermCode)), append(index, t.Score)
		}
	}
	add("Mức rủi ro học tập theo học kỳ chính", "Chưa có kết quả đánh giá cảnh báo học tập.", docx.Chart{Kind: docx.ChartLine, Categories: warningTerms, Max: 1, Percent: true, Labels: true,
		Series: []docx.Series{{Name: "Mức rủi ro", Color: seriesBlue, Values: index}}})

	// Each graded attempt of a finalized term counts once; a count, not a recomputed score.
	counts, order := map[string]float64{}, append([]string{}, letterGrades...)
	for _, term := range r.scores.Terms {
		if !term.ScoresFinalized {
			continue
		}
		for _, c := range term.Courses {
			grade := strings.ToUpper(strings.TrimSpace(c.LetterGrade))
			if grade == "" || c.IsCivicActivity {
				continue
			}
			if _, known := counts[grade]; !known && !slices.Contains(order, grade) {
				order = append(order, grade)
			}
			counts[grade]++
		}
	}
	grades, gradeCounts := []string{}, []*float64{}
	for _, grade := range order {
		if n, ok := counts[grade]; ok {
			grades, gradeCounts = append(grades, grade), append(gradeCounts, &n)
		}
	}
	add("Phân bố điểm chữ (lượt học của các kỳ đã chốt)", "Chưa có điểm chữ của kỳ đã chốt.", docx.Chart{Kind: docx.ChartBar, Categories: grades, Labels: true, HideAxis: true, Height: 6,
		Series: []docx.Series{{Name: "Số lượt học", Color: seriesBlue, Values: gradeCounts}}})
	return blocks
}

func (r studentReport) termSeries() []docx.Block {
	blocks := []docx.Block{docx.Heading("IV. KẾT QUẢ THEO HỌC KỲ")}
	if len(r.dash.Terms) == 0 {
		return append(blocks, note("Chưa có dữ liệu học kỳ."))
	}
	table := docx.Table{Widths: []float64{17, 10, 10, 15, 11, 10, 11, 16}, Rows: []docx.TableRow{docx.HeaderRow("Học kỳ", "TB HK (4)", "TB TL (4)", "Xếp loại", "TC đăng ký", "TC đạt", "HP chưa đạt", "Điểm RL")}}
	for _, t := range r.dash.Terms {
		name, classification := termName(t.YearStudy, t.TermCode), orDash(t.Classification)
		if !t.ScoresFinalized {
			classification = "Chưa chốt điểm"
		}
		conduct := number(t.ConductScore)
		if t.ConductScore != nil {
			conduct += " (" + conductRankLabel(t.ConductRank) + ")"
		}
		row := docx.Row(name, number(t.TermGPA4), number(t.CumulativeGPA4), classification, number(t.RegisteredCredits), number(t.TermPassedCredits), number(t.NotPassed), conduct)
		for i := 1; i < len(row.Cells); i++ {
			row.Cells[i].Center = true
		}
		table.Rows = append(table.Rows, row)
	}
	return append(blocks, table, note("Điểm trung bình, tín chỉ và xếp loại lấy nguyên theo dữ liệu của trường; kỳ thiếu giá trị để trống, không tính là 0."))
}

func conductRankLabel(key string) string {
	for _, rank := range conductRanks {
		if rank.Key == key {
			return rank.Label
		}
	}
	return key
}

func (r studentReport) notPassed() []docx.Block {
	blocks := []docx.Block{docx.Heading("V. HỌC PHẦN CHƯA ĐẠT")}
	if len(r.dash.NotPassed) == 0 {
		return append(blocks, note("Không có học phần chưa đạt."))
	}
	table := docx.Table{Widths: []float64{6, 14, 36, 6, 26, 12}, Rows: []docx.TableRow{docx.HeaderRow("STT", "Mã HP", "Tên học phần", "TC", "Các lần học", "Đang học lại")}}
	for i, course := range r.dash.NotPassed {
		attempts := []string{}
		for _, a := range course.Attempts {
			attempts = append(attempts, termName(a.YearStudy, a.TermCode)+": "+orDash(resultLabels[a.ResultStatus]))
		}
		retaking := ""
		if course.Retaking {
			retaking = "Có"
		}
		row := docx.Row(strconv.Itoa(i+1), course.CourseCode, course.CourseName, strconv.FormatFloat(course.Credits, 'f', -1, 64), strings.Join(attempts, "\n"), retaking)
		row.Cells[0].Center, row.Cells[3].Center, row.Cells[5].Center = true, true, true
		table.Rows = append(table.Rows, row)
	}
	return append(blocks, table)
}

// warnings lists the stored warning result of each evaluated term (SPEC 21 §8).
func (r studentReport) warnings() []docx.Block {
	blocks := []docx.Block{docx.Heading("VI. CẢNH BÁO HỌC TẬP THEO HỌC KỲ")}
	if len(r.history.Terms) == 0 {
		return append(blocks, note("Chưa có kết quả đánh giá cảnh báo học tập."))
	}
	table := docx.Table{Widths: []float64{20, 16, 12, 18, 34}, Rows: []docx.TableRow{docx.HeaderRow("Học kỳ", "Mức cảnh báo", "Mức rủi ro", "QĐ của Trường", "Xem xét")}}
	for _, t := range r.history.Terms {
		level, score, official := "—", "—", ""
		if t.Level != nil {
			level = academicwarning.LevelLabels[*t.Level]
		}
		if !t.ScoresFinalized {
			level += " (đầu kỳ)"
		}
		if t.Score != nil {
			score = strconv.FormatFloat(*t.Score*100, 'f', 0, 64) + "%"
		}
		if t.HasOfficialWarning {
			official = "Có"
		}
		review := orDash(reviewLabels[t.ReviewStatus])
		if t.ReviewStatus == "PENDING" && t.Level != nil && *t.Level < academicwarning.ReviewLevel && !t.ReviewPriority {
			review = "—"
		}
		if t.ReviewNote != "" {
			review += ": " + t.ReviewNote
		}
		row := docx.Row(termName(t.YearStudy, t.TermCode), level, score, official, review)
		row.Cells[1].Center, row.Cells[2].Center, row.Cells[3].Center = true, true, true
		table.Rows = append(table.Rows, row)
	}
	return append(blocks, table)
}

func (r studentReport) decisionList() []docx.Block {
	blocks := []docx.Block{docx.Heading("VII. QUYẾT ĐỊNH")}
	if len(r.decisions) == 0 {
		return append(blocks, note("Không có quyết định."))
	}
	table := docx.Table{Widths: []float64{20, 42, 14, 14, 10}, Rows: []docx.TableRow{docx.HeaderRow("Số quyết định", "Quyết định", "Ngày ký", "Học kỳ", "Cảnh báo học vụ")}}
	for _, d := range r.decisions {
		var source DecisionSource
		_ = json.Unmarshal(d.SourceData, &source)
		signed := "—"
		if d.SignDate.Valid {
			signed = d.SignDate.Time.Format("02/01/2006")
		}
		warning := ""
		if d.IsAcademicWarning {
			warning = "Có"
		}
		row := docx.Row(d.DecisionNumber, orDash(source.DecisionName), signed, termName(d.YearStudy, d.TermID), warning)
		row.Cells[2].Center, row.Cells[4].Center = true, true
		table.Rows = append(table.Rows, row)
	}
	return append(blocks, table)
}

func (r studentReport) exemptionList() []docx.Block {
	blocks := []docx.Block{docx.Heading("VIII. MIỄN GIẢM HỌC PHÍ")}
	if len(r.exemptions) == 0 {
		return append(blocks, note("Không có bản ghi miễn giảm học phí."))
	}
	table := docx.Table{Widths: []float64{18, 44, 14, 24}, Rows: []docx.TableRow{docx.HeaderRow("Học kỳ", "Diện", "Mức hưởng", "Số quyết định")}}
	for _, e := range r.exemptions {
		var source TuitionExemptionSource
		_ = json.Unmarshal(e.SourceData, &source)
		row := docx.Row(termName(e.YearStudy, e.TermID), orDash(source.FeeObjectDicName), orDash(source.Coefficient), orDash(e.DecisionNumber))
		row.Cells[2].Center = true
		table.Rows = append(table.Rows, row)
	}
	return append(blocks, table)
}

// termDetail is the term part of the overview with the remarks of the profile (SPEC 21 §4.2, §8.3):
// the reasons for attention of the advisor dashboard and the fixed warning remarks, nothing else.
func (r studentReport) termDetail() []docx.Block {
	term := termName(r.dash.YearStudy, r.dash.TermCode)
	blocks := []docx.Block{docx.Heading("IX. CHI TIẾT HỌC KỲ " + term)}
	if !r.dash.ScoresFinalized {
		blocks = append(blocks, note("Học kỳ chưa chốt điểm: điểm trung bình, tín chỉ tích lũy và xếp loại của kỳ để trống."))
	}
	var current *StudentDashboardTerm
	for i := range r.dash.Terms {
		if r.dash.Terms[i].AcademicTermID == r.dash.AcademicTermID {
			current = &r.dash.Terms[i]
		}
	}
	rows := [][2]string{}
	if current == nil {
		rows = append(rows, [2]string{"Kết quả học kỳ", "Không có dữ liệu kỳ này"})
	} else {
		rows = append(rows,
			[2]string{"TB học kỳ / tích lũy (hệ 4)", number(current.TermGPA4) + " / " + number(current.CumulativeGPA4) + " · Xếp loại: " + orDash(current.Classification)},
			[2]string{"TC đăng ký trong kỳ", number(current.RegisteredCredits) + " · Học phần chưa đạt: " + number(current.NotPassed)})
		if current.ConductScore != nil {
			rows = append(rows, [2]string{"Điểm rèn luyện", number(current.ConductScore) + " (" + conductRankLabel(current.ConductRank) + ")"})
		}
	}
	if c := r.dash.Curriculum; c != nil {
		progress := strconv.FormatFloat(c.CountedCredits, 'f', -1, 64)
		if c.GraduationCredits != nil {
			progress += " / " + number(c.GraduationCredits)
		}
		rows = append(rows, [2]string{"TC tính vào khung / tốt nghiệp", progress + " (kiểm tra " + termName(c.YearStudy, c.TermCode) + ")"},
			[2]string{"Hoàn thành khung CTĐT", progressStatusLabel(c.Status)})
	} else {
		rows = append(rows, [2]string{"Hoàn thành khung CTĐT", orDash(r.dash.CurriculumNote)})
	}
	if a := r.dash.Attention; a != nil && a.WarningLevel != nil {
		rows = append(rows, [2]string{"Mức cảnh báo của kỳ", academicwarning.LevelLabels[*a.WarningLevel]})
	}
	blocks = append(blocks, labelTable(rows), docx.Paragraph{Runs: []docx.Run{{Text: "Cần quan tâm trong kỳ", Bold: true}}})
	switch {
	case r.dash.Attention == nil:
		blocks = append(blocks, bullet("Không đánh giá lý do cần quan tâm: "+r.dash.AttentionNote))
	case len(r.dash.Attention.Reasons) == 0:
		blocks = append(blocks, bullet("Không có lý do cần quan tâm trong kỳ."))
	default:
		for _, reason := range r.dash.Attention.Reasons {
			text := reason.Label
			if reason.Detail != "" {
				text += ": " + reason.Detail
			}
			blocks = append(blocks, bullet(text))
		}
	}
	if len(r.history.Observations) > 0 {
		blocks = append(blocks, docx.Paragraph{Runs: []docx.Run{{Text: "Nhận xét diễn biến cảnh báo", Bold: true}}})
		for _, o := range r.history.Observations {
			blocks = append(blocks, bullet(o.Text))
		}
	}
	return blocks
}

func progressStatusLabel(status string) string {
	for _, s := range progressStatuses {
		if s.Key == status {
			return s.Label
		}
	}
	return orDash(status)
}

// courseScores lists the scores of every term, oldest first; unfinalized terms show no score.
func (r studentReport) courseScores() []docx.Block {
	blocks := []docx.Block{docx.Paragraph{Runs: []docx.Run{{Text: "X. ĐIỂM HỌC PHẦN THEO HỌC KỲ", Bold: true}}, PageBreak: true, After: 4}}
	if len(r.scores.Terms) == 0 {
		return append(blocks, note("Chưa có đăng ký học phần."))
	}
	for i := len(r.scores.Terms) - 1; i >= 0; i-- {
		term := r.scores.Terms[i]
		title := termName(term.YearStudy, term.TermCode)
		if !term.ScoresFinalized {
			title += " (chưa chốt điểm)"
		}
		blocks = append(blocks, docx.Paragraph{Runs: []docx.Run{{Text: title, Bold: true, Underline: true}}, After: 2})
		table := docx.Table{Widths: []float64{6, 13, 35, 6, 8, 8, 8, 16}, Rows: []docx.TableRow{docx.HeaderRow("STT", "Mã HP", "Tên học phần", "TC", "Điểm 10", "Điểm 4", "Điểm chữ", "Kết quả")}}
		for n, c := range term.Courses {
			score10, score4, letter, result := "", "", "", "Chưa chốt điểm"
			if term.ScoresFinalized {
				score10, score4, letter, result = number(c.Score10), number(c.Score4), orDash(c.LetterGrade), orDash(resultLabels[c.ResultStatus])
				if c.AttemptTotal > 1 {
					result += fmt.Sprintf(" (lần %d/%d)", c.Attempt, c.AttemptTotal)
				}
			}
			row := docx.Row(strconv.Itoa(n+1), c.CourseCode, c.CourseName, strconv.FormatFloat(c.Credits, 'f', -1, 64), score10, score4, letter, result)
			for _, k := range []int{0, 3, 4, 5, 6} {
				row.Cells[k].Center = true
			}
			table.Rows = append(table.Rows, row)
		}
		blocks = append(blocks, table)
	}
	return blocks
}

func (r studentReport) footer() []docx.Block {
	maker := r.actor.Username
	if r.actor.FullName != "" {
		maker = r.actor.FullName
	}
	sign := func(lines ...docx.Paragraph) docx.Cell { return docx.Cell{Paragraphs: lines} }
	center := func(text string, bold, italic bool) docx.Paragraph {
		return docx.Paragraph{Runs: []docx.Run{{Text: text, Bold: bold, Italic: italic}}, Center: true, After: 0.1}
	}
	return []docx.Block{
		docx.Paragraph{After: 12},
		docx.Table{Widths: []float64{50, 50}, NoBorders: true, Rows: []docx.TableRow{{Cells: []docx.Cell{
			sign(),
			sign(center("NGƯỜI LẬP", true, false), center("(Ký và ghi rõ họ tên)", false, true), docx.Paragraph{After: 48}, center(maker, true, false)),
		}}}},
		docx.Paragraph{Runs: []docx.Run{{Text: "Ghi chú: ", Bold: true, Italic: true, Size: 10}, {Text: "Báo cáo lập từ Student EWS lúc " + exportTime(r.now) + " (giờ Việt Nam). Điểm, tín chỉ và xếp loại lấy nguyên từ dữ liệu của trường, hệ thống không tính lại; nhận xét chỉ gồm các quy tắc cố định của hồ sơ 360, không phải kết luận chính thức.", Italic: true, Size: 10}}},
	}
}
