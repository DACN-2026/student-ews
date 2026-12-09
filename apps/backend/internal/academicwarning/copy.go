package academicwarning

import (
	"context"
	"encoding/json"
	"errors"
	"slices"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
)

// CopyCriteria are the criteria an early run may copy from the stored results of an earlier
// finalized term: those on the term's scores, and outstanding credits (SPEC 09 §5.1).
var CopyCriteria = []string{TermFailedCreditRatio, OutstandingFailedCredits, TermGPA, CumulativeGPAByYear}

// CopiedFrom links a copied criterion to the stored result it came from. AssessmentID and RunID are
// nil when the student had no result in the source term.
type CopiedFrom struct {
	AcademicTermID int64  `json:"academic_term_id"`
	YearCode       string `json:"year_code"`
	TermCode       string `json:"term_code"`
	AssessmentID   *int64 `json:"assessment_id"`
	RunID          *int64 `json:"run_id"`
}

// CopyRequest asks a run to copy criteria from a source term; nothing is copied when both are empty.
type CopyRequest struct {
	SourceTermID int64    `json:"copy_source_term_id"`
	Criteria     []string `json:"copied_criteria"`
}

// RunCopySource is the source term of a run and the criteria it copied.
type RunCopySource struct {
	AcademicTermID int64    `json:"academic_term_id"`
	AcademicYearID int64    `json:"academic_year_id"`
	YearCode       string   `json:"year_code"`
	TermCode       string   `json:"term_code"`
	Criteria       []string `json:"criteria"`
}

// CopySourceTerm is a term an early run may copy from, with its count of stored results.
type CopySourceTerm struct {
	AcademicTermID int64  `json:"academic_term_id"`
	AcademicYearID int64  `json:"academic_year_id"`
	YearCode       string `json:"year_code"`
	TermCode       string `json:"term_code"`
	StudentCount   int64  `json:"student_count"`
}

type sourceResult struct {
	assessmentID, runID int64
	evidence            []Evidence
}

type copySource struct {
	term     db.AcademicWarningTermRow
	criteria []string
	results  map[int64]sourceResult
}

func copySourceTerms(ctx context.Context, q *db.Queries, termID int64) ([]CopySourceTerm, error) {
	rows, err := q.AcademicWarningCopySources(ctx, termID)
	if err != nil {
		return nil, err
	}
	result := []CopySourceTerm{}
	for _, r := range rows {
		result = append(result, CopySourceTerm{r.AcademicTermID, r.AcademicYearID, r.YearCode, r.TermCode, r.StudentCount})
	}
	return result, nil
}

// loadSourceResults checks that a source term is before the target, finalized and evaluated on its
// finalized scores, and reads its stored results by student.
func loadSourceResults(ctx context.Context, q *db.Queries, target db.AcademicWarningTermRow, sourceID int64) (db.AcademicWarningTermRow, map[int64]sourceResult, error) {
	if target.ScoresFinalized {
		return db.AcademicWarningTermRow{}, nil, invalid("Học kỳ đã chốt điểm: các tiêu chí được đánh giá trên dữ liệu của kỳ, không chép từ kỳ khác.")
	}
	if sourceID < 1 {
		return db.AcademicWarningTermRow{}, nil, invalid("Kỳ nguồn không hợp lệ.")
	}
	source, err := q.AcademicWarningTerm(ctx, sourceID)
	if errors.Is(err, pgx.ErrNoRows) {
		return source, nil, invalid("Không tìm thấy kỳ nguồn.")
	} else if err != nil {
		return source, nil, err
	}
	switch {
	case source.YearCode > target.YearCode || source.YearCode == target.YearCode && source.TermCode >= target.TermCode:
		return source, nil, invalid("Kỳ nguồn phải trước học kỳ đánh giá.")
	case !source.ScoresFinalized:
		return source, nil, invalid("Kỳ nguồn chưa chốt điểm.")
	}
	rows, err := q.AcademicWarningSourceAssessments(ctx, sourceID)
	if err != nil {
		return source, nil, err
	}
	if len(rows) == 0 {
		return source, nil, invalid("Kỳ nguồn " + source.TermCode + " " + source.YearCode + " chưa có kết quả đánh giá sau chốt điểm; chạy đánh giá kỳ nguồn trước.")
	}
	results := map[int64]sourceResult{}
	for _, r := range rows {
		s := sourceResult{assessmentID: r.ID, runID: r.RunID}
		if err = json.Unmarshal(r.Evidence, &s.evidence); err != nil {
			return source, nil, err
		}
		results[r.StudentID] = s
	}
	return source, results, nil
}

// loadCopySource validates a copy request against the target term and the run's criteria, and reads
// the source results. It returns nil when nothing is copied.
func loadCopySource(ctx context.Context, q *db.Queries, target db.AcademicWarningTermRow, config Config, req CopyRequest) (*copySource, error) {
	switch {
	case req.SourceTermID == 0 && len(req.Criteria) == 0:
		return nil, nil
	case req.SourceTermID == 0:
		return nil, invalid("Cần chọn kỳ nguồn để chép tiêu chí.")
	case len(req.Criteria) == 0:
		return nil, invalid("Cần chọn ít nhất một tiêu chí để chép từ kỳ nguồn.")
	}
	for _, t := range req.Criteria {
		if !slices.Contains(CopyCriteria, t) {
			return nil, invalid("Chỉ chép được TC không đạt trong kỳ, TC nợ đọng, TB học kỳ và TB tích lũy theo trình độ năm.")
		}
		enabled := slices.ContainsFunc(config.Criteria, func(c Criterion) bool { return c.Type == t && c.IsEnabled })
		if !enabled {
			name, _ := criterionType(t)
			return nil, invalid("Tiêu chí " + name.Name + " không được bật trong bộ tiêu chí đã chọn.")
		}
	}
	source, results, err := loadSourceResults(ctx, q, target, req.SourceTermID)
	if err != nil {
		return nil, err
	}
	// Criteria are kept in catalog order, once each.
	criteria := []string{}
	for _, t := range CopyCriteria {
		if slices.Contains(req.Criteria, t) {
			criteria = append(criteria, t)
		}
	}
	return &copySource{source, criteria, results}, nil
}

func (c *copySource) runSource() *RunCopySource {
	if c == nil {
		return nil
	}
	return &RunCopySource{c.term.ID, c.term.AcademicYearID, c.term.YearCode, c.term.TermCode, c.criteria}
}

// evidence copies the stored evidence of a student's source result for each copied criterion, as it
// was evaluated by the source run, linked to that result.
func (c *copySource) evidence(student int64) map[string]Evidence {
	if c == nil {
		return nil
	}
	label := c.term.TermCode + " " + c.term.YearCode
	r, found := c.results[student]
	result := map[string]Evidence{}
	for _, t := range c.criteria {
		from := CopiedFrom{AcademicTermID: c.term.ID, YearCode: c.term.YearCode, TermCode: c.term.TermCode}
		if !found {
			result[t] = Evidence{Status: StatusNoData, Detail: "Không có kết quả đánh giá sau chốt điểm ở kỳ " + label + ".", CopiedFrom: &from}
			continue
		}
		from.AssessmentID, from.RunID = &r.assessmentID, &r.runID
		i := slices.IndexFunc(r.evidence, func(e Evidence) bool { return e.Type == t })
		if i < 0 {
			result[t] = Evidence{Status: StatusNoData, Detail: "Kỳ " + label + " không đánh giá tiêu chí này.", CopiedFrom: &from}
			continue
		}
		e := r.evidence[i]
		e.CopiedFrom = &from
		result[t] = e
	}
	return result
}
