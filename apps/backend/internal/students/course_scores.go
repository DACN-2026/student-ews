package students

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// courseScoreSource reads the score and term summary fields of an S10 row; the registration
// fields are read by courseRegistrationSource. Values are kept as exported (spec 08).
type courseScoreSource struct {
	Score10           *string `json:"DiemTK_10"`
	Score4            *string `json:"DiemTK_4"`
	Letter            *string `json:"DiemTK_Chu"`
	TermGPA           *string `json:"TB_HK"`
	TermGPA4          *string `json:"TB_HK_4"`
	TermGPA10         *string `json:"TB_HK_10"`
	TermPassed        *string `json:"Dat_HK"`
	CumulativeGPA     *string `json:"TB_TL_HK"`
	CumulativeGPA4    *string `json:"TB_TL_HK_4"`
	CumulativeGPA10   *string `json:"TB_TL_HK_10"`
	CumulativePassed  *string `json:"Dat_TL_HK"`
	CumulativeStudied *string `json:"TongTC_DK_HK"`
	Classification    *string `json:"TenXepLoai"`
}

// Numbers are canonical decimal strings and "" is no value, so the stored forms compare with ==.
type courseScoreData struct {
	Score10     string `json:"score_10"`
	Score4      string `json:"score_4"`
	LetterGrade string `json:"letter_grade"`
}

type termResultData struct {
	AcademicYearID           int64  `json:"academic_year_id"`
	AcademicTermID           int64  `json:"academic_term_id"`
	StudentClassID           int64  `json:"student_class_id"`
	TermGPA4                 string `json:"term_gpa_4"`
	TermGPA10                string `json:"term_gpa_10"`
	TermPassedCredits        string `json:"term_passed_credits"`
	CumulativeGPA4           string `json:"cumulative_gpa_4"`
	CumulativeGPA10          string `json:"cumulative_gpa_10"`
	CumulativePassedCredits  string `json:"cumulative_passed_credits"`
	CumulativeStudiedCredits string `json:"cumulative_studied_credits"`
	Classification           string `json:"classification"`
}

const absentGrade = "VT"

func sourceText(value *string) string {
	if value == nil {
		return ""
	}
	return strings.TrimSpace(*value)
}

// sourceNumber reads an optional decimal between 0 and limit.
func sourceNumber(value *string, limit float64) (string, bool) {
	text := sourceText(value)
	if text == "" {
		return "", true
	}
	number, err := strconv.ParseFloat(text, 64)
	if err != nil || number < 0 || number > limit || math.IsNaN(number) {
		return "", false
	}
	return strconv.FormatFloat(number, 'f', -1, 64), true
}

func numericText(value pgtype.Numeric) string {
	if !value.Valid {
		return ""
	}
	number, err := value.Float64Value()
	if err != nil {
		return ""
	}
	return strconv.FormatFloat(number.Float64, 'f', -1, 64)
}

func numericParam(value string) (pgtype.Numeric, error) {
	var number pgtype.Numeric
	if value == "" {
		return number, nil
	}
	return number, number.Scan(value)
}

func numberValue(value string) *float64 {
	if value == "" {
		return nil
	}
	number, _ := strconv.ParseFloat(value, 64)
	return &number
}

func textParam(value string) pgtype.Text { return pgtype.Text{String: value, Valid: value != ""} }

func storedCourseScore(row db.StudentCourseScore) courseScoreData {
	return courseScoreData{numericText(row.Score10), numericText(row.Score4), row.LetterGrade.String}
}

func storedTermResult(row db.StudentTermResult) termResultData {
	return termResultData{row.AcademicYearID, row.AcademicTermID, row.StudentClassID, numericText(row.TermGpa4), numericText(row.TermGpa10), numericText(row.TermPassedCredits), numericText(row.CumulativeGpa4), numericText(row.CumulativeGpa10), numericText(row.CumulativePassedCredits), numericText(row.CumulativeStudiedCredits), row.Classification.String}
}

// parseCourseScore checks one row's score; VT is an absence, so it must not stand beside a number.
func parseCourseScore(source courseRegistrationSource, score courseScoreSource) (courseScoreData, error) {
	letter := sourceText(score.Letter)
	if strings.ContainsRune(letter, 0) || utf8.RuneCountInString(letter) > 10 {
		return courseScoreData{}, invalid("DiemTK_Chu quá dài hoặc không hợp lệ.")
	}
	absent := 0
	for _, value := range []string{sourceText(score.Score10), sourceText(score.Score4), letter} {
		if strings.EqualFold(value, absentGrade) {
			absent++
		}
	}
	data := courseScoreData{LetterGrade: absentGrade}
	switch absent {
	case 0:
		score10, ok10 := sourceNumber(score.Score10, 10)
		score4, ok4 := sourceNumber(score.Score4, 4)
		if !ok10 || !ok4 {
			return courseScoreData{}, invalid("DiemTK_10 phải là số 0–10 và DiemTK_4 phải là số 0–4.")
		}
		data = courseScoreData{score10, score4, letter}
	case 1, 2:
		return courseScoreData{}, invalid("DiemTK_10, DiemTK_4 và DiemTK_Chu phải cùng là VT.")
	}
	if strings.TrimSpace(source.NotScore) == "1" && data != (courseScoreData{}) {
		return courseScoreData{}, invalid("NotScore=1 nhưng dòng có điểm.")
	}
	return data, nil
}

// parseTermResult reads the term summary repeated on every row; TB_HK duplicates TB_HK_4 in S10.
func parseTermResult(score courseScoreSource) (termResultData, error) {
	var data termResultData
	for _, field := range []struct {
		target *string
		value  *string
		limit  float64
	}{
		{&data.TermGPA4, score.TermGPA4, 4}, {&data.TermGPA10, score.TermGPA10, 10}, {&data.TermPassedCredits, score.TermPassed, math.MaxFloat64},
		{&data.CumulativeGPA4, score.CumulativeGPA4, 4}, {&data.CumulativeGPA10, score.CumulativeGPA10, 10},
		{&data.CumulativePassedCredits, score.CumulativePassed, math.MaxFloat64}, {&data.CumulativeStudiedCredits, score.CumulativeStudied, math.MaxFloat64},
	} {
		value, ok := sourceNumber(field.value, field.limit)
		if !ok {
			return data, invalid("Số liệu tổng hợp học kỳ phải là số không âm; TB hệ 4 tối đa 4, hệ 10 tối đa 10.")
		}
		*field.target = value
	}
	termGPA, _ := sourceNumber(score.TermGPA, 4)
	cumulativeGPA, _ := sourceNumber(score.CumulativeGPA, 4)
	if termGPA != data.TermGPA4 || cumulativeGPA != data.CumulativeGPA4 {
		return data, invalid("TB_HK phải bằng TB_HK_4 và TB_TL_HK phải bằng TB_TL_HK_4.")
	}
	data.Classification = sourceText(score.Classification)
	if strings.ContainsRune(data.Classification, 0) || utf8.RuneCountInString(data.Classification) > 100 {
		return data, invalid("TenXepLoai quá dài hoặc không hợp lệ.")
	}
	return data, nil
}

type CourseScoreImportTerm struct {
	YearStudy      string   `json:"year_study"`
	TermCode       string   `json:"term_code"`
	Rows           int      `json:"rows"`
	Scored         int      `json:"scored"`
	Absent         int      `json:"absent"`
	TermGPA4       *float64 `json:"term_gpa_4"`
	CumulativeGPA4 *float64 `json:"cumulative_gpa_4"`
	Classification string   `json:"classification"`
}

type CourseScoreImportResult struct {
	StudentID         string                  `json:"student_id"`
	Total             int                     `json:"total"`
	Create            int                     `json:"create"`
	Update            int                     `json:"update"`
	Unchanged         int                     `json:"unchanged"`
	MissingFromFile   int                     `json:"missing_from_file"`
	TermsCreate       int                     `json:"terms_create"`
	TermsUpdate       int                     `json:"terms_update"`
	TermsUnchanged    int                     `json:"terms_unchanged"`
	Terms             []CourseScoreImportTerm `json:"terms"`
	Errors            []Issue                 `json:"errors"`
	PreviewToken      string                  `json:"preview_token"`
	NeedsConfirmation bool                    `json:"needs_confirmation"`
	Confirmed         bool                    `json:"confirmed"`
}

type courseScoreRow struct {
	RegistrationID int64           `json:"registration_id"`
	Score          courseScoreData `json:"score"`
}

// ImportCourseScores attaches scores to registrations imported earlier from the same file. A row
// whose outcome differs from its registration blocks the file, so scores never outrun registrations.
func (s *Service) ImportCourseScores(ctx context.Context, contents []byte, confirm bool, token, request string, actor int16) (CourseScoreImportResult, error) {
	result := CourseScoreImportResult{Terms: []CourseScoreImportTerm{}, Errors: []Issue{}}
	sources, issues, err := readCourseRegistrationFile(contents)
	if err != nil {
		return result, err
	}
	result.Total = len(sources) + len(issues)
	var seen map[string]bool
	result.StudentID, _, seen, result.Errors = checkSingleStudentFile(sources, issues)
	if len(result.Errors) > 0 {
		return result, nil
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	// Shared with registration imports: the checks below read registrations.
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
	registrationRows, err := q.StudentCourseRegistrations(ctx, student.ID)
	if err != nil {
		return result, err
	}
	registrations := map[string]db.StudentCourseRegistration{}
	for _, row := range registrationRows {
		registrations[row.StudentCourseRegistration.StudyUnitID] = row.StudentCourseRegistration
	}
	scoreRows, err := q.StudentCourseScores(ctx, db.StudentCourseScoresParams{StudentID: student.ID})
	if err != nil {
		return result, err
	}
	scores := map[int64]db.StudentCourseScore{}
	for _, row := range scoreRows {
		scores[row.RegistrationID] = row
	}
	termRows, err := q.StudentTermResults(ctx, db.StudentTermResultsParams{StudentID: student.ID})
	if err != nil {
		return result, err
	}
	termResults := map[int64]db.StudentTermResult{}
	for _, row := range termRows {
		termResults[row.AcademicTermID] = row
	}
	finalized, err := finalizedTerms(ctx, q)
	if err != nil {
		return result, err
	}
	// A file holds every term of the student; a finalized term must come back unchanged (SPEC 08 §6).
	closed := func(yearStudy, termCode string) string {
		return "Kỳ " + strings.TrimSpace(yearStudy) + "/" + strings.TrimSpace(termCode) + " đã chốt điểm và file khác dữ liệu đã lưu; cần mở lại kỳ trước khi nhập."
	}
	data := make([]courseScoreRow, 0, len(sources))
	terms := []termResultData{}
	termIndex := map[string]int{}
	for _, source := range sources {
		// Recognitions carry their score and are stored by the registration import.
		if source.recognition != "" {
			continue
		}
		unit := strings.TrimSpace(source.StudyUnitID)
		registration, registered := registrations[unit]
		if !registered {
			result.Errors = append(result.Errors, Issue{Row: source.row, Message: "StudyUnitID " + unit + " chưa có đăng ký; cần nhập đăng ký học phần của file này trước."})
			continue
		}
		if status, _ := courseRegistrationResult(source); status != registration.ResultStatus {
			result.Errors = append(result.Errors, Issue{Row: source.row, Message: "Kết quả " + status + " khác đăng ký đã lưu (" + registration.ResultStatus + "); cần nhập lại đăng ký học phần của file này trước."})
			continue
		}
		var fields courseScoreSource
		if json.Unmarshal(source.raw, &fields) != nil {
			result.Errors = append(result.Errors, Issue{Row: source.row, Message: "Trường điểm hoặc tổng hợp học kỳ sai kiểu."})
			continue
		}
		score, err := parseCourseScore(source, fields)
		if err == nil {
			var term termResultData
			if term, err = parseTermResult(fields); err == nil {
				term.AcademicYearID, term.AcademicTermID, term.StudentClassID = registration.AcademicYearID, registration.AcademicTermID, registration.StudentClassID
				key := strings.TrimSpace(source.YearStudy) + "/" + strings.TrimSpace(source.TermID)
				n, listed := termIndex[key]
				if !listed {
					n = len(terms)
					termIndex[key] = n
					terms = append(terms, term)
					result.Terms = append(result.Terms, CourseScoreImportTerm{YearStudy: strings.TrimSpace(source.YearStudy), TermCode: strings.TrimSpace(source.TermID), TermGPA4: numberValue(term.TermGPA4), CumulativeGPA4: numberValue(term.CumulativeGPA4), Classification: term.Classification})
				} else if terms[n] != term {
					err = invalid("Số liệu tổng hợp học kỳ khác các dòng trước của cùng kỳ.")
				}
				if err == nil {
					summary := &result.Terms[n]
					summary.Rows++
					if score.LetterGrade == absentGrade {
						summary.Absent++
					} else if score != (courseScoreData{}) {
						summary.Scored++
					}
				}
			}
		}
		if err != nil {
			result.Errors = append(result.Errors, Issue{Row: source.row, Message: strings.TrimPrefix(err.Error(), ErrInvalid.Error()+": ")})
			continue
		}
		before, exists := scores[registration.ID]
		if changed := !exists || storedCourseScore(before) != score; changed && finalized[registration.AcademicTermID] {
			result.Errors = append(result.Errors, Issue{Row: source.row, Message: closed(source.YearStudy, source.TermID)})
			continue
		}
		data = append(data, courseScoreRow{registration.ID, score})
		switch {
		case !exists:
			result.Create++
		case storedCourseScore(before) == score:
			result.Unchanged++
		default:
			result.Update++
		}
	}
	if len(result.Errors) > 0 {
		return result, nil
	}
	for i, term := range terms {
		before, exists := termResults[term.AcademicTermID]
		if changed := !exists || storedTermResult(before) != term; changed && finalized[term.AcademicTermID] {
			result.Errors = append(result.Errors, Issue{Row: 1, Message: closed(result.Terms[i].YearStudy, result.Terms[i].TermCode) + " (tổng hợp học kỳ)"})
			continue
		}
		switch {
		case !exists:
			result.TermsCreate++
		case storedTermResult(before) == term:
			result.TermsUnchanged++
		default:
			result.TermsUpdate++
		}
	}
	if len(result.Errors) > 0 {
		return result, nil
	}
	for unit, registration := range registrations {
		if _, scored := scores[registration.ID]; scored && !seen[unit] {
			result.MissingFromFile++
		}
	}
	digest := sha256.New()
	// Registrations are part of the state: the checks above depend on their results.
	encoded, _ := json.Marshal(struct {
		Student       int64
		Rows          []courseScoreRow
		Terms         []termResultData
		Registrations []db.StudentCourseRegistration
		Scores        []db.StudentCourseScore
		TermResults   []db.StudentTermResult
	}{student.ID, data, terms, registrationRowsOf(registrationRows), scoreRows, termRows})
	_, _ = digest.Write(encoded)
	result.PreviewToken = hex.EncodeToString(digest.Sum(nil))
	if !confirm {
		return result, nil
	}
	if token == "" || token != result.PreviewToken {
		result.NeedsConfirmation = true
		return result, nil
	}
	requestID := pgtype.Text{String: request, Valid: request != ""}
	for _, row := range data {
		previous, exists := scores[row.RegistrationID]
		if exists && storedCourseScore(previous) == row.Score {
			continue
		}
		score10, err := numericParam(row.Score.Score10)
		if err != nil {
			return result, err
		}
		score4, err := numericParam(row.Score.Score4)
		if err != nil {
			return result, err
		}
		next, err := q.SaveCourseScore(ctx, db.SaveCourseScoreParams{RegistrationID: row.RegistrationID, Score10: score10, Score4: score4, LetterGrade: textParam(row.Score.LetterGrade), ImportedBy: actor})
		if err != nil {
			return result, err
		}
		if err = recordScoreAudit(ctx, q, "student_course_score", next.RegistrationID, exists, previous, next, actor, requestID); err != nil {
			return result, err
		}
	}
	for _, term := range terms {
		previous, exists := termResults[term.AcademicTermID]
		if exists && storedTermResult(previous) == term {
			continue
		}
		params := db.SaveTermResultParams{StudentID: student.ID, AcademicYearID: term.AcademicYearID, AcademicTermID: term.AcademicTermID, StudentClassID: term.StudentClassID, Classification: textParam(term.Classification), ImportedBy: actor}
		for _, field := range []struct {
			target *pgtype.Numeric
			value  string
		}{
			{&params.TermGpa4, term.TermGPA4}, {&params.TermGpa10, term.TermGPA10}, {&params.TermPassedCredits, term.TermPassedCredits},
			{&params.CumulativeGpa4, term.CumulativeGPA4}, {&params.CumulativeGpa10, term.CumulativeGPA10},
			{&params.CumulativePassedCredits, term.CumulativePassedCredits}, {&params.CumulativeStudiedCredits, term.CumulativeStudiedCredits},
		} {
			if *field.target, err = numericParam(field.value); err != nil {
				return result, err
			}
		}
		next, err := q.SaveTermResult(ctx, params)
		if err != nil {
			return result, err
		}
		if err = recordScoreAudit(ctx, q, "student_term_result", next.ID, exists, previous, next, actor, requestID); err != nil {
			return result, err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return result, err
	}
	result.Confirmed = true
	return result, nil
}

func recordScoreAudit(ctx context.Context, q *db.Queries, entity string, id int64, exists bool, previous, next any, actor int16, request pgtype.Text) error {
	var before []byte
	action := "import_create"
	if exists {
		before, _ = json.Marshal(previous)
		action = "import_update"
	}
	after, _ := json.Marshal(next)
	return q.RecordScoreAudit(ctx, db.RecordScoreAuditParams{EntityType: entity, EntityID: id, Action: action, BeforeData: before, AfterData: after, AdminID: actor, RequestID: request})
}

// TermResult is a source term summary; nil values were empty in the source, not zero.
type TermResult struct {
	StudentID                string   `json:"student_id"`
	Name                     string   `json:"name"`
	AcademicYearID           int64    `json:"academic_year_id"`
	AcademicTermID           int64    `json:"academic_term_id"`
	YearStudy                string   `json:"year_study"`
	TermCode                 string   `json:"term_code"`
	ClassCode                string   `json:"class_code"`
	TermGPA4                 *float64 `json:"term_gpa_4"`
	TermGPA10                *float64 `json:"term_gpa_10"`
	TermPassedCredits        *float64 `json:"term_passed_credits"`
	CumulativeGPA4           *float64 `json:"cumulative_gpa_4"`
	CumulativeGPA10          *float64 `json:"cumulative_gpa_10"`
	CumulativePassedCredits  *float64 `json:"cumulative_passed_credits"`
	CumulativeStudiedCredits *float64 `json:"cumulative_studied_credits"`
	Classification           string   `json:"classification"`
}

func termResultView(row db.StudentTermResult, p Profile, year, term, class string) TermResult {
	data := storedTermResult(row)
	return TermResult{p.StudentID, p.Name, row.AcademicYearID, row.AcademicTermID, year, term, class, numberValue(data.TermGPA4), numberValue(data.TermGPA10), numberValue(data.TermPassedCredits), numberValue(data.CumulativeGPA4), numberValue(data.CumulativeGPA10), numberValue(data.CumulativePassedCredits), numberValue(data.CumulativeStudiedCredits), data.Classification}
}

type TermResultPage struct {
	Items      []TermResult       `json:"items"`
	Pagination decisionPagination `json:"pagination"`
}

func (s *Service) ListTermResults(ctx context.Context, params db.ListTermResultsParams, page int32) (TermResultPage, error) {
	params.ScopeAccountID = auth.ScopeAccountID(ctx)
	result := TermResultPage{Items: []TermResult{}}
	offset, err := decisionOffset(page, params.PageLimit)
	if err != nil {
		return result, err
	}
	params.PageOffset = offset
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	rows, err := q.ListTermResults(ctx, params)
	if err != nil {
		return result, err
	}
	count, err := q.CountTermResults(ctx, db.CountTermResultsParams{ScopeAccountID: params.ScopeAccountID, Search: params.Search, AcademicYearID: params.AcademicYearID, AcademicTermID: params.AcademicTermID, ClassCode: params.ClassCode})
	if err != nil {
		return result, err
	}
	for _, r := range rows {
		result.Items = append(result.Items, termResultView(r.StudentTermResult, profile(r.Student, false), r.YearStudy, r.TermCode, r.ClassCode))
	}
	result.Pagination = decisionPagination{page, params.PageLimit, count}
	return result, tx.Commit(ctx)
}

type CourseScore struct {
	CourseRegistration
	// ScoreImported is false until the score import has run for this attempt.
	ScoreImported bool     `json:"score_imported"`
	Score10       *float64 `json:"score_10"`
	Score4        *float64 `json:"score_4"`
	LetterGrade   string   `json:"letter_grade"`
	Attempt       int      `json:"attempt"`
	AttemptTotal  int      `json:"attempt_total"`
}

type StudentScoreTerm struct {
	AcademicTermID int64  `json:"academic_term_id"`
	YearStudy      string `json:"year_study"`
	TermCode       string `json:"term_code"`
	// ScoresFinalized is false while the term's scores are not finalized; Result is then the source
	// placeholder, shown as imported but not used elsewhere (SPEC 08 §6).
	ScoresFinalized bool          `json:"scores_finalized"`
	Result          *TermResult   `json:"result"`
	Courses         []CourseScore `json:"courses"`
}

type StudentCourseScores struct {
	StudentID    string              `json:"student_id"`
	Name         string              `json:"name"`
	ClassCode    string              `json:"class_code"`
	ProgramCode  string              `json:"program_code"`
	Recognitions []CourseRecognition `json:"recognitions"`
	Terms        []StudentScoreTerm  `json:"terms"`
}

// StudentCourseScores lists every registered term, newest first, with its scores where imported.
func (s *Service) StudentCourseScores(ctx context.Context, studentCode string) (StudentCourseScores, error) {
	result := StudentCourseScores{Recognitions: []CourseRecognition{}, Terms: []StudentScoreTerm{}}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	student, err := q.GetStudent(ctx, strings.TrimSpace(studentCode))
	if err != nil {
		return result, err
	}
	p := profile(student, false)
	result.StudentID, result.Name, result.ClassCode, result.ProgramCode = p.StudentID, p.Name, p.ClassCode, p.ProgramCode
	rows, err := q.StudentCourseRegistrations(ctx, student.ID)
	if err != nil {
		return result, err
	}
	scoreRows, err := q.StudentCourseScores(ctx, db.StudentCourseScoresParams{StudentID: student.ID, ScopeAccountID: auth.ScopeAccountID(ctx)})
	if err != nil {
		return result, err
	}
	finalized, err := finalizedTerms(ctx, q)
	if err != nil {
		return result, err
	}
	for n := range rows {
		awaitOpenResult(&rows[n].StudentCourseRegistration, finalized)
	}
	scores := map[int64]db.StudentCourseScore{}
	for _, row := range scoreRows {
		scores[row.RegistrationID] = row
	}
	termRows, err := q.StudentTermResults(ctx, db.StudentTermResultsParams{StudentID: student.ID, ScopeAccountID: auth.ScopeAccountID(ctx)})
	if err != nil {
		return result, err
	}
	termResults := map[int64]db.StudentTermResult{}
	for _, row := range termRows {
		termResults[row.AcademicTermID] = row
	}
	recognitionRows, err := q.StudentCourseRecognitions(ctx, db.StudentCourseRecognitionsParams{StudentID: student.ID, ScopeAccountID: auth.ScopeAccountID(ctx)})
	if err != nil {
		return result, err
	}
	for _, row := range recognitionRows {
		result.Recognitions = append(result.Recognitions, courseRecognitionView(row.StudentCourseRecognition, row.YearStudy, row.TermCode))
	}
	views := make([]CourseRegistration, 0, len(rows))
	for _, row := range rows {
		views = append(views, courseRegistrationView(row.StudentCourseRegistration, row.YearStudy, row.TermCode, row.ClassCode))
	}
	// A recognition counts as an earlier attempt, so a later registration reads as a repeat.
	attempts := courseAttempts(append(studentRecognitionAttempts(recognitionRows), views...))
	scope, err := loadRecordScope(ctx, q)
	if err != nil {
		return result, err
	}
	terms := scope.visibleTerms(rows)
	for n := len(terms) - 1; n >= 0; n-- {
		term := StudentScoreTerm{AcademicTermID: terms[n].AcademicTermID, YearStudy: terms[n].YearStudy, TermCode: terms[n].TermCode, ScoresFinalized: finalized[terms[n].AcademicTermID], Courses: []CourseScore{}}
		for _, view := range views {
			if view.AcademicTermID != term.AcademicTermID {
				continue
			}
			item := CourseScore{CourseRegistration: view}
			if score, imported := scores[view.ID]; imported {
				data := storedCourseScore(score)
				item.ScoreImported, item.Score10, item.Score4, item.LetterGrade = true, numberValue(data.Score10), numberValue(data.Score4), data.LetterGrade
			}
			if !view.IsCivicActivity {
				list := attempts[curriculum.CourseBaseCode(view.CourseCode)]
				for k, attempt := range list {
					if attempt.ID == view.ID {
						item.Attempt, item.AttemptTotal = k+1, len(list)
					}
				}
			}
			if term.Result == nil {
				if row, ok := termResults[term.AcademicTermID]; ok {
					summary := termResultView(row, p, term.YearStudy, term.TermCode, view.ClassCode)
					term.Result = &summary
				}
			}
			term.Courses = append(term.Courses, item)
		}
		result.Terms = append(result.Terms, term)
	}
	return result, tx.Commit(ctx)
}
