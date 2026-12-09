-- +goose Up
-- Courses the source credits without a study unit (spec 08 §3.4): TRANSFER (DiemChuyenMien=R),
-- EXEMPT (M), and RECOGNIZED (a scored row inside a term but outside any study unit).
CREATE TABLE student_course_recognitions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id bigint NOT NULL REFERENCES students (id),
    kind text NOT NULL CHECK (kind IN ('TRANSFER', 'EXEMPT', 'RECOGNIZED')),
    academic_year_id bigint REFERENCES academic_years (id),
    academic_term_id bigint,
    course_code text NOT NULL CHECK (btrim(course_code) <> ''),
    course_name text NOT NULL,
    credits numeric NOT NULL CHECK (credits >= 0),
    curriculum_group_code text NOT NULL,
    study_program_code text NOT NULL,
    is_non_accumulating boolean NOT NULL,
    score_10 numeric CHECK (score_10 BETWEEN 0 AND 10),
    score_4 numeric CHECK (score_4 BETWEEN 0 AND 4),
    letter_grade text NOT NULL CHECK (btrim(letter_grade) <> ''),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    imported_by smallint NOT NULL REFERENCES admin_accounts (id),
    CONSTRAINT course_recognitions_term_year_fk FOREIGN KEY (academic_term_id, academic_year_id)
        REFERENCES academic_terms (id, academic_year_id),
    -- Only RECOGNIZED rows sit in a term; EXEMPT rows carry no score, the others always do.
    CONSTRAINT course_recognitions_term_check CHECK (
        (kind = 'RECOGNIZED') = (academic_term_id IS NOT NULL) AND (academic_term_id IS NULL) = (academic_year_id IS NULL)),
    CONSTRAINT course_recognitions_score_check CHECK (
        kind = 'EXEMPT' AND score_10 IS NULL AND score_4 IS NULL
        OR kind <> 'EXEMPT' AND score_10 IS NOT NULL AND score_4 IS NOT NULL),
    CONSTRAINT course_recognitions_student_course_unique UNIQUE (student_id, course_code)
);
CREATE INDEX course_recognitions_course_idx ON student_course_recognitions (course_code);

-- +goose Down
DROP TABLE student_course_recognitions;
