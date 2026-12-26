-- name: ListAcademicWarningCriteriaSets :many
SELECT * FROM academic_warning_criteria_sets ORDER BY is_default DESC, code;

-- name: ListAcademicWarningCriteria :many
SELECT * FROM academic_warning_criteria ORDER BY criteria_set_id, sort_order, id;

-- name: GetAcademicWarningCriteriaSet :one
SELECT * FROM academic_warning_criteria_sets WHERE id = $1;

-- name: LockAcademicWarningCriteriaSet :one
SELECT * FROM academic_warning_criteria_sets WHERE id = $1 FOR UPDATE;

-- name: AcademicWarningCriteriaBySet :many
SELECT * FROM academic_warning_criteria WHERE criteria_set_id = $1 ORDER BY sort_order, id;

-- name: CreateAcademicWarningCriteriaSet :one
INSERT INTO academic_warning_criteria_sets (code, name, description, conduct_score_threshold)
VALUES ($1, $2, $3, $4)
RETURNING *;

-- name: UpdateAcademicWarningCriteriaSet :one
UPDATE academic_warning_criteria_sets
SET code = $2, name = $3, description = $4, conduct_score_threshold = $5, updated_at = now()
WHERE id = $1
RETURNING *;

-- name: DeleteAcademicWarningCriteriaBySet :exec
DELETE FROM academic_warning_criteria WHERE criteria_set_id = $1;

-- name: InsertAcademicWarningCriterion :exec
INSERT INTO academic_warning_criteria (criteria_set_id, criterion_type, params, is_enabled, sort_order)
VALUES ($1, $2, $3, $4, $5);

-- name: DeleteAcademicWarningCriteriaSet :exec
DELETE FROM academic_warning_criteria_sets WHERE id = $1;

-- name: AcademicWarningCriteriaSetUsed :one
SELECT EXISTS (SELECT 1 FROM academic_warning_runs WHERE criteria_set_id = $1);

-- name: ClearDefaultAcademicWarningCriteriaSet :exec
UPDATE academic_warning_criteria_sets SET is_default = false, updated_at = now() WHERE is_default AND id <> $1;

-- name: SetDefaultAcademicWarningCriteriaSet :one
UPDATE academic_warning_criteria_sets SET is_default = true, updated_at = now() WHERE id = $1 RETURNING *;

-- name: RecordAcademicWarningAudit :exec
INSERT INTO audit_events (entity_type, entity_id, action, before_data, after_data, admin_id, request_id)
VALUES ($1, $2, $3, $4, $5, $6, $7);

-- name: AcademicWarningTerm :one
SELECT t.id, t.academic_year_id, t.code AS term_code, y.code AS year_code, (t.scores_finalized_at IS NOT NULL)::boolean AS scores_finalized
FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id
WHERE t.id = $1;

-- Facts for every student in scope of a term evaluation (SPEC 09 §4). Terms are ordered by
-- "<year code>/<term code>"; only registrations up to the evaluated term are considered.
-- name: AcademicWarningFacts :many
WITH target AS (
    SELECT t.id, y.code || '/' || t.code AS term_key, y.code AS year_code, ltrim(regexp_replace(t.code, '[^0-9]', '', 'g'), '0') AS term_no,
        t.scores_finalized_at IS NOT NULL AS finalized
    FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id
    WHERE t.id = sqlc.arg(academic_term_id)
), regs AS (
    SELECT r.id, r.student_id, r.academic_term_id, r.course_code, r.credits,
        CASE WHEN r.result_status = 'NO_RESULT' AND t.scores_finalized_at IS NULL THEN 'PENDING' ELSE r.result_status END AS result_status,
        r.is_non_accumulating OR r.is_civic_activity AS excluded, y.code || '/' || t.code AS term_key
    FROM student_course_registrations r
    JOIN academic_terms t ON t.id = r.academic_term_id
    JOIN academic_years y ON y.id = t.academic_year_id
    WHERE y.code || '/' || t.code <= (SELECT term_key FROM target)
), current_term AS (
    SELECT student_id, count(*) AS registration_count,
        coalesce(sum(credits) FILTER (WHERE NOT excluded), 0) AS registered_credits,
        coalesce(sum(credits) FILTER (WHERE NOT excluded AND result_status IN ('FAILED', 'ABSENT')), 0) AS failed_credits,
        coalesce(sum(credits) FILTER (WHERE NOT excluded AND result_status IN ('PENDING', 'UNRECORDED')), 0) AS pending_credits
    FROM regs WHERE academic_term_id = (SELECT id FROM target)
    GROUP BY student_id
), history AS (
    SELECT student_id, min(term_key) AS first_term_key, bool_or(term_key < (SELECT term_key FROM target)) AS has_earlier
    FROM regs GROUP BY student_id
), status_decision AS (
    -- The latest leave (3), return (4), dismissal (5) or withdrawal (7) up to the evaluated term.
    SELECT DISTINCT ON (d.student_id) d.student_id, d.decision_type_id
    FROM student_decisions d
    JOIN academic_terms t ON t.id = d.academic_term_id
    JOIN academic_years y ON y.id = t.academic_year_id
    WHERE d.decision_type_id IN (3, 4, 5, 7) AND y.code || '/' || t.code <= (SELECT term_key FROM target)
    ORDER BY d.student_id, y.code DESC, t.code DESC, d.sign_date DESC, d.id DESC
), active AS (
    SELECT s.id FROM students s
    LEFT JOIN status_decision d ON d.student_id = s.id
    -- Without one, the stored status; a status taken from a later decision does not reach back.
    WHERE s.is_in_class AND coalesce(d.decision_type_id = 4,
        s.detail_data->>'StudyStatusSource' = 'decision'
        OR coalesce(nullif(btrim(s.detail_data->>'StudyStatusID'), ''), nullif(btrim(s.overview_data->>'StudyStatusID'), ''), '1') = '1')
), population AS (
    SELECT student_id FROM current_term
    UNION SELECT student_id FROM student_term_results WHERE academic_term_id = (SELECT id FROM target)
    -- Students who stopped registering are only in scope once the term has registration data.
    UNION SELECT h.student_id FROM history h JOIN active a ON a.id = h.student_id WHERE h.has_earlier AND EXISTS (SELECT 1 FROM current_term)
)
SELECT s.id AS student_id,
    coalesce(tr.student_class_id, s.student_class_id, 0)::bigint AS student_class_id,
    (s.id IN (SELECT id FROM active))::boolean AS is_active,
    coalesce(ct.registration_count, 0)::bigint AS registration_count,
    coalesce(ct.registered_credits, 0)::float8 AS registered_credits,
    coalesce(ct.failed_credits, 0)::float8 AS failed_credits,
    coalesce(ct.pending_credits, 0)::float8 AS pending_credits,
    coalesce(h.has_earlier, false)::boolean AS has_earlier_registration,
    coalesce(h.first_term_key = (SELECT term_key FROM target), false)::boolean AS is_first_term,
    -- Source summaries of a term not finalized are placeholders (SPEC 08 §6) and are not read.
    (SELECT finalized FROM target)::boolean AS scores_finalized,
    (CASE WHEN (SELECT finalized FROM target) THEN tr.term_gpa_4 END)::numeric AS term_gpa_4,
    (CASE WHEN (SELECT finalized FROM target) THEN tr.cumulative_gpa_4 END)::numeric AS cumulative_gpa_4,
    (CASE WHEN (SELECT finalized FROM target) THEN tr.cumulative_passed_credits END)::numeric AS cumulative_passed_credits,
    EXISTS (SELECT 1 FROM student_decisions d WHERE d.student_id = s.id AND d.academic_term_id = (SELECT id FROM target) AND NOT d.is_academic_warning)::boolean AS has_term_decision,
    -- Warning decisions are issued in a later term and name the evaluated term, e.g. "Cảnh báo học vụ(HK 2, 2024-2025)".
    EXISTS (SELECT 1 FROM student_decisions d WHERE d.student_id = s.id AND d.is_academic_warning
        AND academic_warning_decision_term(d.source_data->>'FullText') = ARRAY[(SELECT term_no FROM target), (SELECT year_code FROM target)])::boolean AS has_official_warning
FROM population p
JOIN students s ON s.id = p.student_id
LEFT JOIN current_term ct ON ct.student_id = s.id
LEFT JOIN history h ON h.student_id = s.id
LEFT JOIN student_term_results tr ON tr.student_id = s.id AND tr.academic_term_id = (SELECT id FROM target)
LEFT JOIN student_classes sc ON sc.id = coalesce(tr.student_class_id, s.student_class_id)
-- An empty cohort or class list means every cohort or class; both are read from the class of the term.
WHERE (cardinality(sqlc.arg(cohort_ids)::bigint[]) = 0 OR sc.cohort_id = ANY (sqlc.arg(cohort_ids)::bigint[]))
AND (cardinality(sqlc.arg(student_class_ids)::bigint[]) = 0 OR sc.id = ANY (sqlc.arg(student_class_ids)::bigint[]))
ORDER BY s.student_id;

-- Attempts up to the evaluated term of students with a failed one, oldest first, for the debt
-- check (SPEC 09 §4.2). Non-accumulating and civic activity attempts never count.
-- name: AcademicWarningDebtAttempts :many
WITH target AS (
    SELECT y.code || '/' || t.code AS term_key
    FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id
    WHERE t.id = sqlc.arg(academic_term_id)
), regs AS (
    SELECT r.id, r.student_id, r.course_code, r.course_name, r.credits, r.result_status, r.study_program_code, y.code || '/' || t.code AS term_key
    FROM student_course_registrations r
    JOIN academic_terms t ON t.id = r.academic_term_id
    JOIN academic_years y ON y.id = t.academic_year_id
    WHERE NOT r.is_non_accumulating AND NOT r.is_civic_activity
    AND y.code || '/' || t.code <= (SELECT term_key FROM target)
)
SELECT student_id, course_code, course_name, credits::float8 AS credits, result_status, study_program_code, term_key::text AS term_key
FROM regs
WHERE student_id IN (SELECT student_id FROM regs WHERE result_status IN ('FAILED', 'ABSENT'))
ORDER BY student_id, term_key, id;

-- Transfers and exemptions have no term and always count; a recognition inside a term counts up
-- to the evaluated term.
-- name: AcademicWarningRecognitions :many
SELECT r.student_id, r.kind, r.course_code, r.course_name, r.credits::float8 AS credits
FROM student_course_recognitions r
LEFT JOIN academic_terms t ON t.id = r.academic_term_id
LEFT JOIN academic_years y ON y.id = r.academic_year_id
WHERE NOT r.is_non_accumulating
AND (r.academic_term_id IS NULL OR y.code || '/' || t.code <= (
    SELECT ty.code || '/' || tt.code FROM academic_terms tt JOIN academic_years ty ON ty.id = tt.academic_year_id WHERE tt.id = sqlc.arg(academic_term_id)))
ORDER BY r.student_id, r.course_code;

-- name: CreateAcademicWarningRun :one
INSERT INTO academic_warning_runs (academic_year_id, academic_term_id, criteria_set_id, criteria_snapshot, student_count, level_counts, created_by, cohort_ids, student_class_ids, scores_finalized, copy_source_term_id, copied_criteria)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
RETURNING *;

-- Terms before a term whose scores are finalized and which have results of a run on finalized
-- scores, newest first: the sources an early run may copy the score criteria from (SPEC 09 §5.1).
-- name: AcademicWarningCopySources :many
SELECT t.id AS academic_term_id, t.academic_year_id, y.code AS year_code, t.code AS term_code, count(a.id)::bigint AS student_count
FROM academic_terms t
JOIN academic_years y ON y.id = t.academic_year_id
JOIN academic_warning_assessments a ON a.academic_term_id = t.id
JOIN academic_warning_runs r ON r.id = a.run_id AND r.scores_finalized
CROSS JOIN (SELECT y2.code AS year_code, t2.code AS term_code FROM academic_terms t2 JOIN academic_years y2 ON y2.id = t2.academic_year_id WHERE t2.id = sqlc.arg(academic_term_id)) target
WHERE t.scores_finalized_at IS NOT NULL AND (y.code, t.code) < (target.year_code, target.term_code)
GROUP BY t.id, t.academic_year_id, y.code, t.code
ORDER BY y.code DESC, t.code DESC
LIMIT 20;

-- Stored results of a term evaluated on finalized scores, the ones a run may copy from.
-- name: AcademicWarningSourceAssessments :many
SELECT a.id, a.student_id, a.run_id, a.evidence
FROM academic_warning_assessments a
JOIN academic_warning_runs r ON r.id = a.run_id AND r.scores_finalized
WHERE a.academic_term_id = $1;

-- A run replaces the computed figures of a student's term and keeps its review (SPEC 09 §5).
-- name: UpsertAcademicWarningAssessment :exec
INSERT INTO academic_warning_assessments (student_id, academic_year_id, academic_term_id, run_id, student_class_id, level, score, at_risk_count, evidence, has_official_warning, activity_held, activity_joined)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
ON CONFLICT (student_id, academic_term_id) DO UPDATE
SET run_id = EXCLUDED.run_id, student_class_id = EXCLUDED.student_class_id, level = EXCLUDED.level, score = EXCLUDED.score, at_risk_count = EXCLUDED.at_risk_count,
    evidence = EXCLUDED.evidence, has_official_warning = EXCLUDED.has_official_warning, activity_held = EXCLUDED.activity_held,
    activity_joined = EXCLUDED.activity_joined, updated_at = now();

-- Students of the run scope no longer evaluated in the term lose their earlier result.
-- name: DeleteStaleAcademicWarningAssessments :exec
DELETE FROM academic_warning_assessments a
WHERE a.academic_term_id = sqlc.arg(academic_term_id)
AND NOT (a.student_id = ANY (sqlc.arg(student_ids)::bigint[]))
AND (cardinality(sqlc.arg(cohort_ids)::bigint[]) = 0 OR EXISTS (
    SELECT 1 FROM student_classes sc WHERE sc.id = a.student_class_id AND sc.cohort_id = ANY (sqlc.arg(cohort_ids)::bigint[])))
AND (cardinality(sqlc.arg(student_class_ids)::bigint[]) = 0 OR a.student_class_id = ANY (sqlc.arg(student_class_ids)::bigint[]));

-- name: ListAcademicWarningRuns :many
SELECT sqlc.embed(r), y.code AS year_code, t.code AS term_code, cs.code AS criteria_set_code, cs.name AS criteria_set_name,
    array(SELECT c.code FROM cohorts c WHERE c.id = ANY (r.cohort_ids) ORDER BY c.code)::text[] AS cohort_codes,
    array(SELECT sc.code FROM student_classes sc WHERE sc.id = ANY (r.student_class_ids) ORDER BY sc.code)::text[] AS class_codes,
    coalesce(sy.id, 0)::bigint AS copy_source_year_id, coalesce(sy.code, '')::text AS copy_source_year_code, coalesce(st.code, '')::text AS copy_source_term_code
FROM academic_warning_runs r
JOIN academic_years y ON y.id = r.academic_year_id
JOIN academic_terms t ON t.id = r.academic_term_id
JOIN academic_warning_criteria_sets cs ON cs.id = r.criteria_set_id
LEFT JOIN academic_terms st ON st.id = r.copy_source_term_id
LEFT JOIN academic_years sy ON sy.id = st.academic_year_id
WHERE sqlc.arg(academic_term_id)::bigint = 0 OR r.academic_term_id = sqlc.arg(academic_term_id)
ORDER BY r.created_at DESC, r.id DESC
LIMIT 100;

-- name: ListAcademicWarningAssessments :many
SELECT sqlc.embed(a), s.student_id AS student_code, coalesce(c.code, '')::text AS class_code,
    (SELECT r.scores_finalized FROM academic_warning_runs r WHERE r.id = a.run_id)::boolean AS scores_finalized,
    (SELECT r.criteria_snapshot FROM academic_warning_runs r WHERE r.id = a.run_id)::jsonb AS criteria_snapshot,
coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')::text AS student_name,
    w.score AS conduct_score, coalesce(ct.code, '')::text AS conduct_term_code, coalesce(cy.code, '')::text AS conduct_year_code,
    w.review_priority::boolean AS review_priority, w.conduct_priority::boolean AS conduct_priority,
    w.activity_priority::boolean AS activity_priority, w.activity_held::integer AS activity_held, w.activity_joined::integer AS activity_joined
FROM academic_warning_assessments a
JOIN students s ON s.id = a.student_id
JOIN academic_warning_support w ON w.assessment_id = a.id
LEFT JOIN academic_terms ct ON ct.id = w.conduct_term_id
LEFT JOIN academic_years cy ON cy.id = ct.academic_year_id
LEFT JOIN student_classes c ON c.id = a.student_class_id
WHERE a.academic_term_id = sqlc.arg(academic_term_id)
-- Each filter keeps its own reason of the review label.
AND (NOT sqlc.arg(priority_only)::boolean OR w.conduct_priority)
AND (NOT sqlc.arg(activity_only)::boolean OR w.activity_priority)
-- A level filter of -1 keeps the students without a level.
AND (sqlc.narg(level)::smallint IS NULL OR a.level = sqlc.narg(level) OR sqlc.narg(level) = -1 AND a.level IS NULL)
AND (sqlc.arg(review_status)::text = '' OR a.review_status = sqlc.arg(review_status))
-- No review waits for a student below Chú ý (level 2), unless the conduct score or the activities label the student.
AND (sqlc.arg(review_status)::text <> 'PENDING' OR a.level IS NULL OR a.level >= 2 OR w.review_priority)
-- One criterion above the safe level; level 0 means any level.
AND (sqlc.arg(criterion_type)::text = '' OR EXISTS (SELECT 1 FROM jsonb_array_elements(a.evidence) e
    WHERE e->>'criterion_type' = sqlc.arg(criterion_type) AND (e->>'level')::int > 0
    AND (sqlc.arg(criterion_level)::int = 0 OR (e->>'level')::int = sqlc.arg(criterion_level))))
AND (sqlc.arg(class_code)::text = '' OR c.code = sqlc.arg(class_code))
AND (sqlc.arg(search)::text = '' OR search_text(s.student_id) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR
search_text(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) LIKE '%' || search_text(sqlc.arg(search)) || '%')
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, a.student_class_id, a.academic_year_id)
ORDER BY (a.level >= 3) DESC NULLS LAST, w.review_priority DESC, a.level DESC NULLS LAST, a.score DESC NULLS LAST, a.at_risk_count DESC, s.student_id
LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- name: CountAcademicWarningAssessments :one
SELECT count(*)
FROM academic_warning_assessments a
JOIN students s ON s.id = a.student_id
JOIN academic_warning_support w ON w.assessment_id = a.id
LEFT JOIN student_classes c ON c.id = a.student_class_id
WHERE a.academic_term_id = sqlc.arg(academic_term_id)
-- Each filter keeps its own reason of the review label.
AND (NOT sqlc.arg(priority_only)::boolean OR w.conduct_priority)
AND (NOT sqlc.arg(activity_only)::boolean OR w.activity_priority)
-- A level filter of -1 keeps the students without a level.
AND (sqlc.narg(level)::smallint IS NULL OR a.level = sqlc.narg(level) OR sqlc.narg(level) = -1 AND a.level IS NULL)
AND (sqlc.arg(review_status)::text = '' OR a.review_status = sqlc.arg(review_status))
-- No review waits for a student below Chú ý (level 2), unless the conduct score or the activities label the student.
AND (sqlc.arg(review_status)::text <> 'PENDING' OR a.level IS NULL OR a.level >= 2 OR w.review_priority)
-- One criterion above the safe level; level 0 means any level.
AND (sqlc.arg(criterion_type)::text = '' OR EXISTS (SELECT 1 FROM jsonb_array_elements(a.evidence) e
    WHERE e->>'criterion_type' = sqlc.arg(criterion_type) AND (e->>'level')::int > 0
    AND (sqlc.arg(criterion_level)::int = 0 OR (e->>'level')::int = sqlc.arg(criterion_level))))
AND (sqlc.arg(class_code)::text = '' OR c.code = sqlc.arg(class_code))
AND (sqlc.arg(search)::text = '' OR search_text(s.student_id) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR
search_text(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) LIKE '%' || search_text(sqlc.arg(search)) || '%')
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, a.student_class_id, a.academic_year_id);

-- Students per level of a term, -1 for those without a level, before the level filter.
-- name: AcademicWarningLevelCounts :many
SELECT coalesce(a.level, -1)::integer AS level, count(*) AS students
FROM academic_warning_assessments a
LEFT JOIN student_classes c ON c.id = a.student_class_id
WHERE a.academic_term_id = sqlc.arg(academic_term_id)
AND (sqlc.arg(class_code)::text = '' OR c.code = sqlc.arg(class_code))
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, a.student_class_id, a.academic_year_id)
GROUP BY 1;

-- name: LockAcademicWarningAssessment :one
SELECT * FROM academic_warning_assessments a WHERE a.id = sqlc.arg(id)
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, a.student_class_id, a.academic_year_id)
FOR UPDATE;

-- name: ReviewAcademicWarningAssessment :one
UPDATE academic_warning_assessments
SET review_status = $2, review_note = $3, reviewed_at = now()
WHERE id = $1
RETURNING *;

-- name: AcademicWarningScopeCohorts :many
SELECT id, code FROM cohorts WHERE id = ANY (sqlc.arg(ids)::bigint[]) ORDER BY code;

-- name: AcademicWarningScopeClasses :many
SELECT id, code, cohort_id FROM student_classes WHERE id = ANY (sqlc.arg(ids)::bigint[]) ORDER BY code;

-- Stored results of one student, oldest term first, with the run that evaluated each term and the
-- source term figures (SPEC 21 §8).
-- name: StudentAcademicWarningHistory :many
SELECT a.id, a.academic_term_id, a.academic_year_id, y.code AS year_code, t.code AS term_code, coalesce(c.code, '')::text AS class_code,
    a.level, a.score, a.at_risk_count, a.evidence, a.has_official_warning, a.review_status, a.review_note, a.reviewed_at, a.updated_at,
    a.run_id, r.created_at AS run_created_at, cs.code AS criteria_set_code, r.criteria_snapshot, r.scores_finalized,
    -- Figures of a term not finalized are placeholders (SPEC 08 §6).
    (CASE WHEN t.scores_finalized_at IS NOT NULL THEN tr.term_gpa_4 END)::numeric AS term_gpa_4,
    (CASE WHEN t.scores_finalized_at IS NOT NULL THEN tr.cumulative_gpa_4 END)::numeric AS cumulative_gpa_4,
    (CASE WHEN t.scores_finalized_at IS NOT NULL THEN tr.cumulative_passed_credits END)::numeric AS cumulative_passed_credits,
    w.score AS conduct_score, coalesce(ct.code, '')::text AS conduct_term_code, coalesce(cy.code, '')::text AS conduct_year_code,
    w.review_priority::boolean AS review_priority, w.conduct_priority::boolean AS conduct_priority,
    w.activity_priority::boolean AS activity_priority, w.activity_held::integer AS activity_held, w.activity_joined::integer AS activity_joined
FROM academic_warning_assessments a
JOIN students s ON s.id = a.student_id
JOIN academic_warning_support w ON w.assessment_id = a.id
LEFT JOIN academic_terms ct ON ct.id = w.conduct_term_id
LEFT JOIN academic_years cy ON cy.id = ct.academic_year_id
JOIN academic_terms t ON t.id = a.academic_term_id
JOIN academic_years y ON y.id = a.academic_year_id
JOIN academic_warning_runs r ON r.id = a.run_id
JOIN academic_warning_criteria_sets cs ON cs.id = r.criteria_set_id
LEFT JOIN student_classes c ON c.id = a.student_class_id
LEFT JOIN student_term_results tr ON tr.student_id = a.student_id AND tr.academic_term_id = a.academic_term_id
WHERE s.student_id = sqlc.arg(student_code)
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, a.student_class_id, a.academic_year_id)
ORDER BY y.code, t.code;

-- The student codes of a run, to match the activity data with.
-- name: AcademicWarningStudentCodes :many
SELECT id, student_id FROM students WHERE id = ANY (sqlc.arg(ids)::bigint[]);
