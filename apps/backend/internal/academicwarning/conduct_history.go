package academicwarning

import (
	"context"
	"encoding/json"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
)

// StudentHistory lists a student's stored conduct results by term, within the advisor scope, in the
// shape of the academic history. Conduct has no GPA figures and no remarks.
func (s *ConductService) StudentHistory(ctx context.Context, studentCode string) (StudentHistory, error) {
	result := StudentHistory{Terms: []HistoryTerm{}, Observations: []Observation{}}
	rows, err := s.q.StudentConductWarningHistory(ctx, db.StudentConductWarningHistoryParams{StudentCode: studentCode, ScopeAccountID: auth.ScopeAccountID(ctx)})
	if err != nil {
		return result, err
	}
	for _, r := range rows {
		t := HistoryTerm{ID: r.ID, AcademicTermID: r.AcademicTermID, AcademicYearID: r.AcademicYearID, YearStudy: r.YearCode, TermCode: r.TermCode, ClassCode: r.ClassCode,
			AtRiskCount: r.AtRiskCount, Evidence: []Evidence{}, ReviewStatus: r.ReviewStatus, ReviewNote: r.ReviewNote,
			ReviewedAt: r.ReviewedAt, UpdatedAt: r.UpdatedAt, RunID: r.RunID, RunCreatedAt: r.RunCreatedAt, CriteriaSetCode: r.CriteriaSetCode, ScoresFinalized: true}
		if r.Level.Valid {
			t.Level = &r.Level.Int16
		}
		if r.Score.Valid {
			t.Score = &r.Score.Float64
		}
		if err = json.Unmarshal(r.Evidence, &t.Evidence); err != nil {
			return result, err
		}
		result.Terms = append(result.Terms, t)
	}
	return result, nil
}
