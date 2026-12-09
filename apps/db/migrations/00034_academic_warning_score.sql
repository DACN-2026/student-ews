-- +goose Up
-- The score places a student on 0–1 between the level cuts, its band being the level (SPEC 09 §3.3).
-- Results stored before this migration have no score until their term is run again.
ALTER TABLE academic_warning_assessments
    ADD COLUMN score double precision CHECK (score BETWEEN 0 AND 1),
    ADD CONSTRAINT academic_warning_assessments_score_level_check CHECK ((score IS NULL) OR (level IS NOT NULL));

-- +goose Down
ALTER TABLE academic_warning_assessments DROP COLUMN score;
