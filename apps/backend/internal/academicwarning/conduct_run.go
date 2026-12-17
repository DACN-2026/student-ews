package academicwarning

import (
	"context"
	"encoding/json"
	"errors"
	"slices"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// ConductRunPreview tells how many students a run on a term would judge.
type ConductRunPreview struct {
	StudentCount   int `json:"student_count"`
	ScoredStudents int `json:"scored_students"`
	// ExcludedStudents counts those on leave, dismissed or withdrawn, who get no result.
	ExcludedStudents int `json:"excluded_students"`
}

type conductStudent struct {
	id, classID int64
	facts       ConductFacts
}

func (s conductStudent) scored() bool { return s.facts.Terms[len(s.facts.Terms)-1].Score != nil }

func conductTerm(ctx context.Context, q *db.Queries, termID int64) (db.AcademicWarningTermRow, error) {
	term, err := q.AcademicWarningTerm(ctx, termID)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		return term, invalid("Không tìm thấy học kỳ.")
	case err != nil:
		return term, err
	case term.TermCode == summerTermCode:
		return term, invalid("Học kỳ hè không đánh giá rèn luyện.")
	}
	return term, nil
}

// conductStudents reads whom a run on a main term judges in scope, each with their main terms, and
// counts the excluded.
func conductStudents(ctx context.Context, q *db.Queries, termID int64, scope RunScope) ([]conductStudent, int, error) {
	terms, err := q.ConductWarningTermKeys(ctx, termID)
	if err != nil {
		return nil, 0, err
	}
	rows, err := q.ConductWarningFacts(ctx, db.ConductWarningFactsParams{AcademicTermID: termID, CohortIds: scope.CohortIDs, StudentClassIds: scope.StudentClassIDs})
	if err != nil {
		return nil, 0, err
	}
	scoreRows, err := q.ConductWarningScores(ctx, termID)
	if err != nil {
		return nil, 0, err
	}
	scores := map[int64]map[string]*float64{}
	for _, r := range scoreRows {
		if scores[r.StudentID] == nil {
			scores[r.StudentID] = map[string]*float64{}
		}
		scores[r.StudentID][r.TermKey] = optionalFloat(r.Score)
	}
	leaveRows, err := q.ConductWarningLeaves(ctx, termID)
	if err != nil {
		return nil, 0, err
	}
	leaves := map[int64][]db.ConductWarningLeavesRow{}
	for _, r := range leaveRows {
		leaves[r.StudentID] = append(leaves[r.StudentID], r)
	}
	students, excluded := []conductStudent{}, 0
	for _, r := range rows {
		if r.IsExcluded {
			excluded++
			continue
		}
		students = append(students, conductStudent{r.StudentID, r.StudentClassID, conductFacts(terms, scores[r.StudentID], leaves[r.StudentID])})
	}
	return students, excluded, nil
}

// conductFacts lines a student's scores up on the main terms, from the first scored one to the
// evaluated one, which is last in terms.
func conductFacts(terms []string, scores map[string]*float64, leaves []db.ConductWarningLeavesRow) ConductFacts {
	first := slices.IndexFunc(terms, func(key string) bool { return scores[key] != nil })
	if first < 0 {
		first = len(terms) - 1
	}
	facts := ConductFacts{}
	onLeave, next := false, 0
	for i, key := range terms {
		for next < len(leaves) && leaves[next].TermKey <= key {
			onLeave, next = leaves[next].StartsLeave, next+1
		}
		if i >= first {
			facts.Terms = append(facts.Terms, ConductTerm{Key: key, Score: scores[key], OnLeave: onLeave})
		}
	}
	return facts
}

// PreviewRun counts the students of a term in scope before a run.
func (s *ConductService) PreviewRun(ctx context.Context, termID int64, scope RunScope) (ConductRunPreview, error) {
	result := ConductRunPreview{}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	if _, err = conductTerm(ctx, q, termID); err != nil {
		return result, err
	}
	if scope, _, _, err = checkScope(ctx, q, scope); err != nil {
		return result, err
	}
	students, excluded, err := conductStudents(ctx, q, termID, scope)
	if err != nil {
		return result, err
	}
	result.StudentCount, result.ExcludedStudents = len(students), excluded
	for _, student := range students {
		if student.scored() {
			result.ScoredStudents++
		}
	}
	return result, tx.Commit(ctx)
}

func conductRunView(r db.ConductWarningRun, yearCode, termCode, setCode, setName string, cohortCodes, classCodes []string) Run {
	// ScoresFinalized is always true: conduct scores have no finalizing step, and a run on a term
	// without them is refused.
	result := Run{ID: r.ID, AcademicYearID: r.AcademicYearID, AcademicTermID: r.AcademicTermID, YearCode: yearCode, TermCode: termCode, CriteriaSetID: r.CriteriaSetID, CriteriaSetCode: setCode, CriteriaSetName: setName, CohortIDs: r.CohortIds, StudentClassIDs: r.StudentClassIds, CohortCodes: cohortCodes, ClassCodes: classCodes, StudentCount: r.StudentCount, ScoresFinalized: true, LevelCounts: r.LevelCounts, CreatedAt: r.CreatedAt}
	_ = json.Unmarshal(r.CriteriaSnapshot, &result.Criteria)
	return result
}

// CreateRun judges every student in scope of a main term with a criteria set. Each student's result
// of the term is replaced, keeping its review; the run keeps a snapshot of the configuration.
func (s *ConductService) CreateRun(ctx context.Context, termID, setID int64, scope RunScope, request string, actor int16) (Run, error) {
	if termID < 1 || setID < 1 {
		return Run{}, invalid("Cần chọn học kỳ và bộ tiêu chí hợp lệ.")
	}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead})
	if err != nil {
		return Run{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	term, err := conductTerm(ctx, q, termID)
	if err != nil {
		return Run{}, err
	}
	scope, cohortCodes, classCodes, err := checkScope(ctx, q, scope)
	if err != nil {
		return Run{}, err
	}
	set, err := loadConductCriteriaSet(ctx, q, setID, false)
	if errors.Is(err, pgx.ErrNoRows) {
		return Run{}, invalid("Không tìm thấy bộ tiêu chí.")
	} else if err != nil {
		return Run{}, err
	}
	students, _, err := conductStudents(ctx, q, termID, scope)
	if err != nil {
		return Run{}, err
	}
	if !slices.ContainsFunc(students, conductStudent.scored) {
		return Run{}, invalid("Kỳ chưa có điểm rèn luyện.")
	}
	config := set.config()
	results := make([]Result, len(students))
	levelCounts := make([]int32, MaxLevel+1)
	studentIDs := make([]int64, len(students))
	for i, student := range students {
		studentIDs[i] = student.id
		results[i] = EvaluateConduct(student.facts, config)
		if l := results[i].Level; l != nil {
			levelCounts[*l]++
		}
	}
	snapshot, err := json.Marshal(config)
	if err != nil {
		return Run{}, err
	}
	row, err := q.CreateConductWarningRun(ctx, db.CreateConductWarningRunParams{AcademicYearID: term.AcademicYearID, AcademicTermID: termID, CriteriaSetID: set.ID, CriteriaSnapshot: snapshot, StudentCount: int32(len(students)), LevelCounts: levelCounts, CreatedBy: actor, CohortIds: scope.CohortIDs, StudentClassIds: scope.StudentClassIDs})
	if err != nil {
		return Run{}, err
	}
	for i, student := range students {
		r := results[i]
		evidence, err := json.Marshal(r.Evidence)
		if err != nil {
			return Run{}, err
		}
		level, score := pgtype.Int2{}, pgtype.Float8{}
		if r.Level != nil {
			level = pgtype.Int2{Int16: int16(*r.Level), Valid: true}
		}
		if r.Score != nil {
			score = pgtype.Float8{Float64: *r.Score, Valid: true}
		}
		if err = q.UpsertConductWarningAssessment(ctx, db.UpsertConductWarningAssessmentParams{StudentID: student.id, AcademicYearID: term.AcademicYearID, AcademicTermID: termID, RunID: row.ID, StudentClassID: pgtype.Int8{Int64: student.classID, Valid: student.classID > 0}, Level: level, Score: score, AtRiskCount: int32(r.AtRiskCount), Evidence: evidence}); err != nil {
			return Run{}, err
		}
	}
	if err = q.DeleteStaleConductWarningAssessments(ctx, db.DeleteStaleConductWarningAssessmentsParams{AcademicTermID: termID, StudentIds: studentIDs, CohortIds: scope.CohortIDs, StudentClassIds: scope.StudentClassIDs}); err != nil {
		return Run{}, err
	}
	result := conductRunView(row, term.YearCode, term.TermCode, set.Code, set.Name, cohortCodes, classCodes)
	if err = recordAudit[Run](ctx, q, "conduct_warning_run", row.ID, "create", nil, result, request, actor); err != nil {
		return Run{}, err
	}
	return result, tx.Commit(ctx)
}

func (s *ConductService) ListRuns(ctx context.Context, termID int64) ([]Run, error) {
	if termID < 0 {
		return nil, invalid("Học kỳ không hợp lệ.")
	}
	rows, err := s.q.ListConductWarningRuns(ctx, termID)
	if err != nil {
		return nil, err
	}
	result := []Run{}
	for _, r := range rows {
		listed := conductRunView(r.ConductWarningRun, r.YearCode, r.TermCode, r.CriteriaSetCode, r.CriteriaSetName, r.CohortCodes, r.ClassCodes)
		if auth.ScopeAccountID(ctx).Valid {
			listed.StudentCount, listed.LevelCounts, listed.TotalsHidden = 0, []int32{}, true
		}
		result = append(result, listed)
	}
	return result, nil
}
