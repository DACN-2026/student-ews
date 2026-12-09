-- +goose Up
ALTER TABLE student_decisions
    ADD COLUMN academic_year_id bigint REFERENCES academic_years (id),
    ADD COLUMN academic_term_id bigint,
    ADD CONSTRAINT student_decisions_term_year_fk FOREIGN KEY (academic_term_id, academic_year_id)
        REFERENCES academic_terms (id, academic_year_id);

UPDATE student_decisions AS d
SET academic_year_id = y.id, academic_term_id = t.id
FROM academic_years AS y
JOIN academic_terms AS t ON t.academic_year_id = y.id
WHERE y.code = d.year_study AND t.code = d.term_id;

-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM student_decisions WHERE academic_year_id IS NULL OR academic_term_id IS NULL) THEN
        RAISE EXCEPTION 'Student decision academic period links unresolved: create academic years and terms matching year_study/term_id before applying migration 00014. No source records have been removed.';
    END IF;
END $$;
-- +goose StatementEnd

ALTER TABLE student_decisions
    ALTER COLUMN academic_year_id SET NOT NULL,
    ALTER COLUMN academic_term_id SET NOT NULL;
CREATE INDEX student_decisions_academic_period_idx ON student_decisions (academic_year_id, academic_term_id);

-- +goose Down
ALTER TABLE student_decisions DROP COLUMN academic_term_id, DROP COLUMN academic_year_id;
