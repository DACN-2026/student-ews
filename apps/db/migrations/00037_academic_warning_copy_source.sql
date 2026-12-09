-- +goose Up
-- An early run on a term not finalized may copy the score criteria from the stored results of an
-- earlier finalized term (SPEC 09 §5.1); the run records that term and the copied criteria.
ALTER TABLE academic_warning_runs
    ADD COLUMN copy_source_term_id bigint REFERENCES academic_terms (id),
    ADD COLUMN copied_criteria text[] NOT NULL DEFAULT '{}',
    ADD CONSTRAINT academic_warning_runs_copy_check CHECK (
        (copy_source_term_id IS NULL) = (cardinality(copied_criteria) = 0)
        AND (copy_source_term_id IS NULL OR NOT scores_finalized));

-- +goose Down
ALTER TABLE academic_warning_runs DROP COLUMN copy_source_term_id, DROP COLUMN copied_criteria;
