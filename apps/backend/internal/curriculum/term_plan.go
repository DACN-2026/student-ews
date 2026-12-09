package curriculum

import (
	"context"
	"errors"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

const (
	TermPlanFound     = "OK"
	TermPlanNoProgram = "NO_PROGRAM"
	TermPlanNoPlan    = "NO_PLAN"
)

// TermPlan is the published plan that applies to one program in one actual term.
type TermPlan struct {
	Status    string
	VersionID int64
	Code      string
	Document  Document
}

// PublishedTermPlan reads the plan of exactly the program's scope; a missing plan is NO_PLAN (SPEC 19).
func PublishedTermPlan(ctx context.Context, q *db.Queries, programCode string, termID int64) (TermPlan, error) {
	scope, err := q.PublishedAppliedScopeByCode(ctx, programCode)
	if errors.Is(err, pgx.ErrNoRows) {
		return TermPlan{Status: TermPlanNoProgram}, nil
	}
	if err != nil {
		return TermPlan{}, err
	}
	id, err := q.PublishedTermPlanID(ctx, db.PublishedTermPlanIDParams{AcademicTermID: pgtype.Int8{Int64: termID, Valid: true}, MajorID: scope.MajorID, CohortID: scope.CohortID, SpecializationID: scope.SpecializationID})
	if errors.Is(err, pgx.ErrNoRows) {
		return TermPlan{Status: TermPlanNoPlan}, nil
	}
	if err != nil {
		return TermPlan{}, err
	}
	v, d, err := load(ctx, q, id)
	if err != nil {
		return TermPlan{}, err
	}
	normalizePlan(&d)
	return TermPlan{Status: TermPlanFound, VersionID: v.ID, Code: v.Code, Document: d}, nil
}

// CourseBaseCode exposes the rule that a trailing D marks the deployed variant of the same course.
func CourseBaseCode(code string) string { return courseBaseCode(code) }

// PlanRegistrationCredits is the accumulating credit load a plan expects a student to register.
func PlanRegistrationCredits(d Document) float64 {
	var t Totals
	registrationTotals(d, &t)
	return t.ToRegister
}
