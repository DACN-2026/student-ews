package academicwarning

import (
	"context"
	"slices"
	"strings"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
)

func knownConductCriterion(t string) bool {
	return slices.ContainsFunc(ConductCriterionTypes, func(c CriterionType) bool { return c.Type == t })
}

// ListResults lists the stored conduct results of a term, within the advisor scope, with the filters
// and order of the academic list.
func (s *ConductService) ListResults(ctx context.Context, termID int64, f ResultFilter) (ResultPage, error) {
	page := ResultPage{Items: []ResultItem{}}
	query, err := checkResultFilter(termID, f, knownConductCriterion)
	if err != nil {
		return page, err
	}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return page, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	scope, search, classCode := auth.ScopeAccountID(ctx), strings.TrimSpace(f.Search), strings.TrimSpace(f.ClassCode)
	rows, err := q.ListConductWarningAssessments(ctx, db.ListConductWarningAssessmentsParams{ScopeAccountID: scope, AcademicTermID: termID, Level: query.level, ReviewStatus: f.ReviewStatus, CriterionType: query.criterion, CriterionLevel: query.criterionLevel, ClassCode: classCode, Search: search, PageLimit: f.PageSize, PageOffset: query.offset})
	if err != nil {
		return page, err
	}
	total, err := q.CountConductWarningAssessments(ctx, db.CountConductWarningAssessmentsParams{ScopeAccountID: scope, AcademicTermID: termID, Level: query.level, ReviewStatus: f.ReviewStatus, CriterionType: query.criterion, CriterionLevel: query.criterionLevel, ClassCode: classCode, Search: search})
	if err != nil {
		return page, err
	}
	counts, err := q.ConductWarningLevelCounts(ctx, db.ConductWarningLevelCountsParams{ScopeAccountID: scope, AcademicTermID: termID, ClassCode: classCode})
	if err != nil {
		return page, err
	}
	for _, c := range counts {
		if c.Level < 0 {
			page.Unleveled = c.Students
		} else {
			page.LevelCounts[c.Level] = c.Students
		}
	}
	for _, row := range rows {
		// The same item as an academic result: its scores are always final and there is no official
		// warning decision for conduct.
		a := row.ConductWarningAssessment
		page.Items = append(page.Items, resultItem(db.AcademicWarningAssessment{ID: a.ID, RunID: a.RunID, Level: a.Level, Score: a.Score, AtRiskCount: a.AtRiskCount, Evidence: a.Evidence, ReviewStatus: a.ReviewStatus, ReviewNote: a.ReviewNote, ReviewedAt: a.ReviewedAt, UpdatedAt: a.UpdatedAt}, row.StudentCode, row.StudentName, row.ClassCode, true))
	}
	page.Pagination.Page, page.Pagination.PageSize, page.Pagination.TotalCount = f.Page, f.PageSize, total
	return page, tx.Commit(ctx)
}

// ReviewResult records that a conduct result was confirmed or dismissed, with a note. It never
// touches the scores.
func (s *ConductService) ReviewResult(ctx context.Context, id int64, status, note, request string, actor int16) (Review, error) {
	note, err := checkReview(id, status, note)
	if err != nil {
		return Review{}, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Review{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	before, err := q.LockConductWarningAssessment(ctx, db.LockConductWarningAssessmentParams{ID: id, ScopeAccountID: auth.ScopeAccountID(ctx)})
	if err != nil {
		return Review{}, err
	}
	previous := Review{ID: before.ID, ReviewStatus: before.ReviewStatus, ReviewNote: before.ReviewNote, ReviewedAt: before.ReviewedAt}
	if before.ReviewStatus == status && before.ReviewNote == note {
		return previous, nil
	}
	row, err := q.ReviewConductWarningAssessment(ctx, db.ReviewConductWarningAssessmentParams{ID: id, ReviewStatus: status, ReviewNote: note})
	if err != nil {
		return Review{}, err
	}
	result := Review{ID: row.ID, ReviewStatus: row.ReviewStatus, ReviewNote: row.ReviewNote, ReviewedAt: row.ReviewedAt}
	if err = recordAudit(ctx, q, "conduct_warning_assessment", id, "review", &previous, result, request, actor); err != nil {
		return Review{}, err
	}
	return result, tx.Commit(ctx)
}
