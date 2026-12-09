-- +goose Up
CREATE TABLE departments (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code text NOT NULL UNIQUE CHECK (btrim(code) <> ''),
    name text NOT NULL CHECK (btrim(name) <> ''),
    source_kind text NOT NULL CHECK (btrim(source_kind) <> ''),
    source_reference text NOT NULL CHECK (btrim(source_reference) <> ''),
    source_recorded_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE majors (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    department_id bigint NOT NULL REFERENCES departments (id),
    code text NOT NULL CHECK (btrim(code) <> ''),
    name text NOT NULL CHECK (btrim(name) <> ''),
    source_kind text NOT NULL CHECK (btrim(source_kind) <> ''),
    source_reference text NOT NULL CHECK (btrim(source_reference) <> ''),
    source_recorded_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (code)
);

CREATE TABLE specializations (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    major_id bigint NOT NULL REFERENCES majors (id),
    code text CHECK (code IS NULL OR btrim(code) <> ''),
    name text NOT NULL CHECK (btrim(name) <> ''),
    source_kind text NOT NULL CHECK (btrim(source_kind) <> ''),
    source_reference text NOT NULL CHECK (btrim(source_reference) <> ''),
    source_recorded_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX specializations_code_unique_idx
    ON specializations (code)
    WHERE code IS NOT NULL;

CREATE TABLE cohorts (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code text NOT NULL UNIQUE CHECK (btrim(code) <> ''),
    name text NOT NULL CHECK (btrim(name) <> ''),
    enroll_year integer CHECK (enroll_year IS NULL OR enroll_year BETWEEN 1900 AND 9999),
    course_time text,
    source_kind text NOT NULL CHECK (btrim(source_kind) <> ''),
    source_reference text NOT NULL CHECK (btrim(source_reference) <> ''),
    source_recorded_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE student_classes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cohort_id bigint NOT NULL REFERENCES cohorts (id),
    code text NOT NULL CHECK (btrim(code) <> ''),
    name text NOT NULL CHECK (btrim(name) <> ''),
    source_kind text NOT NULL CHECK (btrim(source_kind) <> ''),
    source_reference text NOT NULL CHECK (btrim(source_reference) <> ''),
    source_recorded_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (code)
);

CREATE TABLE academic_years (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code text NOT NULL UNIQUE CHECK (code ~ '^[0-9]{4}-[0-9]{4}$' AND substring(code, 1, 4)::integer + 1 = substring(code, 6, 4)::integer),
    source_kind text NOT NULL CHECK (btrim(source_kind) <> ''),
    source_reference text NOT NULL CHECK (btrim(source_reference) <> ''),
    source_recorded_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE academic_terms (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    academic_year_id bigint NOT NULL REFERENCES academic_years (id),
    code text NOT NULL CHECK (btrim(code) <> ''),
    is_current boolean NOT NULL DEFAULT false,
    source_kind text NOT NULL CHECK (btrim(source_kind) <> ''),
    source_reference text NOT NULL CHECK (btrim(source_reference) <> ''),
    source_recorded_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (academic_year_id, code)
);

CREATE UNIQUE INDEX academic_terms_single_current_idx
    ON academic_terms ((is_current))
    WHERE is_current;

CREATE TABLE graduate_levels (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code text NOT NULL UNIQUE CHECK (btrim(code) <> ''),
    name text CHECK (name IS NULL OR btrim(name) <> ''),
    source_kind text NOT NULL CHECK (btrim(source_kind) <> ''),
    source_reference text NOT NULL CHECK (btrim(source_reference) <> ''),
    source_recorded_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE study_types (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code text NOT NULL UNIQUE CHECK (btrim(code) <> ''),
    name text CHECK (name IS NULL OR btrim(name) <> ''),
    source_kind text NOT NULL CHECK (btrim(source_kind) <> ''),
    source_reference text NOT NULL CHECK (btrim(source_reference) <> ''),
    source_recorded_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE campuses (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code text NOT NULL UNIQUE CHECK (btrim(code) <> ''),
    name text CHECK (name IS NULL OR btrim(name) <> ''),
    source_kind text NOT NULL CHECK (btrim(source_kind) <> ''),
    source_reference text NOT NULL CHECK (btrim(source_reference) <> ''),
    source_recorded_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE catalog_changes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    entity_type text NOT NULL CHECK (entity_type IN (
        'departments', 'majors', 'specializations', 'cohorts', 'student-classes',
        'academic-years', 'academic-terms', 'graduate-levels', 'study-types', 'campuses'
    )),
    entity_id bigint NOT NULL,
    action text NOT NULL CHECK (action IN ('create', 'update', 'set_current', 'unset_current')),
    before_data jsonb,
    after_data jsonb NOT NULL,
    source_kind text NOT NULL CHECK (btrim(source_kind) <> ''),
    source_reference text NOT NULL CHECK (btrim(source_reference) <> ''),
    reason text NOT NULL CHECK (btrim(reason) <> ''),
    admin_id smallint NOT NULL REFERENCES admin_accounts (id),
    request_id varchar(128),
    occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX catalog_changes_entity_history_idx
    ON catalog_changes (entity_type, entity_id, occurred_at DESC, id DESC);

-- +goose Down
DROP TABLE catalog_changes;
DROP TABLE campuses;
DROP TABLE study_types;
DROP TABLE graduate_levels;
DROP INDEX academic_terms_single_current_idx;
DROP TABLE academic_terms;
DROP TABLE academic_years;
DROP TABLE student_classes;
DROP TABLE cohorts;
DROP INDEX specializations_code_unique_idx;
DROP TABLE specializations;
DROP TABLE majors;
DROP TABLE departments;
