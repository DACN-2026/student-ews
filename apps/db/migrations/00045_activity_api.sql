-- +goose Up
-- Activity data is read from the activity-management system's API when it is needed and is no
-- longer stored. A run keeps what it counted: the activities of the term held by then and how many
-- of them the student joined. Results already stored keep the counts the view gave them.
ALTER TABLE academic_warning_assessments
    ADD COLUMN activity_held integer NOT NULL DEFAULT 0 CHECK (activity_held >= 0),
    ADD COLUMN activity_joined integer NOT NULL DEFAULT 0 CHECK (activity_joined >= 0);

UPDATE academic_warning_assessments a SET activity_held = v.held, activity_joined = v.joined
FROM academic_warning_activity v WHERE v.assessment_id = a.id AND (v.held, v.joined) <> (0, 0);

DROP VIEW academic_warning_support;
DROP VIEW academic_warning_activity;
DROP TABLE activity_participations;
DROP TABLE school_activities;

-- What the conduct score and the activities add to each result. review_priority is the label shown
-- for either of them; the level depends on neither.
CREATE VIEW academic_warning_support AS
SELECT w.assessment_id, w.conduct_term_id, w.score,
    w.review_priority AS conduct_priority, a.activity_held, a.activity_joined,
    x.activity_priority, (w.review_priority OR x.activity_priority) AS review_priority
FROM academic_warning_conduct w
JOIN academic_warning_assessments a ON a.id = w.assessment_id
CROSS JOIN LATERAL (SELECT coalesce(a.level IN (1, 2) AND a.activity_held > 0 AND a.activity_joined = 0, false) AS activity_priority) x;

-- +goose Down
-- The activity tables come back empty; import the activity data again after this.
DROP VIEW academic_warning_support;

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
    evidence_status text CHECK (evidence_status IN ('approved', 'pending', 'rejected')),
    UNIQUE (activity_id, student_id)
);
CREATE INDEX activity_participations_student_idx ON activity_participations (student_id);

CREATE VIEW academic_warning_activity AS
SELECT a.id AS assessment_id, count(h.id)::int AS held, count(p.id)::int AS joined
FROM academic_warning_assessments a
LEFT JOIN school_activities h ON h.academic_term_id = a.academic_term_id AND h.ended_at <= a.updated_at
    AND EXISTS (SELECT 1 FROM activity_participations x WHERE x.activity_id = h.id AND x.attendance_status = 'present')
LEFT JOIN activity_participations p ON p.activity_id = h.id AND p.student_id = a.student_id
    AND p.attendance_status = 'present' AND p.evidence_status IN ('approved', 'pending')
GROUP BY a.id;

CREATE VIEW academic_warning_support AS
SELECT w.assessment_id, w.conduct_term_id, w.score,
    w.review_priority AS conduct_priority, v.held AS activity_held, v.joined AS activity_joined,
    x.activity_priority, (w.review_priority OR x.activity_priority) AS review_priority
FROM academic_warning_conduct w
JOIN academic_warning_activity v ON v.assessment_id = w.assessment_id
JOIN academic_warning_assessments a ON a.id = w.assessment_id
CROSS JOIN LATERAL (SELECT coalesce(a.level IN (1, 2) AND v.held > 0 AND v.joined = 0, false) AS activity_priority) x;

ALTER TABLE academic_warning_assessments DROP COLUMN activity_held, DROP COLUMN activity_joined;
