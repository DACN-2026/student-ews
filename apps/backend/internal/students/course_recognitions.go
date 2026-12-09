package students

import (
	"context"
	"encoding/json"
	"strings"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5/pgtype"
)

// Recognition kinds (spec 08 §3.4): rows the source credits without a study unit.
const (
	RecognitionTransfer   = "TRANSFER"
	RecognitionExempt     = "EXEMPT"
	RecognitionRecognized = "RECOGNIZED"
)

const exemptGrade = "M"

var recognitionLabels = map[string]string{RecognitionTransfer: "Chuyển điểm", RecognitionExempt: "Miễn", RecognitionRecognized: "Công nhận điểm"}

type courseRecognitionSource struct {
	Transfer *string `json:"DiemChuyenMien"`
	Score10  *string `json:"DiemTK_10"`
	Score4   *string `json:"DiemTK_4"`
	Letter   *string `json:"DiemTK_Chu"`
}

// courseRecognitionData is the comparable stored form of one recognition; year and term IDs are
// resolved by the import, the codes come from the row.
type courseRecognitionData struct {
	Kind                string  `json:"kind"`
	AcademicYearID      int64   `json:"academic_year_id"`
	AcademicTermID      int64   `json:"academic_term_id"`
	CourseCode          string  `json:"course_code"`
	CourseName          string  `json:"course_name"`
	Credits             float64 `json:"credits"`
	CurriculumGroupCode string  `json:"curriculum_group_code"`
	StudyProgramCode    string  `json:"study_program_code"`
	IsNonAccumulating   bool    `json:"is_non_accumulating"`
	Score10             string  `json:"score_10"`
	Score4              string  `json:"score_4"`
	LetterGrade         string  `json:"letter_grade"`
}

func storedCourseRecognition(row db.StudentCourseRecognition) courseRecognitionData {
	return courseRecognitionData{row.Kind, row.AcademicYearID.Int64, row.AcademicTermID.Int64, row.CourseCode, row.CourseName, registrationCredits(row.Credits), row.CurriculumGroupCode, row.StudyProgramCode, row.IsNonAccumulating, numericText(row.Score10), numericText(row.Score4), row.LetterGrade}
}

// parseCourseRecognition reads a row without StudyUnitID. R and M rows sit outside any term; a row
// without a flag must sit in a term. Every kind is passed by the source, M without a score.
func parseCourseRecognition(source courseRegistrationSource) (string, courseScoreData, error) {
	var fields courseRecognitionSource
	if json.Unmarshal(source.raw, &fields) != nil {
		return "", courseScoreData{}, invalid("Trường điểm hoặc DiemChuyenMien sai kiểu.")
	}
	inTerm := strings.TrimSpace(source.YearStudy) != ""
	var kind string
	switch flag := strings.ToUpper(sourceText(fields.Transfer)); {
	case flag == "R" && !inTerm:
		kind = RecognitionTransfer
	case flag == exemptGrade && !inTerm:
		kind = RecognitionExempt
	case flag == "" && inTerm:
		kind = RecognitionRecognized
	case flag == "R" || flag == exemptGrade:
		return "", courseScoreData{}, invalid("Dòng miễn/chuyển điểm (DiemChuyenMien=" + flag + ") không được có năm học/học kỳ.")
	case flag == "":
		return "", courseScoreData{}, invalid("Dòng không có StudyUnitID phải là miễn/chuyển điểm (DiemChuyenMien R hoặc M) hoặc có năm học/học kỳ.")
	default:
		return "", courseScoreData{}, invalid("DiemChuyenMien chỉ nhận R, M hoặc rỗng.")
	}
	if !strings.EqualFold(strings.TrimSpace(source.IsPass), "x") || strings.TrimSpace(source.NotScore) != "0" {
		return "", courseScoreData{}, invalid(recognitionLabels[kind] + " phải có IsPass=x và NotScore=0.")
	}
	letter := sourceText(fields.Letter)
	if kind == RecognitionExempt {
		if !strings.EqualFold(letter, exemptGrade) || sourceText(fields.Score10) != "" || sourceText(fields.Score4) != "" {
			return "", courseScoreData{}, invalid("Dòng miễn phải có DiemTK_Chu=M và để trống DiemTK_10, DiemTK_4.")
		}
		return kind, courseScoreData{LetterGrade: exemptGrade}, nil
	}
	score10, ok10 := sourceNumber(fields.Score10, 10)
	score4, ok4 := sourceNumber(fields.Score4, 4)
	upper := strings.ToUpper(letter)
	if !ok10 || !ok4 || score10 == "" || score4 == "" || letter == "" || upper == absentGrade || upper == exemptGrade || len(letter) > 10 {
		return "", courseScoreData{}, invalid(recognitionLabels[kind] + " phải có DiemTK_10 (0–10), DiemTK_4 (0–4) và DiemTK_Chu.")
	}
	return kind, courseScoreData{score10, score4, letter}, nil
}

// CourseRecognition is a course credited without a study unit; YearStudy and TermCode are empty
// unless Kind is RECOGNIZED.
type CourseRecognition struct {
	ID                  int64              `json:"id"`
	Kind                string             `json:"kind"`
	YearStudy           string             `json:"year_study"`
	TermCode            string             `json:"term_code"`
	CourseCode          string             `json:"course_code"`
	CourseName          string             `json:"course_name"`
	Credits             float64            `json:"credits"`
	CurriculumGroupCode string             `json:"curriculum_group_code"`
	StudyProgramCode    string             `json:"study_program_code"`
	IsNonAccumulating   bool               `json:"is_non_accumulating"`
	Score10             *float64           `json:"score_10"`
	Score4              *float64           `json:"score_4"`
	LetterGrade         string             `json:"letter_grade"`
	UpdatedAt           pgtype.Timestamptz `json:"updated_at"`
}

func courseRecognitionView(row db.StudentCourseRecognition, year, term string) CourseRecognition {
	data := storedCourseRecognition(row)
	return CourseRecognition{row.ID, row.Kind, year, term, row.CourseCode, row.CourseName, data.Credits, row.CurriculumGroupCode, row.StudyProgramCode, row.IsNonAccumulating, numberValue(data.Score10), numberValue(data.Score4), row.LetterGrade, row.UpdatedAt}
}

// recognitionAttempt stands a recognition among a student's attempts as a passed one, so that
// progress and debt checks see the course as done. It has no term ID, so it never belongs to a
// registered term. Callers put recognitions before registrations, oldest term first.
func recognitionAttempt(row db.StudentCourseRecognition, year, term string) CourseRegistration {
	return CourseRegistration{CourseCode: row.CourseCode, CourseName: row.CourseName, Credits: registrationCredits(row.Credits), CurriculumGroupCode: row.CurriculumGroupCode, StudyProgramCode: row.StudyProgramCode, IsNonAccumulating: row.IsNonAccumulating, ResultStatus: ResultPassed, YearStudy: year, TermCode: term, RecognitionKind: row.Kind}
}

func studentRecognitionAttempts(rows []db.StudentCourseRecognitionsRow) []CourseRegistration {
	result := make([]CourseRegistration, 0, len(rows))
	for _, row := range rows {
		result = append(result, recognitionAttempt(row.StudentCourseRecognition, row.YearStudy, row.TermCode))
	}
	return result
}

// loadRecognitionAttempts reads one student's recognitions within the caller's scope.
func loadRecognitionAttempts(ctx context.Context, q *db.Queries, studentID int64) ([]CourseRegistration, error) {
	rows, err := q.StudentCourseRecognitions(ctx, db.StudentCourseRecognitionsParams{StudentID: studentID, ScopeAccountID: auth.ScopeAccountID(ctx)})
	if err != nil {
		return nil, err
	}
	return studentRecognitionAttempts(rows), nil
}

// recognitionAttemptsByStudent groups the recognitions of a class or cohort by student ID.
func recognitionAttemptsByStudent(rows []db.CourseRecognitionsForCurriculumProgressRow) map[int64][]CourseRegistration {
	result := map[int64][]CourseRegistration{}
	for _, row := range rows {
		r := row.StudentCourseRecognition
		result[r.StudentID] = append(result[r.StudentID], recognitionAttempt(r, row.YearStudy, row.TermCode))
	}
	return result
}

// attemptTermLabel names the term of an attempt; a transfer or exemption has none.
func attemptTermLabel(row CourseRegistration) string {
	if row.YearStudy == "" && row.RecognitionKind != "" {
		return recognitionLabels[row.RecognitionKind]
	}
	return row.YearStudy + "/" + row.TermCode
}
