-- +goose Up
CREATE TABLE students (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id varchar(100) NOT NULL UNIQUE,
    overview_data jsonb NOT NULL DEFAULT '{}',
    detail_data jsonb NOT NULL DEFAULT '{}',
    custom_student_phone varchar(32) NOT NULL DEFAULT '',
    custom_temporary_address varchar(1000) NOT NULL DEFAULT '',
    custom_parent_phone varchar(32) NOT NULL DEFAULT '',
    imported_at timestamptz NOT NULL DEFAULT now(),
    custom_updated_at timestamptz,
    CHECK (NOT overview_data ? 'PW' AND NOT detail_data ? 'PW')
);

-- +goose Down
DROP TABLE students;
