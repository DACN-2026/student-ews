-- +goose Up
-- Framework completion is evaluated by a run on a finalized term and kept per student and term;
-- statistics read the stored results (SPEC 11 v2 §5).
CREATE TABLE curriculum_progress_runs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    academic_year_id bigint NOT NULL REFERENCES academic_years (id),
    academic_term_id bigint NOT NULL,
    cohort_ids bigint[] NOT NULL DEFAULT '{}',
    student_class_ids bigint[] NOT NULL DEFAULT '{}',
    student_count integer NOT NULL CHECK (student_count >= 0),
    status_counts jsonb NOT NULL CHECK (jsonb_typeof(status_counts) = 'object'),
    created_by smallint NOT NULL REFERENCES admin_accounts (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT curriculum_progress_runs_term_year_fk FOREIGN KEY (academic_term_id, academic_year_id)
        REFERENCES academic_terms (id, academic_year_id)
);
CREATE INDEX curriculum_progress_runs_term_idx ON curriculum_progress_runs (academic_term_id, created_at DESC);

CREATE TABLE curriculum_progress_assessments (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id bigint NOT NULL REFERENCES students (id),
    academic_year_id bigint NOT NULL REFERENCES academic_years (id),
    academic_term_id bigint NOT NULL,
    run_id bigint NOT NULL REFERENCES curriculum_progress_runs (id),
    student_class_id bigint REFERENCES student_classes (id),
    cohort_id bigint REFERENCES cohorts (id),
    is_active boolean NOT NULL,
    study_program_code text NOT NULL,
    program_status text NOT NULL,
    -- COMMON compares with the framework's common part, TRACK with the common part and the track.
    scope text CHECK (scope IN ('COMMON', 'TRACK')),
    track text NOT NULL,
    framework_code text NOT NULL,
    status text NOT NULL CHECK (status IN ('COMPLETED', 'IN_PROGRESS', 'UNDETERMINED', 'NO_DATA')),
    evaluation_semester smallint,
    counted_credits double precision NOT NULL,
    graduation_credits double precision,
    common_counted_credits double precision NOT NULL,
    common_required_credits double precision NOT NULL,
    track_counted_credits double precision NOT NULL,
    track_required_credits double precision NOT NULL,
    passed_credits double precision NOT NULL,
    in_progress_credits double precision NOT NULL,
    remaining_required integer NOT NULL,
    remaining_groups integer NOT NULL,
    data_issues integer NOT NULL,
    detail jsonb NOT NULL CHECK (jsonb_typeof(detail) = 'object'),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT curriculum_progress_assessments_term_year_fk FOREIGN KEY (academic_term_id, academic_year_id)
        REFERENCES academic_terms (id, academic_year_id),
    UNIQUE (student_id, academic_term_id)
);
CREATE INDEX curriculum_progress_assessments_term_idx ON curriculum_progress_assessments (academic_term_id);
CREATE INDEX curriculum_progress_assessments_cohort_idx ON curriculum_progress_assessments (cohort_id, evaluation_semester);

-- +goose Down
DROP TABLE curriculum_progress_assessments;
DROP TABLE curriculum_progress_runs;
