package students

import (
	"context"
	"errors"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
)

// StudentVisible returns pgx.ErrNoRows when the student does not exist or is outside the
// advisor scope of the request (SPEC 13 §4.2, §4.5).
func (s *Service) StudentVisible(ctx context.Context, studentCode string) error {
	visible, err := s.q.StudentVisible(ctx, db.StudentVisibleParams{ScopeAccountID: auth.ScopeAccountID(ctx), StudentCode: studentCode})
	if err == nil && !visible {
		err = pgx.ErrNoRows
	}
	return err
}

// recordScope holds the classes an advisor may see records of, for every academic year; nil
// means every record. Analyses over a student's history still use every record and only filter
// what they list.
type recordScope map[int64]bool

func loadRecordScope(ctx context.Context, q *db.Queries) (recordScope, error) {
	scope := auth.ScopeAccountID(ctx)
	if !scope.Valid {
		return nil, nil
	}
	rows, err := q.AdvisorScopePairs(ctx, scope.Int16)
	if err != nil {
		return nil, err
	}
	result := recordScope{}
	for _, row := range rows {
		result[row.StudentClassID] = true
	}
	return result, nil
}

func (r recordScope) visible(row db.StudentCourseRegistration) bool {
	return r == nil || r[row.StudentClassID]
}

// visibleTerms keeps the registered terms with at least one visible registration.
func (r recordScope) visibleTerms(rows []db.StudentCourseRegistrationsRow) []RegisteredTerm {
	visible := []db.StudentCourseRegistrationsRow{}
	for _, row := range rows {
		if r.visible(row.StudentCourseRegistration) {
			visible = append(visible, row)
		}
	}
	return studentRegisteredTerms(visible)
}

var errTermOutOfScope = errors.New("term outside advisor scope")
