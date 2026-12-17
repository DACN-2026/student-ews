package academicwarning

import (
	"context"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ConductService handles the conduct warnings, kept in their own tables beside the academic ones.
type ConductService struct {
	pool *pgxpool.Pool
	q    *db.Queries
}

func NewConductService(pool *pgxpool.Pool) *ConductService {
	return &ConductService{pool, db.New(pool)}
}

func conductCriteriaSet(row db.ConductWarningCriteriaSet, criteria []db.ConductWarningCriterium) CriteriaSet {
	set := CriteriaSet{ID: row.ID, Code: row.Code, Name: row.Name, Description: row.Description, IsDefault: row.IsDefault, Criteria: []Criterion{}, CreatedAt: row.CreatedAt, UpdatedAt: row.UpdatedAt}
	for _, c := range criteria {
		if c.CriteriaSetID == row.ID {
			set.Criteria = append(set.Criteria, Criterion{Type: c.CriterionType, Params: c.Params, IsEnabled: c.IsEnabled, SortOrder: c.SortOrder})
		}
	}
	return set
}

func (s *ConductService) ListCriteriaSets(ctx context.Context) ([]CriteriaSet, error) {
	rows, err := s.q.ListConductWarningCriteriaSets(ctx)
	if err != nil {
		return nil, err
	}
	criteria, err := s.q.ListConductWarningCriteria(ctx)
	if err != nil {
		return nil, err
	}
	result := []CriteriaSet{}
	for _, row := range rows {
		result = append(result, conductCriteriaSet(row, criteria))
	}
	return result, nil
}

func (s *ConductService) GetCriteriaSet(ctx context.Context, id int64) (CriteriaSet, error) {
	return loadConductCriteriaSet(ctx, s.q, id, false)
}

func loadConductCriteriaSet(ctx context.Context, q *db.Queries, id int64, lock bool) (CriteriaSet, error) {
	var row db.ConductWarningCriteriaSet
	var err error
	if lock {
		row, err = q.LockConductWarningCriteriaSet(ctx, id)
	} else {
		row, err = q.GetConductWarningCriteriaSet(ctx, id)
	}
	if err != nil {
		return CriteriaSet{}, err
	}
	criteria, err := q.ConductWarningCriteriaBySet(ctx, id)
	if err != nil {
		return CriteriaSet{}, err
	}
	return conductCriteriaSet(row, criteria), nil
}

// SaveCriteriaSet creates a set when id is 0, otherwise replaces the set's content.
func (s *ConductService) SaveCriteriaSet(ctx context.Context, id int64, in CriteriaSetInput, request string, actor int16) (CriteriaSet, error) {
	in, err := validateSetText(in)
	if err != nil {
		return CriteriaSet{}, err
	}
	if in.Criteria, err = normalizeConductCriteria(in.Criteria); err != nil {
		return CriteriaSet{}, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return CriteriaSet{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	var before *CriteriaSet
	var row db.ConductWarningCriteriaSet
	action := "create"
	if id == 0 {
		row, err = q.CreateConductWarningCriteriaSet(ctx, db.CreateConductWarningCriteriaSetParams{Code: in.Code, Name: in.Name, Description: in.Description})
	} else {
		action = "update"
		current, lockErr := loadConductCriteriaSet(ctx, q, id, true)
		if lockErr != nil {
			return CriteriaSet{}, lockErr
		}
		before = &current
		row, err = q.UpdateConductWarningCriteriaSet(ctx, db.UpdateConductWarningCriteriaSetParams{ID: id, Code: in.Code, Name: in.Name, Description: in.Description})
	}
	if err != nil {
		return CriteriaSet{}, duplicateCode(err)
	}
	if err = q.DeleteConductWarningCriteriaBySet(ctx, row.ID); err != nil {
		return CriteriaSet{}, err
	}
	for _, c := range in.Criteria {
		if err = q.InsertConductWarningCriterion(ctx, db.InsertConductWarningCriterionParams{CriteriaSetID: row.ID, CriterionType: c.Type, Params: c.Params, IsEnabled: c.IsEnabled, SortOrder: c.SortOrder}); err != nil {
			return CriteriaSet{}, err
		}
	}
	result, err := loadConductCriteriaSet(ctx, q, row.ID, false)
	if err != nil {
		return CriteriaSet{}, err
	}
	if err = recordAudit(ctx, q, "conduct_warning_criteria_set", result.ID, action, before, result, request, actor); err != nil {
		return CriteriaSet{}, err
	}
	return result, tx.Commit(ctx)
}

func (s *ConductService) DeleteCriteriaSet(ctx context.Context, id int64, request string, actor int16) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	before, err := loadConductCriteriaSet(ctx, q, id, true)
	if err != nil {
		return err
	}
	if before.IsDefault {
		return conflict("Không xóa được bộ tiêu chí mặc định.")
	}
	used, err := q.ConductWarningCriteriaSetUsed(ctx, id)
	if err != nil {
		return err
	}
	if used {
		return conflict("Bộ tiêu chí đã dùng cho đợt đánh giá nên không xóa được.")
	}
	if err = q.DeleteConductWarningCriteriaSet(ctx, id); err != nil {
		return err
	}
	if err = recordAudit(ctx, q, "conduct_warning_criteria_set", id, "delete", &before, map[string]any{"id": id, "deleted": true}, request, actor); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s *ConductService) MakeDefault(ctx context.Context, id int64, request string, actor int16) (CriteriaSet, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return CriteriaSet{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	before, err := loadConductCriteriaSet(ctx, q, id, true)
	if err != nil {
		return CriteriaSet{}, err
	}
	if before.IsDefault {
		return before, nil
	}
	if err = q.ClearDefaultConductWarningCriteriaSet(ctx, id); err != nil {
		return CriteriaSet{}, err
	}
	row, err := q.SetDefaultConductWarningCriteriaSet(ctx, id)
	if err != nil {
		return CriteriaSet{}, err
	}
	result := before
	result.IsDefault, result.UpdatedAt = row.IsDefault, row.UpdatedAt
	if err = recordAudit(ctx, q, "conduct_warning_criteria_set", id, "make_default", &before, result, request, actor); err != nil {
		return CriteriaSet{}, err
	}
	return result, tx.Commit(ctx)
}
