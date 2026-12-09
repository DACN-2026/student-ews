-- +goose Up
CREATE TABLE student_decisions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id bigint NOT NULL REFERENCES students (id),
    decision_number text NOT NULL CHECK (btrim(decision_number) <> ''),
    year_study text NOT NULL,
    term_id text NOT NULL,
    decision_type_id integer NOT NULL,
    sign_date date NOT NULL,
    source_update_date date NOT NULL,
    source_data jsonb NOT NULL CHECK (jsonb_typeof(source_data) = 'object'),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    imported_by smallint NOT NULL REFERENCES admin_accounts (id),
    UNIQUE (student_id, decision_number)
);

CREATE INDEX student_decisions_timeline_idx ON student_decisions (student_id, sign_date DESC, id DESC);
CREATE INDEX student_decisions_period_type_idx ON student_decisions (year_study, term_id, decision_type_id);

-- +goose Down
DROP TABLE student_decisions;
