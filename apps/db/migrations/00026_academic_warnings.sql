-- +goose Up
CREATE TABLE academic_warning_criteria_sets (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code text NOT NULL UNIQUE CHECK (btrim(code) <> ''),
    name text NOT NULL CHECK (btrim(name) <> ''),
    description text NOT NULL DEFAULT '',
    is_default boolean NOT NULL DEFAULT false,
    priority_high_min smallint NOT NULL CHECK (priority_high_min BETWEEN 0 AND 100),
    priority_medium_min smallint NOT NULL CHECK (priority_medium_min BETWEEN 0 AND 100),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (priority_medium_min <= priority_high_min)
);

CREATE UNIQUE INDEX academic_warning_criteria_sets_single_default_idx
    ON academic_warning_criteria_sets ((is_default))
    WHERE is_default;

CREATE TABLE academic_warning_criteria (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    criteria_set_id bigint NOT NULL REFERENCES academic_warning_criteria_sets (id) ON DELETE CASCADE,
    criterion_type text NOT NULL CHECK (criterion_type IN ('TERM_FAILED_CREDIT_RATIO', 'OUTSTANDING_FAILED_CREDITS', 'TERM_GPA', 'NO_REGISTRATION', 'CUMULATIVE_GPA_BY_YEAR')),
    params jsonb NOT NULL CHECK (jsonb_typeof(params) = 'object'),
    weight smallint NOT NULL CHECK (weight BETWEEN 1 AND 10),
    is_enabled boolean NOT NULL,
    sort_order integer NOT NULL,
    UNIQUE (criteria_set_id, criterion_type)
);

-- Each run keeps the criteria configuration it was evaluated with, so later set edits do not change it.
CREATE TABLE academic_warning_runs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    academic_year_id bigint NOT NULL REFERENCES academic_years (id),
    academic_term_id bigint NOT NULL,
    criteria_set_id bigint NOT NULL REFERENCES academic_warning_criteria_sets (id),
    criteria_snapshot jsonb NOT NULL CHECK (jsonb_typeof(criteria_snapshot) = 'object'),
    student_count integer NOT NULL CHECK (student_count >= 0),
    flagged_count integer NOT NULL CHECK (flagged_count >= 0),
    created_by smallint NOT NULL REFERENCES admin_accounts (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT academic_warning_runs_term_year_fk FOREIGN KEY (academic_term_id, academic_year_id)
        REFERENCES academic_terms (id, academic_year_id)
);
CREATE INDEX academic_warning_runs_term_idx ON academic_warning_runs (academic_term_id, created_at DESC);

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

WITH criteria_set AS (
    INSERT INTO academic_warning_criteria_sets (code, name, description, is_default, priority_high_min, priority_medium_min)
    VALUES ('QC-08-2021', 'Cảnh báo kết quả học tập theo quy chế', 'Các trường hợp cảnh báo kết quả học tập trong quy chế đào tạo trình độ đại học.', true, 60, 30)
    RETURNING id
)
INSERT INTO academic_warning_criteria (criteria_set_id, criterion_type, params, weight, is_enabled, sort_order)
SELECT criteria_set.id, v.criterion_type, v.params::jsonb, v.weight, true, v.sort_order
FROM criteria_set, (VALUES
    ('TERM_FAILED_CREDIT_RATIO', '{"max_ratio": 0.5}', 7, 1),
    ('OUTSTANDING_FAILED_CREDITS', '{"max_credits": 24}', 8, 2),
    ('TERM_GPA', '{"first_term_min": 0.8, "min": 1.0}', 8, 3),
    ('NO_REGISTRATION', '{"skip_term_codes": ["HK03"]}', 5, 4),
    ('CUMULATIVE_GPA_BY_YEAR', '{"credit_milestones": [30, 60, 90], "min_by_year": [1.2, 1.4, 1.6, 1.8]}', 10, 5)
) AS v (criterion_type, params, weight, sort_order);

-- +goose Down
DROP TABLE academic_warning_results;
DROP TABLE academic_warning_runs;
DROP TABLE academic_warning_criteria;
DROP TABLE academic_warning_criteria_sets;
