-- +goose Up
CREATE TABLE student_conduct_scores (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id bigint NOT NULL REFERENCES students (id),
    year_study text NOT NULL,
    term_id text NOT NULL,
    class_code text NOT NULL,
    source_data jsonb NOT NULL CHECK (jsonb_typeof(source_data) = 'object'),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    imported_by smallint NOT NULL REFERENCES admin_accounts (id),
    UNIQUE (student_id, year_study, term_id)
);
CREATE INDEX student_conduct_scores_period_class_idx ON student_conduct_scores (year_study, term_id, class_code);

-- +goose Down
DROP TABLE student_conduct_scores;
