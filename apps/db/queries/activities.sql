-- Preview and confirm take this lock before reading activity data.
-- name: SerializeActivityImports :exec
SELECT pg_advisory_xact_lock(360, 13);

-- name: ActivityImportTerm :one
SELECT t.id FROM academic_terms t
JOIN academic_years y ON y.id = t.academic_year_id
WHERE y.code = sqlc.arg(year_code) AND t.code = sqlc.arg(term_code)
FOR SHARE OF t;

-- name: CountTermParticipations :one
SELECT count(*) FROM activity_participations p
JOIN school_activities a ON a.id = p.activity_id
WHERE a.academic_term_id = $1;

-- The term's activities, and those of the file the School has moved here from another term.
-- Participations go with their activity (ON DELETE CASCADE).
-- name: DeleteTermActivities :exec
DELETE FROM school_activities WHERE academic_term_id = sqlc.arg(academic_term_id) OR id = ANY (sqlc.arg(ids)::bigint[]);

-- name: InsertSchoolActivity :exec
INSERT INTO school_activities (id, academic_term_id, name, ended_at) VALUES ($1, $2, $3, $4);

-- name: InsertActivityParticipation :exec
INSERT INTO activity_participations (id, activity_id, student_id, registration_status, attendance_status, evidence_status)
VALUES ($1, $2, $3, $4, $5, $6);

-- name: RecordActivityImportAudit :exec
INSERT INTO audit_events (entity_type, entity_id, action, before_data, after_data, admin_id, request_id)
VALUES ('activity_import', $1, 'import_replace', $2, $3, $4, $5);

-- name: ActivityTerms :many
SELECT t.id, t.code AS term_code, y.code AS year_code FROM academic_terms t
JOIN academic_years y ON y.id = t.academic_year_id
WHERE EXISTS (SELECT 1 FROM school_activities a WHERE a.academic_term_id = t.id)
ORDER BY y.code DESC, t.code DESC;

-- Every activity of the term with the student's own participation; joined as in the
-- academic_warning_activity view.
-- name: StudentTermActivities :many
SELECT a.id, a.name, a.ended_at, p.registration_status, p.attendance_status, p.evidence_status,
    EXISTS (SELECT 1 FROM activity_participations x WHERE x.activity_id = a.id AND x.attendance_status = 'present')::boolean AS attendance_recorded,
    coalesce(p.attendance_status = 'present' AND p.evidence_status IN ('approved', 'pending'), false)::boolean AS joined
FROM school_activities a
LEFT JOIN activity_participations p ON p.activity_id = a.id AND p.student_id = sqlc.arg(student_id)
WHERE a.academic_term_id = sqlc.arg(academic_term_id)
ORDER BY a.ended_at DESC, a.id;
