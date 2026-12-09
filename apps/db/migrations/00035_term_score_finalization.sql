-- +goose Up
-- Scores of a term are official once staff finalize the term (SPEC 08 §6). Until then the term's
-- registrations count, but its scores and source summaries stay out of statistics and warnings.
ALTER TABLE academic_terms
    ADD COLUMN scores_finalized_at timestamptz,
    ADD COLUMN scores_finalized_by smallint REFERENCES admin_accounts (id),
    ADD CONSTRAINT academic_terms_scores_finalized_check CHECK (scores_finalized_by IS NULL OR scores_finalized_at IS NOT NULL);

-- Terms before the current one already have their scores: the migration finalizes them, without an
-- actor. Without a current term nothing is finalized.
UPDATE academic_terms t SET scores_finalized_at = now()
FROM academic_years y
WHERE y.id = t.academic_year_id
AND (y.code, t.code) < (SELECT cy.code, ct.code FROM academic_terms ct JOIN academic_years cy ON cy.id = ct.academic_year_id WHERE ct.is_current);

-- A run on a term not finalized evaluates outstanding credits and registration only (SPEC 09 §5).
ALTER TABLE academic_warning_runs ADD COLUMN scores_finalized boolean NOT NULL DEFAULT true;
UPDATE academic_warning_runs r SET scores_finalized = false FROM academic_terms t WHERE t.id = r.academic_term_id AND t.scores_finalized_at IS NULL;
ALTER TABLE academic_warning_runs ALTER COLUMN scores_finalized DROP DEFAULT;

-- +goose Down
ALTER TABLE academic_warning_runs DROP COLUMN scores_finalized;
ALTER TABLE academic_terms
    DROP CONSTRAINT academic_terms_scores_finalized_check,
    DROP COLUMN scores_finalized_by,
    DROP COLUMN scores_finalized_at;
