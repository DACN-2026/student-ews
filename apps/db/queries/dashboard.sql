-- Facts of the last main terms up to a term, one row per term (SPEC 14 §4.6); the summer term HK03 is
-- left out. The population of a term is
-- the active students of cohorts enrolled by its academic year, as in StudentsForStatistics; "active"
-- repeats profile(): in class and StudyStatusID (detail before overview, default "1") equal to "1".
-- The class and study program filters match the statistics report of the same scope.
-- name: DashboardTermTrends :many
WITH target AS (
    SELECT y.code AS year_code, t.code AS term_code
    FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id
    WHERE t.id = sqlc.arg(academic_term_id)
), terms AS (
    SELECT t.id, t.academic_year_id, t.code AS term_code, y.code AS year_code, t.scores_finalized_at IS NOT NULL AS finalized
    FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id, target
    WHERE (y.code, t.code) <= (target.year_code, target.term_code) AND t.code <> 'HK03'
    ORDER BY y.code DESC, t.code DESC
    LIMIT sqlc.arg(term_limit)::integer
), active AS (
    SELECT s.id, s.student_class_id, h.enroll_year
    FROM students s
    LEFT JOIN cohorts h ON h.id = s.cohort_id
    WHERE s.is_in_class AND coalesce(
        CASE WHEN jsonb_typeof(s.detail_data->'StudyStatusID') = 'string' THEN nullif(btrim(s.detail_data->>'StudyStatusID'), '') END,
        CASE WHEN jsonb_typeof(s.overview_data->'StudyStatusID') = 'string' THEN nullif(btrim(s.overview_data->>'StudyStatusID'), '') END,
        '1') = '1'
    AND (sqlc.narg(student_class_id)::bigint IS NULL OR s.student_class_id = sqlc.narg(student_class_id))
    AND (sqlc.narg(program_code)::text IS NULL OR coalesce(
        CASE WHEN jsonb_typeof(s.detail_data->'StudyProgramID') = 'string' THEN nullif(btrim(s.detail_data->>'StudyProgramID'), '') END,
        CASE WHEN jsonb_typeof(s.overview_data->'StudyProgramID') = 'string' THEN nullif(btrim(s.overview_data->>'StudyProgramID'), '') END,
        '') = sqlc.narg(program_code))
), pop AS (
    SELECT tm.id AS term_id, a.id AS student_id
    FROM terms tm JOIN active a ON a.enroll_year IS NULL OR a.enroll_year <= substring(tm.year_code, 1, 4)::integer
    WHERE access_record_visible(sqlc.narg(scope_account_id)::smallint, a.student_class_id, tm.academic_year_id)
)
SELECT tm.id AS academic_term_id, tm.academic_year_id, tm.year_code::text AS year_code, tm.term_code::text AS term_code,
    count(p.student_id)::bigint AS students,
    -- Scores and summaries of a term not finalized are placeholders (SPEC 08 §6).
    tm.finalized::boolean AS scores_finalized,
    count(tr.id) FILTER (WHERE tm.finalized)::bigint AS with_term_result,
    count(tr.term_gpa_4) FILTER (WHERE tm.finalized)::bigint AS with_term_gpa,
    coalesce(sum(tr.term_gpa_4) FILTER (WHERE tm.finalized), 0)::float8 AS term_gpa_sum,
    count(tr.cumulative_gpa_4) FILTER (WHERE tm.finalized)::bigint AS with_cumulative_gpa,
    coalesce(sum(tr.cumulative_gpa_4) FILTER (WHERE tm.finalized), 0)::float8 AS cumulative_gpa_sum,
    count(cs.score)::bigint AS with_conduct_score,
    coalesce(sum(cs.score), 0)::float8 AS conduct_score_sum,
    EXISTS (SELECT 1 FROM academic_warning_runs r WHERE r.academic_term_id = tm.id)::boolean AS has_warning_run,
    -- A run of a term not finalized is an early screening without the score criteria (SPEC 09 §5).
    coalesce((SELECT r.scores_finalized FROM academic_warning_runs r WHERE r.academic_term_id = tm.id
        ORDER BY r.created_at DESC, r.id DESC LIMIT 1), false)::boolean AS warning_scores_finalized,
    -- Students per warning level 0–4 (SPEC 09 §3).
    ARRAY[count(w.id) FILTER (WHERE w.level = 0), count(w.id) FILTER (WHERE w.level = 1), count(w.id) FILTER (WHERE w.level = 2),
        count(w.id) FILTER (WHERE w.level = 3), count(w.id) FILTER (WHERE w.level = 4)]::bigint[] AS warning_levels,
    -- Students at level 3 (at risk) or 4 (violated) of the warning criteria (SPEC 09 §3).
    count(w.id) FILTER (WHERE w.level >= 3)::bigint AS flagged
FROM terms tm
LEFT JOIN pop p ON p.term_id = tm.id
LEFT JOIN student_term_results tr ON tr.student_id = p.student_id AND tr.academic_term_id = tm.id
LEFT JOIN LATERAL (
    SELECT (c.source_data->>'LastScore')::numeric AS score FROM student_conduct_scores c
    WHERE c.student_id = p.student_id AND c.academic_term_id = tm.id AND jsonb_typeof(c.source_data->'LastScore') = 'number'
) cs ON true
LEFT JOIN academic_warning_assessments w ON w.student_id = p.student_id AND w.academic_term_id = tm.id
GROUP BY tm.id, tm.academic_year_id, tm.year_code, tm.term_code, tm.finalized
ORDER BY tm.year_code, tm.term_code;

-- The latest main term before a term whose scores are finalized: the results of a term not
-- finalized are read there (SPEC 14 §4.1).
-- name: LatestFinalizedTermBefore :one
SELECT t.id, t.academic_year_id, y.code AS year_code, t.code AS term_code
FROM academic_terms t
JOIN academic_years y ON y.id = t.academic_year_id
CROSS JOIN (SELECT y2.code AS year_code, t2.code AS term_code FROM academic_terms t2 JOIN academic_years y2 ON y2.id = t2.academic_year_id WHERE t2.id = sqlc.arg(academic_term_id)) target
WHERE t.scores_finalized_at IS NOT NULL AND t.code <> 'HK03' AND (y.code, t.code) < (target.year_code, target.term_code)
ORDER BY y.code DESC, t.code DESC
LIMIT 1;

-- The latest main term up to a term whose scores are finalized and which has a framework completion
-- run: the framework block of the dashboard reads its stored results (SPEC 14 §10.3).
-- name: LatestCurriculumProgressTermUpTo :one
SELECT t.id, t.academic_year_id, y.code AS year_code, t.code AS term_code
FROM academic_terms t
JOIN academic_years y ON y.id = t.academic_year_id
CROSS JOIN (SELECT y2.code AS year_code, t2.code AS term_code FROM academic_terms t2 JOIN academic_years y2 ON y2.id = t2.academic_year_id WHERE t2.id = sqlc.arg(academic_term_id)) target
WHERE t.scores_finalized_at IS NOT NULL AND t.code <> 'HK03' AND (y.code, t.code) <= (target.year_code, target.term_code)
AND EXISTS (SELECT 1 FROM curriculum_progress_runs r WHERE r.academic_term_id = t.id)
ORDER BY y.code DESC, t.code DESC
LIMIT 1;
