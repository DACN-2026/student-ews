-- +goose Up
-- Activity data of the School, only what the warnings need. It is replaced term by term by each
-- import and never edited here. Ids are the School's own.
CREATE TABLE school_activities (
    id bigint PRIMARY KEY,
    academic_term_id bigint NOT NULL REFERENCES academic_terms (id),
    name text NOT NULL,
    ended_at timestamptz NOT NULL
);
CREATE INDEX school_activities_term_idx ON school_activities (academic_term_id, ended_at);

CREATE TABLE activity_participations (
    id bigint PRIMARY KEY,
    activity_id bigint NOT NULL REFERENCES school_activities (id) ON DELETE CASCADE,
    student_id bigint NOT NULL REFERENCES students (id),
    registration_status text NOT NULL,
    attendance_status text NOT NULL,
    -- NULL: no evidence submitted.
    evidence_status text CHECK (evidence_status IN ('approved', 'pending', 'rejected')),
    UNIQUE (activity_id, student_id)
);
CREATE INDEX activity_participations_student_idx ON activity_participations (student_id);

-- +goose Down
DROP TABLE activity_participations;
DROP TABLE school_activities;
