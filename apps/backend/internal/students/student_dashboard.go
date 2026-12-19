package students

import (
	"context"
	"encoding/json"
	"errors"
	"sort"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
)

// StudentDashboardTerm is one term of the student's series; nil values were not in the source.
type StudentDashboardTerm struct {
	AcademicTermID int64  `json:"academic_term_id"`
	YearStudy      string `json:"year_study"`
	TermCode       string `json:"term_code"`
	// ScoresFinalized is false while the term's scores are not finalized: scores and results stay empty.
	ScoresFinalized         bool     `json:"scores_finalized"`
	TermGPA4                *float64 `json:"term_gpa_4"`
	CumulativeGPA4          *float64 `json:"cumulative_gpa_4"`
	TermPassedCredits       *float64 `json:"term_passed_credits"`
	CumulativePassedCredits *float64 `json:"cumulative_passed_credits"`
	Classification          string   `json:"classification"`
	RegisteredCredits       *float64 `json:"registered_credits"`
	NotPassed               *int64   `json:"not_passed"`
	ConductScore            *float64 `json:"conduct_score"`
	ConductRank             string   `json:"conduct_rank"`
}

// StudentAttention is the student's row of the advisor dashboard at the term (SPEC 15 §4).
type StudentAttention struct {
	PlanStatus          string            `json:"plan_status"`
	CurriculumStatus    string            `json:"curriculum_status"`
	WarningLevel        *int16            `json:"warning_level"`
	WarningReviewStatus string            `json:"warning_review_status"`
	Reasons             []AttentionReason `json:"reasons"`
}

// StudentDashboardCurriculum is the stored framework result of the term it names.
type StudentDashboardCurriculum struct {
	CurriculumProgressSummary
	Blocks    []CurriculumBlock `json:"blocks"`
	YearStudy string            `json:"year_study"`
	TermCode  string            `json:"term_code"`
}

type StudentDashboardDecisions struct {
	Total            int64      `json:"total"`
	AcademicWarnings int64      `json:"academic_warnings"`
	Recent           []Decision `json:"recent"`
}

type StudentDashboardNotes struct {
	Total  int64 `json:"total"`
	Latest *Note `json:"latest"`
}

type StudentDashboardCount struct {
	Total int64 `json:"total"`
}

// StudentDashboard is the overview tab of the 360 profile (SPEC 21 §4): it only assembles the
// values of the other modules, nothing is recomputed.
type StudentDashboard struct {
	AcademicTermID int64  `json:"academic_term_id"`
	YearStudy      string `json:"year_study"`
	TermCode       string `json:"term_code"`
	// ScoresFinalized tells whether the scores of the term are finalized; LatestFinalizedTerm is where
	// they can be read otherwise (SPEC 08 §6).
	ScoresFinalized     bool                        `json:"scores_finalized"`
	LatestFinalizedTerm *TermRef                    `json:"latest_finalized_term"`
	Terms               []StudentDashboardTerm      `json:"terms"`
	Attention           *StudentAttention           `json:"attention"`
	AttentionNote       string                      `json:"attention_note"`
	Curriculum          *StudentDashboardCurriculum `json:"curriculum"`
	CurriculumNote      string                      `json:"curriculum_note"`
	NotPassed           []NotPassedCourse           `json:"not_passed"`
	RepeatedCourses     int                         `json:"repeated_courses"`
	Decisions           StudentDashboardDecisions   `json:"decisions"`
	Notes               StudentDashboardNotes       `json:"notes"`
	TuitionExemptions   StudentDashboardCount       `json:"tuition_exemptions"`
}

// StudentDashboard gathers one student's overview at a term (current term when 0).
func (s *Service) StudentDashboard(ctx context.Context, studentCode string, termID int64) (StudentDashboard, error) {
	result := StudentDashboard{Terms: []StudentDashboardTerm{}, NotPassed: []NotPassedCourse{}, Decisions: StudentDashboardDecisions{Recent: []Decision{}}}
	student, err := s.Get(ctx, studentCode)
	if err != nil {
		return result, err
	}
	if result.AcademicTermID, err = s.resolveDashboardTerm(ctx, termID); err != nil {
		return result, err
	}
	term, err := s.q.AcademicWarningTerm(ctx, result.AcademicTermID)
	if errors.Is(err, pgx.ErrNoRows) {
		return result, invalid("Không tìm thấy học kỳ.")
	}
	if err != nil {
		return result, err
	}
	result.YearStudy, result.TermCode, result.ScoresFinalized = term.YearCode, term.TermCode, term.ScoresFinalized
	if result.LatestFinalizedTerm, err = latestFinalizedTerm(ctx, s.q); err != nil {
		return result, err
	}

	if err = s.studentDashboardTerms(ctx, student.StudentID, &result); err != nil {
		return result, err
	}
	if err = s.studentAttention(ctx, student, &result); err != nil {
		return result, err
	}
	// The latest stored framework result up to the term (SPEC 11 §7).
	progress, err := s.latestCurriculumProgress(ctx, student.StudentID, result.YearStudy, result.TermCode)
	switch {
	case err != nil:
		return result, err
	case progress == nil:
		result.CurriculumNote = "Chưa chạy kiểm tra hoàn thành khung đến học kỳ này."
	default:
		result.Curriculum = &StudentDashboardCurriculum{progress.CurriculumProgressSummary, progress.Blocks, progress.YearStudy, progress.TermCode}
	}

	decisions, err := s.ListDecisions(ctx, db.ListStudentDecisionsParams{StudentCode: student.StudentID, PageLimit: 5}, 1)
	if err != nil {
		return result, err
	}
	result.Decisions = StudentDashboardDecisions{decisions.Pagination.TotalCount, decisions.Summary.AcademicWarningCount, decisions.Items}
	notes, err := s.ListNotes(ctx, student.StudentID, 1, 1)
	if err != nil {
		return result, err
	}
	result.Notes.Total = notes.Pagination.TotalCount
	if len(notes.Items) > 0 {
		result.Notes.Latest = &notes.Items[0]
	}
	exemptions, err := s.ListTuitionExemptions(ctx, db.ListTuitionExemptionsParams{StudentCode: student.StudentID, PageLimit: 1}, 1)
	if err != nil {
		return result, err
	}
	result.TuitionExemptions.Total = exemptions.Pagination.TotalCount
	return result, nil
}

// studentDashboardTerms merges the source term results, the registrations and the conduct scores
// of every term, oldest first.
func (s *Service) studentDashboardTerms(ctx context.Context, studentCode string, result *StudentDashboard) error {
	scores, err := s.StudentCourseScores(ctx, studentCode)
	if err != nil {
		return err
	}
	registrations, err := s.CourseRegistrationTerms(ctx, studentCode)
	if err != nil {
		return err
	}
	conduct, err := s.ListConductScores(ctx, db.ListConductScoresParams{StudentCode: studentCode, PageLimit: 100}, 1)
	if err != nil {
		return err
	}
	terms := map[int64]*StudentDashboardTerm{}
	termOf := func(id int64, year, code string) *StudentDashboardTerm {
		if terms[id] == nil {
			terms[id] = &StudentDashboardTerm{AcademicTermID: id, YearStudy: year, TermCode: code}
		}
		return terms[id]
	}
	finalized := map[int64]bool{}
	for _, item := range scores.Terms {
		term := termOf(item.AcademicTermID, item.YearStudy, item.TermCode)
		term.ScoresFinalized, finalized[item.AcademicTermID] = item.ScoresFinalized, item.ScoresFinalized
		if r := item.Result; r != nil && item.ScoresFinalized {
			term.TermGPA4, term.CumulativeGPA4, term.TermPassedCredits, term.CumulativePassedCredits, term.Classification = r.TermGPA4, r.CumulativeGPA4, r.TermPassedCredits, r.CumulativePassedCredits, r.Classification
		}
	}
	for _, item := range registrations.Terms {
		term := termOf(item.AcademicTermID, item.YearStudy, item.TermCode)
		credits, notPassed := item.AccumulatingCredits, item.NotPassed
		term.RegisteredCredits = &credits
		if finalized[item.AcademicTermID] {
			term.NotPassed = &notPassed
		}
	}
	for _, item := range conduct.Items {
		var source struct {
			LastScore *json.Number `json:"LastScore"`
		}
		if json.Unmarshal(item.SourceData, &source) == nil && source.LastScore != nil {
			if score, err := source.LastScore.Float64(); err == nil {
				// A record without a score says nothing about the term, so it opens none.
				term := termOf(item.AcademicTermID, item.YearStudy, item.TermID)
				term.ConductScore, term.ConductRank = &score, conductRank(score)
			}
		}
	}
	for _, term := range terms {
		result.Terms = append(result.Terms, *term)
	}
	sort.Slice(result.Terms, func(a, b int) bool {
		x, y := result.Terms[a], result.Terms[b]
		if x.YearStudy != y.YearStudy {
			return x.YearStudy < y.YearStudy
		}
		return x.TermCode < y.TermCode
	})
	result.NotPassed, result.RepeatedCourses = registrations.NotPassed, registrations.RepeatedCourses
	return nil
}

// studentAttention takes the student's row of the advisor dashboard, so both always agree; only
// active students of a class are evaluated there (SPEC 15 §4.1).
func (s *Service) studentAttention(ctx context.Context, student Profile, result *StudentDashboard) error {
	if !student.StudentClassID.Valid {
		result.AttentionNote = "Sinh viên chưa liên kết lớp."
		return nil
	}
	if !student.IsInClass {
		result.AttentionNote = "Sinh viên không còn trong lớp."
		return nil
	}
	class, err := s.ClassDashboard(ctx, ClassDashboardParams{StudentClassID: student.StudentClassID.Int64, AcademicTermID: result.AcademicTermID})
	if err != nil {
		return err
	}
	for _, item := range class.Students {
		if item.StudentID == student.StudentID {
			result.Attention = &StudentAttention{item.PlanStatus, item.CurriculumStatus, item.WarningLevel, item.WarningReview, item.Reasons}
			return nil
		}
	}
	result.AttentionNote = "Sinh viên không thuộc nhóm hiện còn học của lớp."
	return nil
}
