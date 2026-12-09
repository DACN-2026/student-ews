-- +goose Up
ALTER TABLE academic_terms ADD CONSTRAINT academic_terms_id_year_unique UNIQUE (id, academic_year_id);
ALTER TABLE student_conduct_scores
    ADD COLUMN academic_year_id bigint REFERENCES academic_years (id),
    ADD COLUMN academic_term_id bigint,
    ADD COLUMN student_class_id bigint REFERENCES student_classes (id),
    ADD CONSTRAINT conduct_scores_term_year_fk FOREIGN KEY (academic_term_id, academic_year_id)
        REFERENCES academic_terms (id, academic_year_id);

UPDATE student_conduct_scores AS d
SET academic_year_id = y.id, academic_term_id = t.id, student_class_id = c.id
FROM academic_years AS y
JOIN academic_terms AS t ON t.academic_year_id = y.id
CROSS JOIN student_classes AS c
WHERE y.code = d.year_study AND t.code = d.term_id AND c.code = d.class_code;

-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM student_conduct_scores WHERE academic_year_id IS NULL OR academic_term_id IS NULL OR student_class_id IS NULL) THEN
        RAISE EXCEPTION 'Conduct score catalog links unresolved: create matching academic years, terms and student classes before applying migration 00013. No source results have been removed.';
    END IF;
END $$;
-- +goose StatementEnd

ALTER TABLE student_conduct_scores
    ALTER COLUMN academic_year_id SET NOT NULL,
    ALTER COLUMN academic_term_id SET NOT NULL,
    ALTER COLUMN student_class_id SET NOT NULL,
    DROP CONSTRAINT student_conduct_scores_student_id_year_study_term_id_key,
    ADD CONSTRAINT student_conduct_scores_student_term_unique UNIQUE (student_id, academic_term_id);
CREATE INDEX conduct_scores_year_term_idx ON student_conduct_scores (academic_year_id, academic_term_id);
CREATE INDEX conduct_scores_class_idx ON student_conduct_scores (student_class_id);

-- +goose Down
ALTER TABLE student_conduct_scores
    DROP CONSTRAINT student_conduct_scores_student_term_unique,
    ADD CONSTRAINT student_conduct_scores_student_id_year_study_term_id_key UNIQUE (student_id, year_study, term_id),
    DROP COLUMN student_class_id,
    DROP COLUMN academic_term_id,
    DROP COLUMN academic_year_id;
ALTER TABLE academic_terms DROP CONSTRAINT academic_terms_id_year_unique;
