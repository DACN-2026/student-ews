-- +goose Up
-- Warning decisions name the evaluated term in their text, e.g. "Cảnh báo học vụ(HK II, 2025-2026
-- (Cứu xét HK1, 2026-2027))" is for 2025-2026/HK02. The first "HK <n>, [NH] <year>" is the evaluated
-- term; the term number may be written 1–3, 01–03 or I–III. Returns {term number, year code} (SPEC 09 §4.6).
-- +goose StatementBegin
CREATE FUNCTION academic_warning_decision_term(full_text text) RETURNS text[]
LANGUAGE sql IMMUTABLE AS $$
    SELECT ARRAY[CASE m[1] WHEN 'I' THEN '1' WHEN 'II' THEN '2' WHEN 'III' THEN '3' ELSE ltrim(m[1], '0') END, m[2]]
    FROM regexp_match(full_text, 'HK\s*(III|II|I|0?[1-3])\s*,\s*(?:NH\s*)?([0-9]{4}-[0-9]{4})') AS m
$$;
-- +goose StatementEnd

-- Criteria place a student on levels 0–4 instead of weighting violations (SPEC 09 v2 §3).
ALTER TABLE academic_warning_criteria DROP COLUMN weight;
ALTER TABLE academic_warning_criteria_sets DROP COLUMN priority_high_min, DROP COLUMN priority_medium_min;

-- Default levels 1–3 sit below the regulation threshold of each set; year levels follow the
-- university regulation (35/70/105 credits) where the set kept the earlier 30/60/90.
UPDATE academic_warning_criteria SET params = params || CASE criterion_type
    WHEN 'TERM_FAILED_CREDIT_RATIO' THEN jsonb_build_object('level_cuts', jsonb_build_array(0, round((params->>'max_ratio')::numeric * 0.4, 3)::float8, round((params->>'max_ratio')::numeric * 0.7, 3)::float8))
    WHEN 'OUTSTANDING_FAILED_CREDITS' THEN jsonb_build_object('level_cuts', jsonb_build_array(0, round((params->>'max_credits')::numeric / 3, 1)::float8, round((params->>'max_credits')::numeric * 2 / 3, 1)::float8))
    WHEN 'TERM_GPA' THEN '{"level_margins": [1, 0.5, 0.2]}'::jsonb
    WHEN 'CUMULATIVE_GPA_BY_YEAR' THEN '{"level_margins": [1, 0.5, 0.2]}'::jsonb
    ELSE '{}'::jsonb
END;
UPDATE academic_warning_criteria SET params = jsonb_set(params, '{credit_milestones}', '[35, 70, 105]')
WHERE criterion_type = 'CUMULATIVE_GPA_BY_YEAR' AND params->'credit_milestones' = '[30, 60, 90]';

-- Results are kept per student and term; a run updates the students of its scope. Earlier runs
-- were weighted and cannot be read as levels, so they are dropped and terms are run again.
DROP TABLE academic_warning_results;
DELETE FROM academic_warning_runs;
ALTER TABLE academic_warning_runs
    DROP COLUMN flagged_count,
    ADD COLUMN level_counts integer[] NOT NULL CHECK (cardinality(level_counts) = 5);

CREATE TABLE academic_warning_assessments (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id bigint NOT NULL REFERENCES students (id),
    academic_year_id bigint NOT NULL REFERENCES academic_years (id),
    academic_term_id bigint NOT NULL,
    run_id bigint NOT NULL REFERENCES academic_warning_runs (id),
    student_class_id bigint REFERENCES student_classes (id),
    -- NULL when no enabled criterion had data for the student.
    level smallint CHECK (level BETWEEN 0 AND 4),
    at_risk_count integer NOT NULL CHECK (at_risk_count >= 0),
    evidence jsonb NOT NULL CHECK (jsonb_typeof(evidence) = 'array'),
    has_official_warning boolean NOT NULL,
    review_status text NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING', 'CONFIRMED', 'DISMISSED')),
    review_note text NOT NULL DEFAULT '',
    reviewed_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT academic_warning_assessments_term_year_fk FOREIGN KEY (academic_term_id, academic_year_id)
        REFERENCES academic_terms (id, academic_year_id),
    UNIQUE (student_id, academic_term_id)
);
CREATE INDEX academic_warning_assessments_term_idx ON academic_warning_assessments (academic_term_id, level);

-- +goose Down
DROP TABLE academic_warning_assessments;
DELETE FROM academic_warning_runs;
ALTER TABLE academic_warning_runs
    DROP COLUMN level_counts,
    ADD COLUMN flagged_count integer NOT NULL CHECK (flagged_count >= 0);

CREATE TABLE academic_warning_results (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id bigint NOT NULL REFERENCES academic_warning_runs (id) ON DELETE CASCADE,
    student_id bigint NOT NULL REFERENCES students (id),
    student_class_id bigint REFERENCES student_classes (id),
    is_flagged boolean NOT NULL,
    risk_score double precision NOT NULL CHECK (risk_score BETWEEN 0 AND 100),
    priority text CHECK (priority IN ('HIGH', 'MEDIUM', 'LOW')),
    violated_count integer NOT NULL CHECK (violated_count >= 0),
    evidence jsonb NOT NULL CHECK (jsonb_typeof(evidence) = 'array'),
    has_official_warning boolean NOT NULL,
    review_status text NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING', 'CONFIRMED', 'DISMISSED')),
    review_note text NOT NULL DEFAULT '',
    reviewed_at timestamptz,
    UNIQUE (run_id, student_id),
    CHECK (is_flagged = (priority IS NOT NULL))
);
CREATE INDEX academic_warning_results_student_idx ON academic_warning_results (student_id);

UPDATE academic_warning_criteria SET params = params - 'level_cuts' - 'level_margins';
ALTER TABLE academic_warning_criteria ADD COLUMN weight smallint NOT NULL DEFAULT 5 CHECK (weight BETWEEN 1 AND 10);
UPDATE academic_warning_criteria SET weight = CASE criterion_type
    WHEN 'TERM_FAILED_CREDIT_RATIO' THEN 7 WHEN 'OUTSTANDING_FAILED_CREDITS' THEN 8 WHEN 'TERM_GPA' THEN 8
    WHEN 'NO_REGISTRATION' THEN 5 ELSE 10 END;
ALTER TABLE academic_warning_criteria ALTER COLUMN weight DROP DEFAULT;
ALTER TABLE academic_warning_criteria_sets
    ADD COLUMN priority_high_min smallint NOT NULL DEFAULT 60 CHECK (priority_high_min BETWEEN 0 AND 100),
    ADD COLUMN priority_medium_min smallint NOT NULL DEFAULT 30 CHECK (priority_medium_min BETWEEN 0 AND 100),
    ADD CHECK (priority_medium_min <= priority_high_min);
ALTER TABLE academic_warning_criteria_sets ALTER COLUMN priority_high_min DROP DEFAULT, ALTER COLUMN priority_medium_min DROP DEFAULT;

DROP FUNCTION academic_warning_decision_term(text);
