-- +goose Up
CREATE TABLE student_tuition_exemptions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id bigint NOT NULL REFERENCES students (id),
    fee_object_id bigint NOT NULL CHECK (fee_object_id BETWEEN 1 AND 9007199254740991),
    year_study text NOT NULL,
    term_id text NOT NULL,
    fee_object_dic_id text NOT NULL,
    coefficient_basis_points integer NOT NULL CHECK (coefficient_basis_points BETWEEN 0 AND 10000),
    decision_number text NOT NULL,
    source_data jsonb NOT NULL CHECK (jsonb_typeof(source_data) = 'object'),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    imported_by smallint NOT NULL REFERENCES admin_accounts (id),
    UNIQUE (student_id, fee_object_id)
);
CREATE INDEX student_tuition_exemptions_timeline_idx ON student_tuition_exemptions (student_id, year_study DESC, term_id DESC, id DESC);
CREATE INDEX student_tuition_exemptions_period_category_idx ON student_tuition_exemptions (year_study, term_id, fee_object_dic_id);

-- +goose Down
DROP TABLE student_tuition_exemptions;
