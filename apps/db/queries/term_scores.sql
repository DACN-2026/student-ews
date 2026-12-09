-- Score finalization of a term (SPEC 08 §6).
-- name: TermScoreFinalization :one
SELECT t.id, t.academic_year_id, y.code AS year_code, t.code AS term_code, t.is_current, t.scores_finalized_at,
    coalesce(nullif(a.full_name, ''), a.username, '')::text AS finalized_by_name
FROM academic_terms t
JOIN academic_years y ON y.id = t.academic_year_id
LEFT JOIN admin_accounts a ON a.id = t.scores_finalized_by
WHERE t.id = $1;

-- name: LockTermScoreFinalization :one
SELECT id, scores_finalized_at, scores_finalized_by FROM academic_terms WHERE id = $1 FOR UPDATE;

-- What a term still lacks before its scores are finalized: students with accumulating attempts
-- awaiting a score, source summaries with a term GPA of 0, and registered students without one.
-- name: TermScoreFinalizationCheck :one
WITH target AS (SELECT sqlc.arg(academic_term_id)::bigint AS id), regs AS (
    SELECT r.student_id,
        bool_or(r.result_status IN ('PENDING', 'UNRECORDED') AND NOT r.is_non_accumulating AND NOT r.is_civic_activity) AS pending
    FROM student_course_registrations r WHERE r.academic_term_id = (SELECT id FROM target)
    GROUP BY r.student_id
), results AS (
    SELECT tr.student_id, tr.term_gpa_4 FROM student_term_results tr WHERE tr.academic_term_id = (SELECT id FROM target)
)
SELECT (SELECT count(*) FROM regs)::bigint AS registered_students,
    (SELECT count(*) FROM regs WHERE pending)::bigint AS pending_students,
    (SELECT count(*) FROM results)::bigint AS term_results,
    (SELECT count(*) FROM results WHERE term_gpa_4 = 0)::bigint AS zero_gpa_students,
    (SELECT count(*) FROM regs WHERE regs.student_id NOT IN (SELECT student_id FROM results))::bigint AS without_term_result;

-- name: FinalizeTermScores :one
UPDATE academic_terms SET scores_finalized_at = now(), scores_finalized_by = sqlc.arg(actor) WHERE id = sqlc.arg(id)
RETURNING id, scores_finalized_at, scores_finalized_by;

-- name: ReopenTermScores :one
UPDATE academic_terms SET scores_finalized_at = NULL, scores_finalized_by = NULL WHERE id = $1
RETURNING id, scores_finalized_at, scores_finalized_by;

-- The latest main term whose scores are finalized, where statistics on scores can be read; the
-- summer term HK03 holds few students and is skipped.
-- name: LatestFinalizedTerm :one
SELECT t.id, t.academic_year_id, y.code AS year_code, t.code AS term_code
FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id
WHERE t.scores_finalized_at IS NOT NULL AND t.code <> 'HK03'
ORDER BY y.code DESC, t.code DESC LIMIT 1;

-- name: FinalizedTermIDs :many
SELECT id FROM academic_terms WHERE scores_finalized_at IS NOT NULL;

-- name: RecordTermScoreAudit :exec
INSERT INTO audit_events (entity_type, entity_id, action, before_data, after_data, admin_id, request_id)
VALUES ('academic_term_scores', $1, $2, $3, $4, $5, $6);
