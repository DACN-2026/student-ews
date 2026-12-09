-- +goose Up
CREATE TABLE student_course_scores (
    registration_id bigint PRIMARY KEY REFERENCES student_course_registrations (id),
    score_10 numeric CHECK (score_10 BETWEEN 0 AND 10),
    score_4 numeric CHECK (score_4 BETWEEN 0 AND 4),
    letter_grade text CHECK (btrim(letter_grade) <> ''),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    imported_by smallint NOT NULL REFERENCES admin_accounts (id)
);

-- Source term summaries, kept as exported; the application does not recompute them.
CREATE TABLE student_term_results (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id bigint NOT NULL REFERENCES students (id),
    academic_year_id bigint NOT NULL REFERENCES academic_years (id),
    academic_term_id bigint NOT NULL,
    student_class_id bigint NOT NULL REFERENCES student_classes (id),
    term_gpa_4 numeric CHECK (term_gpa_4 BETWEEN 0 AND 4),
    term_gpa_10 numeric CHECK (term_gpa_10 BETWEEN 0 AND 10),
    term_passed_credits numeric CHECK (term_passed_credits >= 0),
    cumulative_gpa_4 numeric CHECK (cumulative_gpa_4 BETWEEN 0 AND 4),
    cumulative_gpa_10 numeric CHECK (cumulative_gpa_10 BETWEEN 0 AND 10),
    cumulative_passed_credits numeric CHECK (cumulative_passed_credits >= 0),
    cumulative_studied_credits numeric CHECK (cumulative_studied_credits >= 0),
    classification text CHECK (btrim(classification) <> ''),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    imported_by smallint NOT NULL REFERENCES admin_accounts (id),
    CONSTRAINT term_results_term_year_fk FOREIGN KEY (academic_term_id, academic_year_id)
        REFERENCES academic_terms (id, academic_year_id),
    CONSTRAINT term_results_student_term_unique UNIQUE (student_id, academic_term_id)
);
CREATE INDEX term_results_term_idx ON student_term_results (academic_year_id, academic_term_id);
CREATE INDEX term_results_class_idx ON student_term_results (student_class_id);

-- +goose Down
DROP TABLE student_term_results;
DROP TABLE student_course_scores;
