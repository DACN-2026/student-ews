-- +goose Up
-- A run may cover only some cohorts or classes; an empty list means every one (SPEC 09 §5).
ALTER TABLE academic_warning_runs
    ADD COLUMN cohort_ids bigint[] NOT NULL DEFAULT '{}',
    ADD COLUMN student_class_ids bigint[] NOT NULL DEFAULT '{}';

-- +goose Down
ALTER TABLE academic_warning_runs
    DROP COLUMN student_class_ids,
    DROP COLUMN cohort_ids;
