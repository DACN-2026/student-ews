package students

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// courseRegistrationSource reads only registration fields and the outcome flags: S10 rows also carry
// score values and personal data, which are not read.
type courseRegistrationSource struct {
	StudentID              string `json:"StudentID"`
	StudentName            string `json:"StudentName"`
	ClassStudentID         string `json:"ClassStudentID"`
	StudyProgramID         string `json:"StudyProgramID"`
	YearStudy              string `json:"YearStudy"`
	TermID                 string `json:"TermID"`
	StudyUnitID            string `json:"StudyUnitID"`
	ScheduleStudyUnitID    string `json:"ScheduleStudyUnitID"`
	CurriculumID           string `json:"CurriculumID"`
	CurriculumName         string `json:"CurriculumName"`
	Credits                string `json:"Credits"`
	CurriculumGroupID      string `json:"CurriculumGroupID"`
	NotScore               string `json:"NotScore"`
	IsPass                 string `json:"IsPass"`
	Grade                  string `json:"DiemTK_Chu"`
	NotComputeAverageScore *bool  `json:"NotComputeAverageScore"`
	row                    int
	raw                    json.RawMessage
	// recognition is the kind of a row without StudyUnitID, read with its score (spec 08 §3.4).
	recognition      string
	recognitionScore courseScoreData
}

type courseRegistrationFileYear struct {
	Year  string `json:"NamHoc"`
	Terms []struct {
		Term string            `json:"HocKy"`
		Rows []json.RawMessage `json:"DanhSachDiemHK"`
	} `json:"DanhSachDiem"`
}

// courseRegistrationData is the comparable stored form of one row.
type courseRegistrationData struct {
	AcademicYearID      int64   `json:"academic_year_id"`
	AcademicTermID      int64   `json:"academic_term_id"`
	StudentClassID      int64   `json:"student_class_id"`
	StudyUnitID         string  `json:"study_unit_id"`
	ScheduleStudyUnitID string  `json:"schedule_study_unit_id"`
	CourseCode          string  `json:"course_code"`
	CourseName          string  `json:"course_name"`
	Credits             float64 `json:"credits"`
	CurriculumGroupCode string  `json:"curriculum_group_code"`
	StudyProgramCode    string  `json:"study_program_code"`
	IsNonAccumulating   bool    `json:"is_non_accumulating"`
	IsCivicActivity     bool    `json:"is_civic_activity"`
	ResultStatus        string  `json:"result_status"`
}

const (
	ResultPassed     = "PASSED"
	ResultFailed     = "FAILED"
	ResultAbsent     = "ABSENT"
	ResultNoResult   = "NO_RESULT"
	ResultPending    = "PENDING"
	ResultUnrecorded = "UNRECORDED"
)

// awaitOpenResult reads a blank result of a term whose scores are not finalized as awaited: the
// school marks some courses of the running term (thesis, internship) as graded before any grade
// exists. For display and evaluation only; imports compare the stored value.
func awaitOpenResult(row *db.StudentCourseRegistration, finalized map[int64]bool) {
	if row.ResultStatus == ResultNoResult && !finalized[row.AcademicTermID] {
		row.ResultStatus = ResultPending
	}
}

// courseRegistrationResult maps the source flags to an outcome. A graded row without a recognized
// letter stays NO_RESULT: the meaning of NotScore=0 with an empty grade is unconfirmed (spec 07).
func courseRegistrationResult(source courseRegistrationSource) (status string, recognized bool) {
	grade := strings.ToUpper(strings.TrimSpace(source.Grade))
	switch {
	case strings.TrimSpace(source.NotScore) == "1":
		return ResultPending, true
	case strings.EqualFold(strings.TrimSpace(source.IsPass), "x"):
		return ResultPassed, true
	case grade == "F":
		return ResultFailed, true
	case grade == "VT":
		return ResultAbsent, true
	}
	return ResultNoResult, grade == ""
}

var courseNameMarkup = regexp.MustCompile(`(?is)<span[^>]*>.*?</span>|<[^>]+>`)

func cleanCourseName(name string) string {
	return strings.Join(strings.Fields(courseNameMarkup.ReplaceAllString(name, " ")), " ")
}

func registrationCredits(value pgtype.Numeric) float64 {
	number, err := value.Float64Value()
	if err != nil {
		return 0
	}
	return number.Float64
}

func storedCourseRegistration(row db.StudentCourseRegistration) courseRegistrationData {
	return courseRegistrationData{row.AcademicYearID, row.AcademicTermID, row.StudentClassID, row.StudyUnitID, row.ScheduleStudyUnitID, row.CourseCode, row.CourseName, registrationCredits(row.Credits), row.CurriculumGroupCode, row.StudyProgramCode, row.IsNonAccumulating, row.IsCivicActivity, row.ResultStatus}
}

func parseCourseRegistrationRow(raw json.RawMessage, year, term string) (courseRegistrationSource, error) {
	var source courseRegistrationSource
	if !utf8.Valid(raw) || json.Unmarshal(raw, &source) != nil {
		return source, invalid("Dòng không đúng cấu trúc hoặc sai kiểu trường.")
	}
	source.raw = raw
	// A row without StudyUnitID is a recognition, which may sit outside any term.
	recognition := strings.TrimSpace(source.StudyUnitID) == ""
	for _, field := range []struct {
		name, value string
		required    bool
	}{
		{"StudentID", source.StudentID, true}, {"ClassStudentID", source.ClassStudentID, true}, {"StudyProgramID", source.StudyProgramID, true},
		{"YearStudy", source.YearStudy, !recognition}, {"TermID", source.TermID, !recognition},
		{"CurriculumID", source.CurriculumID, true}, {"CurriculumName", source.CurriculumName, true}, {"Credits", source.Credits, true}, {"NotScore", source.NotScore, true},
	} {
		if field.required && strings.TrimSpace(field.value) == "" {
			return source, invalid("Thiếu trường " + field.name + ".")
		}
	}
	for _, value := range []string{source.StudentID, source.ClassStudentID, source.StudyProgramID, source.YearStudy, source.TermID, source.StudyUnitID, source.ScheduleStudyUnitID, source.CurriculumID, source.CurriculumName, source.CurriculumGroupID} {
		if strings.ContainsRune(value, 0) || utf8.RuneCountInString(value) > 500 {
			return source, invalid("Giá trị trường quá dài hoặc không hợp lệ.")
		}
	}
	if source.NotComputeAverageScore == nil {
		return source, invalid("Thiếu trường NotComputeAverageScore.")
	}
	if strings.TrimSpace(source.YearStudy) != year || strings.TrimSpace(source.TermID) != term {
		return source, invalid("YearStudy/TermID của dòng khác năm học/học kỳ chứa dòng đó.")
	}
	credits, err := strconv.ParseFloat(strings.TrimSpace(source.Credits), 64)
	if err != nil || credits < 0 || math.IsInf(credits, 0) || math.IsNaN(credits) {
		return source, invalid("Credits phải là số không âm.")
	}
	if notScore := strings.TrimSpace(source.NotScore); notScore != "0" && notScore != "1" {
		return source, invalid("NotScore chỉ nhận 0 hoặc 1.")
	}
	if (strings.TrimSpace(source.YearStudy) == "") != (strings.TrimSpace(source.TermID) == "") {
		return source, invalid("YearStudy và TermID phải cùng có hoặc cùng để trống.")
	}
	if recognition {
		source.recognition, source.recognitionScore, err = parseCourseRecognition(source)
		return source, err
	}
	var fields courseRecognitionSource
	if json.Unmarshal(raw, &fields) != nil {
		return source, invalid("Trường điểm hoặc DiemChuyenMien sai kiểu.")
	}
	if flag := sourceText(fields.Transfer); flag != "" {
		return source, invalid("Dòng có StudyUnitID không được là miễn/chuyển điểm (DiemChuyenMien=" + flag + ").")
	}
	return source, nil
}

// readCourseRegistrationFile flattens one S10 file; row numbers count across its terms.
func readCourseRegistrationFile(contents []byte) ([]courseRegistrationSource, []Issue, error) {
	if len(bytes.TrimSpace(contents)) == 0 {
		return nil, nil, invalid("File rỗng, không có dữ liệu đăng ký.")
	}
	var years []courseRegistrationFileYear
	if json.Unmarshal(contents, &years) != nil {
		return nil, nil, invalid("Cần mảng JSON theo mẫu S10 gồm NamHoc, DanhSachDiem, HocKy và DanhSachDiemHK.")
	}
	sources := []courseRegistrationSource{}
	issues := []Issue{}
	rowNumber := 0
	for _, year := range years {
		for _, term := range year.Terms {
			for _, raw := range term.Rows {
				rowNumber++
				if rowNumber > 10000 {
					return nil, nil, invalid("File tối đa 10.000 dòng.")
				}
				source, err := parseCourseRegistrationRow(raw, strings.TrimSpace(year.Year), strings.TrimSpace(term.Term))
				if err != nil {
					issues = append(issues, Issue{Row: rowNumber, Message: strings.TrimPrefix(err.Error(), ErrInvalid.Error()+": ")})
					continue
				}
				source.row = rowNumber
				sources = append(sources, source)
			}
		}
	}
	if rowNumber == 0 {
		return nil, nil, invalid("File không có dòng học phần nào.")
	}
	return sources, issues, nil
}

// checkSingleStudentFile reports duplicate study units or recognized courses and rows of another
// student or program. seen holds the study units only.
func checkSingleStudentFile(sources []courseRegistrationSource, issues []Issue) (student, program string, seen map[string]bool, found []Issue) {
	found, seen = issues, map[string]bool{}
	recognized := map[string]bool{}
	for _, source := range sources {
		if source.recognition != "" {
			code := strings.TrimSpace(source.CurriculumID)
			if recognized[code] {
				found = append(found, Issue{Row: source.row, Message: "Học phần " + code + " được miễn/chuyển điểm nhiều lần trong file."})
			}
			recognized[code] = true
			continue
		}
		unit := strings.TrimSpace(source.StudyUnitID)
		if seen[unit] {
			found = append(found, Issue{Row: source.row, Message: "Trùng StudyUnitID " + unit + " trong file."})
		}
		seen[unit] = true
	}
	if len(sources) > 0 {
		student, program = strings.TrimSpace(sources[0].StudentID), strings.TrimSpace(sources[0].StudyProgramID)
	}
	for _, source := range sources {
		if strings.TrimSpace(source.StudentID) != student {
			found = append(found, Issue{Row: source.row, Message: "Mỗi file chỉ được chứa một MSSV."})
		}
		if strings.TrimSpace(source.StudyProgramID) != program {
			found = append(found, Issue{Row: source.row, Message: "Mỗi file chỉ được chứa một StudyProgramID."})
		}
	}
	return student, program, seen, found
}

type CourseRegistrationImportTerm struct {
	YearStudy              string  `json:"year_study"`
	TermCode               string  `json:"term_code"`
	Rows                   int     `json:"rows"`
	Credits                float64 `json:"credits"`
	NonAccumulatingCredits float64 `json:"non_accumulating_credits"`
	CivicActivities        int     `json:"civic_activities"`
	WithoutScore           int     `json:"without_score"`
}

// CourseRecognitionImportItem previews one recognition; Action is create, update or unchanged.
type CourseRecognitionImportItem struct {
	Row         int     `json:"row"`
	Kind        string  `json:"kind"`
	YearStudy   string  `json:"year_study"`
	TermCode    string  `json:"term_code"`
	CourseCode  string  `json:"course_code"`
	CourseName  string  `json:"course_name"`
	Credits     float64 `json:"credits"`
	LetterGrade string  `json:"letter_grade"`
	Action      string  `json:"action"`
}

// CourseRegistrationImportResult counts study units in Create..Unchanged; recognitions are listed
// apart. MissingFromFile counts both: stored rows the file no longer lists are kept.
type CourseRegistrationImportResult struct {
	StudentID         string                         `json:"student_id"`
	StudyProgramCode  string                         `json:"study_program_code"`
	Total             int                            `json:"total"`
	Create            int                            `json:"create"`
	Update            int                            `json:"update"`
	Unchanged         int                            `json:"unchanged"`
	MissingFromFile   int                            `json:"missing_from_file"`
	Terms             []CourseRegistrationImportTerm `json:"terms"`
	Recognitions      []CourseRecognitionImportItem  `json:"recognitions"`
	Errors            []Issue                        `json:"errors"`
	Warnings          []string                       `json:"warnings"`
	PreviewToken      string                         `json:"preview_token"`
	NeedsConfirmation bool                           `json:"needs_confirmation"`
	Confirmed         bool                           `json:"confirmed"`
}

func (s *Service) ImportCourseRegistrations(ctx context.Context, contents []byte, confirm bool, token, request string, actor int16) (CourseRegistrationImportResult, error) {
	result := CourseRegistrationImportResult{Terms: []CourseRegistrationImportTerm{}, Recognitions: []CourseRecognitionImportItem{}, Errors: []Issue{}, Warnings: []string{}}
	sources, issues, err := readCourseRegistrationFile(contents)
	if err != nil {
		return result, err
	}
	result.Total = len(sources) + len(issues)
	var seen map[string]bool
	result.StudentID, result.StudyProgramCode, seen, result.Errors = checkSingleStudentFile(sources, issues)
	if len(result.Errors) > 0 {
		return result, nil
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	// Both preview and confirm take this transaction lock before reading registrations.
	if err = q.SerializeCourseRegistrationImports(ctx); err != nil {
		return result, err
	}
	student, err := q.GetStudent(ctx, result.StudentID)
	if errors.Is(err, pgx.ErrNoRows) {
		result.Errors = append(result.Errors, Issue{Row: 1, Message: "MSSV " + result.StudentID + " chưa có hồ sơ; cần nhập hồ sơ sinh viên trước."})
		return result, nil
	}
	if err != nil {
		return result, err
	}
	existingRows, err := q.StudentCourseRegistrations(ctx, student.ID)
	if err != nil {
		return result, err
	}
	existing := map[string]db.StudentCourseRegistration{}
	for _, row := range existingRows {
		existing[row.StudentCourseRegistration.StudyUnitID] = row.StudentCourseRegistration
	}
	finalized, err := finalizedTerms(ctx, q)
	if err != nil {
		return result, err
	}
	recognitionRows, err := q.StudentCourseRecognitions(ctx, db.StudentCourseRecognitionsParams{StudentID: student.ID})
	if err != nil {
		return result, err
	}
	existingRecognitions := map[string]db.StudentCourseRecognition{}
	for _, row := range recognitionRows {
		existingRecognitions[row.StudentCourseRecognition.CourseCode] = row.StudentCourseRecognition
	}
	years, terms, classes := map[string]int64{}, map[string]int64{}, map[string]int64{}
	// termIDs resolves a row's year and term in the catalog; ok is false once an error is listed.
	termIDs := func(row int, yearCode, termCode string) (yearID, termID int64, ok bool, err error) {
		yearID, known := years[yearCode]
		if !known {
			yearID, err = q.ConductAcademicYearByCode(ctx, yearCode)
			if errors.Is(err, pgx.ErrNoRows) {
				result.Errors = append(result.Errors, Issue{Row: row, Message: "Năm học " + yearCode + " chưa có trong danh mục."})
				return 0, 0, false, nil
			}
			if err != nil {
				return 0, 0, false, err
			}
			years[yearCode] = yearID
		}
		termKey := yearCode + "/" + termCode
		termID, known = terms[termKey]
		if !known {
			termID, err = q.ConductAcademicTermByCode(ctx, db.ConductAcademicTermByCodeParams{AcademicYearID: yearID, Code: termCode})
			if errors.Is(err, pgx.ErrNoRows) {
				result.Errors = append(result.Errors, Issue{Row: row, Message: "Học kỳ " + termKey + " chưa có trong danh mục."})
				return 0, 0, false, nil
			}
			if err != nil {
				return 0, 0, false, err
			}
			terms[termKey] = termID
		}
		return yearID, termID, true, nil
	}
	data := make([]courseRegistrationData, 0, len(sources))
	recognitions := []courseRecognitionData{}
	recognizedCodes := map[string]string{}
	termIndex := map[string]int{}
	for _, source := range sources {
		yearCode, termCode, classCode := strings.TrimSpace(source.YearStudy), strings.TrimSpace(source.TermID), strings.TrimSpace(source.ClassStudentID)
		credits, _ := strconv.ParseFloat(strings.TrimSpace(source.Credits), 64)
		code := strings.TrimSpace(source.CurriculumID)
		if source.recognition != "" {
			var yearID, termID int64
			if yearCode != "" {
				var ok bool
				if yearID, termID, ok, err = termIDs(source.row, yearCode, termCode); err != nil {
					return result, err
				} else if !ok {
					continue
				}
			}
			score := source.recognitionScore
			row := courseRecognitionData{
				Kind: source.recognition, AcademicYearID: yearID, AcademicTermID: termID,
				CourseCode: code, CourseName: cleanCourseName(source.CurriculumName), Credits: credits,
				CurriculumGroupCode: strings.ToUpper(strings.TrimSpace(source.CurriculumGroupID)), StudyProgramCode: result.StudyProgramCode,
				IsNonAccumulating: *source.NotComputeAverageScore, Score10: score.Score10, Score4: score.Score4, LetterGrade: score.LetterGrade,
			}
			recognitions = append(recognitions, row)
			recognizedCodes[curriculum.CourseBaseCode(code)] = recognitionLabels[row.Kind]
			item := CourseRecognitionImportItem{Row: source.row, Kind: row.Kind, YearStudy: yearCode, TermCode: termCode, CourseCode: code, CourseName: row.CourseName, Credits: credits, LetterGrade: row.LetterGrade, Action: "create"}
			if before, exists := existingRecognitions[code]; exists {
				item.Action = "update"
				if storedCourseRecognition(before) == row {
					item.Action = "unchanged"
				}
			}
			result.Recognitions = append(result.Recognitions, item)
			continue
		}
		yearID, termID, ok, err := termIDs(source.row, yearCode, termCode)
		if err != nil {
			return result, err
		}
		if !ok {
			continue
		}
		termKey := yearCode + "/" + termCode
		classID, known := classes[classCode]
		if !known {
			class, e := q.StudentClassByCode(ctx, classCode)
			if errors.Is(e, pgx.ErrNoRows) {
				result.Errors = append(result.Errors, Issue{Row: source.row, Message: "Lớp " + classCode + " chưa có trong danh mục."})
				continue
			}
			if e != nil {
				return result, e
			}
			classID = class.ID
			classes[classCode] = classID
		}
		resultStatus, recognized := courseRegistrationResult(source)
		if !recognized {
			result.Warnings = append(result.Warnings, fmt.Sprintf("Dòng %d: kết quả %s chưa được nhận diện, lưu là không có kết quả.", source.row, strings.TrimSpace(source.Grade)))
		}
		row := courseRegistrationData{
			AcademicYearID: yearID, AcademicTermID: termID, StudentClassID: classID,
			StudyUnitID: strings.TrimSpace(source.StudyUnitID), ScheduleStudyUnitID: strings.TrimSpace(source.ScheduleStudyUnitID),
			CourseCode: code, CourseName: cleanCourseName(source.CurriculumName), Credits: credits,
			CurriculumGroupCode: strings.ToUpper(strings.TrimSpace(source.CurriculumGroupID)), StudyProgramCode: result.StudyProgramCode,
			IsNonAccumulating: *source.NotComputeAverageScore, IsCivicActivity: strings.HasPrefix(strings.ToUpper(code), "SHCD"), ResultStatus: resultStatus,
		}
		data = append(data, row)
		if !courseRegistrationUnitFollowsRule(row.StudyUnitID, yearCode, termCode, code) {
			result.Warnings = append(result.Warnings, fmt.Sprintf("Dòng %d: StudyUnitID %s không theo quy tắc năm + kỳ + mã học phần.", source.row, row.StudyUnitID))
		}
		n, listed := termIndex[termKey]
		if !listed {
			n = len(result.Terms)
			termIndex[termKey] = n
			result.Terms = append(result.Terms, CourseRegistrationImportTerm{YearStudy: yearCode, TermCode: termCode})
		}
		term := &result.Terms[n]
		term.Rows++
		term.Credits += credits
		if row.IsNonAccumulating {
			term.NonAccumulatingCredits += credits
		}
		if row.IsCivicActivity {
			term.CivicActivities++
		} else if row.ResultStatus == ResultPending {
			term.WithoutScore++
		}
		before, exists := existing[row.StudyUnitID]
		// Results are scores: a finalized term must come back unchanged (SPEC 08 §6).
		if changed := !exists || storedCourseRegistration(before) != row; changed && finalized[row.AcademicTermID] {
			result.Errors = append(result.Errors, Issue{Row: source.row, Message: "Kỳ " + yearCode + "/" + termCode + " đã chốt điểm và file khác đăng ký đã lưu; cần mở lại kỳ trước khi nhập."})
			continue
		}
		switch {
		case !exists:
			result.Create++
		case storedCourseRegistration(before) == row:
			result.Unchanged++
		default:
			result.Update++
		}
	}
	if len(result.Errors) > 0 {
		return result, nil
	}
	for unit := range existing {
		if !seen[unit] {
			result.MissingFromFile++
		}
	}
	listed := map[string]bool{}
	for _, row := range recognitions {
		listed[row.CourseCode] = true
	}
	for code := range existingRecognitions {
		if !listed[code] {
			result.MissingFromFile++
		}
	}
	// The source keeps both; the recognition counts, but the registration may need a look (spec 08 §3.4).
	for _, source := range sources {
		if label, recognized := recognizedCodes[curriculum.CourseBaseCode(strings.TrimSpace(source.CurriculumID))]; recognized && source.recognition == "" {
			result.Warnings = append(result.Warnings, fmt.Sprintf("Dòng %d: học phần %s đã có %s nhưng vẫn có lượt học %s/%s.", source.row, strings.TrimSpace(source.CurriculumID), strings.ToLower(label), strings.TrimSpace(source.YearStudy), strings.TrimSpace(source.TermID)))
		}
	}
	p := profile(student, false)
	sourceName := strings.Join(strings.Fields(sources[0].StudentName), " ")
	if p.Name != "" && sourceName != "" && !strings.EqualFold(p.Name, sourceName) {
		result.Warnings = append(result.Warnings, "Họ tên trong file "+sourceName+" khác hồ sơ hiện tại: "+p.Name+".")
	}
	if p.ProgramCode != "" && p.ProgramCode != result.StudyProgramCode {
		result.Warnings = append(result.Warnings, "StudyProgramID "+result.StudyProgramCode+" khác mã CTĐT trong hồ sơ: "+p.ProgramCode+"; đối chiếu kế hoạch dùng giá trị trong file.")
	}
	if _, err = q.PublishedAppliedScopeByCode(ctx, result.StudyProgramCode); errors.Is(err, pgx.ErrNoRows) {
		result.Warnings = append(result.Warnings, "StudyProgramID "+result.StudyProgramCode+" chưa khớp CTĐT áp dụng đã công bố; chưa đối chiếu được với kế hoạch.")
	} else if err != nil {
		return result, err
	}
	digest := sha256.New()
	// Encode prior rows as well as input: same counts are insufficient to detect stale previews.
	encoded, _ := json.Marshal(struct {
		Student              int64
		Name                 string
		Rows                 []courseRegistrationData
		Existing             []db.StudentCourseRegistration
		Recognitions         []courseRecognitionData
		ExistingRecognitions []db.StudentCourseRecognitionsRow
	}{student.ID, sourceName + "|" + p.Name, data, registrationRowsOf(existingRows), recognitions, recognitionRows})
	_, _ = digest.Write(encoded)
	result.PreviewToken = hex.EncodeToString(digest.Sum(nil))
	if !confirm {
		return result, nil
	}
	if token == "" || token != result.PreviewToken {
		result.NeedsConfirmation = true
		return result, nil
	}
	for _, row := range data {
		previous, exists := existing[row.StudyUnitID]
		if exists && storedCourseRegistration(previous) == row {
			continue
		}
		var credits pgtype.Numeric
		if err = credits.Scan(strconv.FormatFloat(row.Credits, 'f', -1, 64)); err != nil {
			return result, err
		}
		next, err := q.SaveCourseRegistration(ctx, db.SaveCourseRegistrationParams{StudentID: student.ID, AcademicYearID: row.AcademicYearID, AcademicTermID: row.AcademicTermID, StudentClassID: row.StudentClassID, StudyUnitID: row.StudyUnitID, ScheduleStudyUnitID: row.ScheduleStudyUnitID, CourseCode: row.CourseCode, CourseName: row.CourseName, Credits: credits, CurriculumGroupCode: row.CurriculumGroupCode, StudyProgramCode: row.StudyProgramCode, IsNonAccumulating: row.IsNonAccumulating, IsCivicActivity: row.IsCivicActivity, ResultStatus: row.ResultStatus, ImportedBy: actor})
		if err != nil {
			return result, err
		}
		var before []byte
		action := "import_create"
		if exists {
			before, _ = json.Marshal(previous)
			action = "import_update"
		}
		after, _ := json.Marshal(next)
		if err = q.RecordCourseRegistrationAudit(ctx, db.RecordCourseRegistrationAuditParams{EntityID: next.ID, Action: action, BeforeData: before, AfterData: after, AdminID: actor, RequestID: pgtype.Text{String: request, Valid: request != ""}}); err != nil {
			return result, err
		}
	}
	requestID := pgtype.Text{String: request, Valid: request != ""}
	for _, row := range recognitions {
		previous, exists := existingRecognitions[row.CourseCode]
		if exists && storedCourseRecognition(previous) == row {
			continue
		}
		params := db.SaveCourseRecognitionParams{StudentID: student.ID, Kind: row.Kind, AcademicYearID: pgtype.Int8{Int64: row.AcademicYearID, Valid: row.AcademicYearID != 0}, AcademicTermID: pgtype.Int8{Int64: row.AcademicTermID, Valid: row.AcademicTermID != 0}, CourseCode: row.CourseCode, CourseName: row.CourseName, CurriculumGroupCode: row.CurriculumGroupCode, StudyProgramCode: row.StudyProgramCode, IsNonAccumulating: row.IsNonAccumulating, LetterGrade: row.LetterGrade, ImportedBy: actor}
		for _, field := range []struct {
			target *pgtype.Numeric
			value  string
		}{{&params.Credits, strconv.FormatFloat(row.Credits, 'f', -1, 64)}, {&params.Score10, row.Score10}, {&params.Score4, row.Score4}} {
			if *field.target, err = numericParam(field.value); err != nil {
				return result, err
			}
		}
		next, err := q.SaveCourseRecognition(ctx, params)
		if err != nil {
			return result, err
		}
		if err = recordScoreAudit(ctx, q, "student_course_recognition", next.ID, exists, previous, next, actor, requestID); err != nil {
			return result, err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return result, err
	}
	result.Confirmed = true
	return result, nil
}

func registrationRowsOf(rows []db.StudentCourseRegistrationsRow) []db.StudentCourseRegistration {
	result := make([]db.StudentCourseRegistration, 0, len(rows))
	for _, row := range rows {
		result = append(result, row.StudentCourseRegistration)
	}
	return result
}

// Observed S10 rule, for example 22120CT1101 = 22 + 1 + 20CT1101; NO-01 keeps it unconfirmed.
func courseRegistrationUnitFollowsRule(unit, year, term, code string) bool {
	if len(year) < 4 || term == "" {
		return false
	}
	return unit == year[2:4]+term[len(term)-1:]+code
}

// CourseRegistration is one attempt. RecognitionKind is set only on a recognition standing in as a
// passed attempt (spec 08 §3.4); such a row has no ID, term ID or study unit.
type CourseRegistration struct {
	ID                  int64              `json:"id"`
	StudentID           string             `json:"student_id"`
	Name                string             `json:"name"`
	AcademicYearID      int64              `json:"academic_year_id"`
	AcademicTermID      int64              `json:"academic_term_id"`
	YearStudy           string             `json:"year_study"`
	TermCode            string             `json:"term_code"`
	ClassCode           string             `json:"class_code"`
	StudyUnitID         string             `json:"study_unit_id"`
	ScheduleStudyUnitID string             `json:"schedule_study_unit_id"`
	CourseCode          string             `json:"course_code"`
	CourseName          string             `json:"course_name"`
	Credits             float64            `json:"credits"`
	CurriculumGroupCode string             `json:"curriculum_group_code"`
	StudyProgramCode    string             `json:"study_program_code"`
	IsNonAccumulating   bool               `json:"is_non_accumulating"`
	IsCivicActivity     bool               `json:"is_civic_activity"`
	ResultStatus        string             `json:"result_status"`
	RecognitionKind     string             `json:"recognition_kind,omitempty"`
	CreatedAt           pgtype.Timestamptz `json:"created_at"`
	UpdatedAt           pgtype.Timestamptz `json:"updated_at"`
	ImportedBy          int16              `json:"imported_by"`
}

func courseRegistrationView(row db.StudentCourseRegistration, year, term, class string) CourseRegistration {
	return CourseRegistration{ID: row.ID, ClassCode: class, AcademicYearID: row.AcademicYearID, AcademicTermID: row.AcademicTermID, YearStudy: year, TermCode: term, StudyUnitID: row.StudyUnitID, ScheduleStudyUnitID: row.ScheduleStudyUnitID, CourseCode: row.CourseCode, CourseName: row.CourseName, Credits: registrationCredits(row.Credits), CurriculumGroupCode: row.CurriculumGroupCode, StudyProgramCode: row.StudyProgramCode, IsNonAccumulating: row.IsNonAccumulating, IsCivicActivity: row.IsCivicActivity, ResultStatus: row.ResultStatus, CreatedAt: row.CreatedAt, UpdatedAt: row.UpdatedAt, ImportedBy: row.ImportedBy}
}

func (s *Service) CourseRegistrationHistory(ctx context.Context, id int64, page, size int32) (ConductScoreHistoryPage, error) {
	result := ConductScoreHistoryPage{Items: []ConductScoreHistoryItem{}}
	offset, err := decisionOffset(page, size)
	if err != nil {
		return result, err
	}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	exists, err := q.CourseRegistrationExists(ctx, db.CourseRegistrationExistsParams{ID: id, ScopeAccountID: auth.ScopeAccountID(ctx)})
	if err != nil {
		return result, err
	}
	if !exists {
		return result, pgx.ErrNoRows
	}
	rows, err := q.CourseRegistrationHistory(ctx, db.CourseRegistrationHistoryParams{EntityID: id, Limit: size, Offset: offset})
	if err != nil {
		return result, err
	}
	count, err := q.CountCourseRegistrationHistory(ctx, id)
	if err != nil {
		return result, err
	}
	for _, r := range rows {
		result.Items = append(result.Items, ConductScoreHistoryItem{r.ID, r.Action, r.BeforeData, r.AfterData, r.AdminID, r.RequestID, r.OccurredAt})
	}
	result.Pagination = decisionPagination{page, size, count}
	return result, tx.Commit(ctx)
}
