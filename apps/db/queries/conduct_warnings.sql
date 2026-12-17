-- name: ListConductWarningCriteriaSets :many
SELECT * FROM conduct_warning_criteria_sets ORDER BY is_default DESC, code;

-- name: ListConductWarningCriteria :many
SELECT * FROM conduct_warning_criteria ORDER BY criteria_set_id, sort_order, id;

-- name: GetConductWarningCriteriaSet :one
SELECT * FROM conduct_warning_criteria_sets WHERE id = $1;

-- name: LockConductWarningCriteriaSet :one
SELECT * FROM conduct_warning_criteria_sets WHERE id = $1 FOR UPDATE;

-- name: ConductWarningCriteriaBySet :many
SELECT * FROM conduct_warning_criteria WHERE criteria_set_id = $1 ORDER BY sort_order, id;

-- name: CreateConductWarningCriteriaSet :one
INSERT INTO conduct_warning_criteria_sets (code, name, description)
VALUES ($1, $2, $3)
RETURNING *;

-- name: UpdateConductWarningCriteriaSet :one
UPDATE conduct_warning_criteria_sets
SET code = $2, name = $3, description = $4, updated_at = now()
WHERE id = $1
RETURNING *;

-- name: DeleteConductWarningCriteriaBySet :exec
DELETE FROM conduct_warning_criteria WHERE criteria_set_id = $1;

-- name: InsertConductWarningCriterion :exec
INSERT INTO conduct_warning_criteria (criteria_set_id, criterion_type, params, is_enabled, sort_order)
VALUES ($1, $2, $3, $4, $5);

-- name: DeleteConductWarningCriteriaSet :exec
DELETE FROM conduct_warning_criteria_sets WHERE id = $1;

-- name: ConductWarningCriteriaSetUsed :one
SELECT EXISTS (SELECT 1 FROM conduct_warning_runs WHERE criteria_set_id = $1);

-- name: ClearDefaultConductWarningCriteriaSet :exec
UPDATE conduct_warning_criteria_sets SET is_default = false, updated_at = now() WHERE is_default AND id <> $1;

-- name: SetDefaultConductWarningCriteriaSet :one
UPDATE conduct_warning_criteria_sets SET is_default = true, updated_at = now() WHERE id = $1 RETURNING *;
