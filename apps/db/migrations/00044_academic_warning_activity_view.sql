-- +goose Up
-- The activities of the assessed term held by the time of the run, and how many of them the student
-- joined. An activity nobody was marked present at has no attendance yet and is left out. Joining
-- means present with evidence that was not rejected.
CREATE VIEW academic_warning_activity AS
SELECT a.id AS assessment_id, count(h.id)::int AS held, count(p.id)::int AS joined
FROM academic_warning_assessments a
LEFT JOIN school_activities h ON h.academic_term_id = a.academic_term_id AND h.ended_at <= a.updated_at
    AND EXISTS (SELECT 1 FROM activity_participations x WHERE x.activity_id = h.id AND x.attendance_status = 'present')
LEFT JOIN activity_participations p ON p.activity_id = h.id AND p.student_id = a.student_id
    AND p.attendance_status = 'present' AND p.evidence_status IN ('approved', 'pending')
GROUP BY a.id;

-- What the conduct score and the activities add to each result. review_priority is the label shown
-- for either of them; the level depends on neither.
CREATE VIEW academic_warning_support AS
SELECT w.assessment_id, w.conduct_term_id, w.score,
    w.review_priority AS conduct_priority, v.held AS activity_held, v.joined AS activity_joined,
    x.activity_priority, (w.review_priority OR x.activity_priority) AS review_priority
FROM academic_warning_conduct w
JOIN academic_warning_activity v ON v.assessment_id = w.assessment_id
JOIN academic_warning_assessments a ON a.id = w.assessment_id
CROSS JOIN LATERAL (SELECT coalesce(a.level IN (1, 2) AND v.held > 0 AND v.joined = 0, false) AS activity_priority) x;

-- +goose Down
DROP VIEW academic_warning_support;
DROP VIEW academic_warning_activity;
