-- +goose Up
CREATE TABLE student_course_registrations (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id bigint NOT NULL REFERENCES students (id),
    academic_year_id bigint NOT NULL REFERENCES academic_years (id),
    academic_term_id bigint NOT NULL,
    student_class_id bigint NOT NULL REFERENCES student_classes (id),
    study_unit_id text NOT NULL CHECK (btrim(study_unit_id) <> ''),
    schedule_study_unit_id text NOT NULL,
    course_code text NOT NULL CHECK (btrim(course_code) <> ''),
    course_name text NOT NULL,
    credits numeric NOT NULL CHECK (credits >= 0),
    curriculum_group_code text NOT NULL,
    study_program_code text NOT NULL,
    is_non_accumulating boolean NOT NULL,
    is_civic_activity boolean NOT NULL,
    has_score boolean NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    imported_by smallint NOT NULL REFERENCES admin_accounts (id),
    CONSTRAINT course_registrations_term_year_fk FOREIGN KEY (academic_term_id, academic_year_id)
        REFERENCES academic_terms (id, academic_year_id),
    CONSTRAINT course_registrations_student_unit_unique UNIQUE (student_id, study_unit_id)
);
CREATE INDEX course_registrations_term_idx ON student_course_registrations (academic_year_id, academic_term_id);
CREATE INDEX course_registrations_student_term_idx ON student_course_registrations (student_id, academic_term_id);
CREATE INDEX course_registrations_class_idx ON student_course_registrations (student_class_id);
CREATE INDEX course_registrations_course_idx ON student_course_registrations (course_code);

-- +goose Down
DROP TABLE student_course_registrations;
