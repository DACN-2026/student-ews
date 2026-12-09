package students

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// TermScoreCheck is what a term still lacks before its scores are finalized (SPEC 08 §6).
type TermScoreCheck struct {
	RegisteredStudents int64 `json:"registered_students"`
	// PendingStudents still have an accumulating attempt awaiting a score.
	PendingStudents   int64 `json:"pending_students"`
	TermResults       int64 `json:"term_results"`
	ZeroGPAStudents   int64 `json:"zero_gpa_students"`
	WithoutTermResult int64 `json:"without_term_result"`
}

// TermRef names a term.
type TermRef struct {
	AcademicTermID int64  `json:"academic_term_id"`
	AcademicYearID int64  `json:"academic_year_id"`
	YearStudy      string `json:"year_study"`
	TermCode       string `json:"term_code"`
}

// TermScoreStatus tells whether the scores of a term are finalized, by whom, and what is missing.
type TermScoreStatus struct {
	TermRef
	IsCurrent   bool               `json:"is_current"`
	Finalized   bool               `json:"finalized"`
	FinalizedAt pgtype.Timestamptz `json:"finalized_at"`
	// FinalizedBy is empty for terms finalized by the migration.
	FinalizedBy string `json:"finalized_by"`
	// Check counts the whole faculty, so it is nil for an account limited to its classes.
	Check *TermScoreCheck `json:"check"`
	// LatestFinalized is the latest finalized term, where scores can be read; nil when none is.
	LatestFinalized *TermRef `json:"latest_finalized"`
}

func (s *Service) TermScoreStatus(ctx context.Context, termID int64) (TermScoreStatus, error) {
	result, err := termScoreStatus(ctx, s.q, termID)
	if auth.ScopeAccountID(ctx).Valid {
		result.Check = nil
	}
	return result, err
}

func termScoreStatus(ctx context.Context, q *db.Queries, termID int64) (TermScoreStatus, error) {
	result := TermScoreStatus{}
	row, err := q.TermScoreFinalization(ctx, termID)
	if err != nil {
		return result, err
	}
	result.TermRef = TermRef{row.ID, row.AcademicYearID, row.YearCode, row.TermCode}
	result.IsCurrent, result.Finalized, result.FinalizedAt, result.FinalizedBy = row.IsCurrent, row.ScoresFinalizedAt.Valid, row.ScoresFinalizedAt, row.FinalizedByName
	check, err := q.TermScoreFinalizationCheck(ctx, termID)
	if err != nil {
		return result, err
	}
	result.Check = &TermScoreCheck{check.RegisteredStudents, check.PendingStudents, check.TermResults, check.ZeroGpaStudents, check.WithoutTermResult}
	result.LatestFinalized, err = latestFinalizedTerm(ctx, q)
	return result, err
}

func latestFinalizedTerm(ctx context.Context, q *db.Queries) (*TermRef, error) {
	latest, err := q.LatestFinalizedTerm(ctx)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &TermRef{latest.ID, latest.AcademicYearID, latest.YearCode, latest.TermCode}, nil
}

// SetTermScoresFinalized finalizes the scores of a term, or reopens them, with history. Staff
// confirm a finalization even when students still await scores; the check shows how many.
func (s *Service) SetTermScoresFinalized(ctx context.Context, termID int64, finalize bool, request string, actor int16) (TermScoreStatus, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return TermScoreStatus{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	before, err := q.LockTermScoreFinalization(ctx, termID)
	if err != nil {
		return TermScoreStatus{}, err
	}
	switch {
	case finalize && before.ScoresFinalizedAt.Valid:
		return TermScoreStatus{}, invalid("Học kỳ đã chốt điểm.")
	case !finalize && !before.ScoresFinalizedAt.Valid:
		return TermScoreStatus{}, invalid("Học kỳ chưa chốt điểm.")
	}
	action := "finalize"
	var after any
	if finalize {
		after, err = q.FinalizeTermScores(ctx, db.FinalizeTermScoresParams{ID: termID, Actor: pgtype.Int2{Int16: actor, Valid: true}})
	} else {
		action = "reopen"
		after, err = q.ReopenTermScores(ctx, termID)
	}
	if err != nil {
		return TermScoreStatus{}, err
	}
	b, _ := json.Marshal(before)
	a, _ := json.Marshal(after)
	if err = q.RecordTermScoreAudit(ctx, db.RecordTermScoreAuditParams{EntityID: termID, Action: action, BeforeData: b, AfterData: a, AdminID: actor, RequestID: pgtype.Text{String: request, Valid: request != ""}}); err != nil {
		return TermScoreStatus{}, err
	}
	result, err := termScoreStatus(ctx, q, termID)
	if err != nil {
		return result, err
	}
	return result, tx.Commit(ctx)
}

// finalizedTerms lists the terms whose scores are finalized; imports may not change them.
func finalizedTerms(ctx context.Context, q *db.Queries) (map[int64]bool, error) {
	ids, err := q.FinalizedTermIDs(ctx)
	result := map[int64]bool{}
	for _, id := range ids {
		result[id] = true
	}
	return result, err
}
