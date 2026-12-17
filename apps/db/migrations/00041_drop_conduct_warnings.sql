-- +goose Up
-- The separate conduct warning page was removed; conduct scores now only support the academic warnings.
DROP TABLE conduct_warning_assessments;
DROP TABLE conduct_warning_runs;
DROP TABLE conduct_warning_criteria;
DROP TABLE conduct_warning_criteria_sets;

-- +goose Down
CREATE TABLE conduct_warning_criteria_sets (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code text NOT NULL UNIQUE CHECK (btrim(code) <> ''),
    name text NOT NULL CHECK (btrim(name) <> ''),
    description text NOT NULL DEFAULT '',
    is_default boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX conduct_warning_criteria_sets_single_default_idx
    ON conduct_warning_criteria_sets ((is_default))
    WHERE is_default;

CREATE TABLE conduct_warning_criteria (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    criteria_set_id bigint NOT NULL REFERENCES conduct_warning_criteria_sets (id) ON DELETE CASCADE,
    criterion_type text NOT NULL CHECK (criterion_type IN ('TERM_CONDUCT_SCORE', 'YEAR_CONDUCT_SCORE', 'CUMULATIVE_CONDUCT_SCORE', 'CONSECUTIVE_WEAK_CONDUCT')),
    params jsonb NOT NULL CHECK (jsonb_typeof(params) = 'object'),
    is_enabled boolean NOT NULL,
    sort_order integer NOT NULL,
    UNIQUE (criteria_set_id, criterion_type)
);

-- Each run keeps the criteria configuration it was evaluated with, so later set edits do not change it.
CREATE TABLE conduct_warning_runs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    academic_year_id bigint NOT NULL REFERENCES academic_years (id),
    academic_term_id bigint NOT NULL,
    criteria_set_id bigint NOT NULL REFERENCES conduct_warning_criteria_sets (id),
    criteria_snapshot jsonb NOT NULL CHECK (jsonb_typeof(criteria_snapshot) = 'object'),
    student_count integer NOT NULL CHECK (student_count >= 0),
    level_counts integer[] NOT NULL CHECK (cardinality(level_counts) = 5),
    cohort_ids bigint[] NOT NULL DEFAULT '{}',
    student_class_ids bigint[] NOT NULL DEFAULT '{}',
    created_by smallint NOT NULL REFERENCES admin_accounts (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT conduct_warning_runs_term_year_fk FOREIGN KEY (academic_term_id, academic_year_id)
        REFERENCES academic_terms (id, academic_year_id)
);
CREATE INDEX conduct_warning_runs_term_idx ON conduct_warning_runs (academic_term_id, created_at DESC);

-- Results are kept per student and term; a run updates the students of its scope.
CREATE TABLE conduct_warning_assessments (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id bigint NOT NULL REFERENCES students (id),
    academic_year_id bigint NOT NULL REFERENCES academic_years (id),
    academic_term_id bigint NOT NULL,
    run_id bigint NOT NULL REFERENCES conduct_warning_runs (id),
    student_class_id bigint REFERENCES student_classes (id),
    -- NULL when the student has no conduct score in the term.
    level smallint CHECK (level BETWEEN 0 AND 4),
    -- The score on 0–1 between the level cuts.
    score double precision CHECK (score BETWEEN 0 AND 1),
    at_risk_count integer NOT NULL CHECK (at_risk_count >= 0),
    evidence jsonb NOT NULL CHECK (jsonb_typeof(evidence) = 'array'),
    review_status text NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING', 'CONFIRMED', 'DISMISSED')),
    review_note text NOT NULL DEFAULT '',
    reviewed_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT conduct_warning_assessments_score_level_check CHECK ((score IS NULL) OR (level IS NOT NULL)),
    CONSTRAINT conduct_warning_assessments_term_year_fk FOREIGN KEY (academic_term_id, academic_year_id)
        REFERENCES academic_terms (id, academic_year_id),
    UNIQUE (student_id, academic_term_id)
);
CREATE INDEX conduct_warning_assessments_term_idx ON conduct_warning_assessments (academic_term_id, level);

-- Seed: Quyết định 99/QĐ-ĐHĐL applies up to 2025-2026, Thông tư 40/2026/TT-BGDĐT from 2026-2027.
INSERT INTO conduct_warning_criteria_sets (code, name, description, is_default) VALUES
    ('QD-99-2016', 'Đánh giá rèn luyện theo Quyết định 99/QĐ-ĐHĐL', 'Áp dụng đến hết năm học 2025-2026.', false),
    ('TT-40-2026', 'Đánh giá rèn luyện theo Thông tư 40/2026/TT-BGDĐT', 'Áp dụng từ năm học 2026-2027.', true);

INSERT INTO conduct_warning_criteria (criteria_set_id, criterion_type, params, is_enabled, sort_order)
SELECT s.id, v.criterion_type, v.params::jsonb, v.is_enabled, v.sort_order
FROM conduct_warning_criteria_sets s
JOIN (VALUES
    ('QD-99-2016', 'TERM_CONDUCT_SCORE', '{"min":50,"level_margins":[15,10,5]}', true, 1),
    ('QD-99-2016', 'YEAR_CONDUCT_SCORE', '{"min":50,"level_margins":[15,10,5],"round":true}', true, 2),
    ('QD-99-2016', 'CUMULATIVE_CONDUCT_SCORE', '{"min":50,"level_margins":[15,10,5],"round":true,"average_of":"TERMS"}', true, 3),
    ('QD-99-2016', 'CONSECUTIVE_WEAK_CONDUCT', '{"min":50}', true, 4),
    ('TT-40-2026', 'TERM_CONDUCT_SCORE', '{"min":50,"level_margins":[20,10,5]}', true, 1),
    ('TT-40-2026', 'YEAR_CONDUCT_SCORE', '{"min":50,"level_margins":[20,10,5],"round":false}', true, 2),
    ('TT-40-2026', 'CUMULATIVE_CONDUCT_SCORE', '{"min":50,"level_margins":[20,10,5],"round":false,"average_of":"YEARS"}', true, 3),
    ('TT-40-2026', 'CONSECUTIVE_WEAK_CONDUCT', '{"min":50}', false, 4)
) AS v (set_code, criterion_type, params, is_enabled, sort_order) ON v.set_code = s.code;
