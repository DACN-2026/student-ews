-- name: ListConductWarningCriteriaSets :many
SELECT * FROM conduct_warning_criteria_sets ORDER BY is_default DESC, code;

-- name: ListConductWarningCriteria :many
SELECT * FROM conduct_warning_criteria ORDER BY criteria_set_id, sort_order, id;

-- name: GetConductWarningCriteriaSet :one
SELECT * FROM conduct_warning_criteria_sets WHERE id = $1;

-- name: LockConductWarningCriteriaSet :one
SELECT * FROM conduct_warning_criteria_sets WHERE id = $1 FOR UPDATE;

-- name: ConductWarningCriteriaBySet :many
SELECT * FROM conduct_warning_criteria WHERE criteria_set_id = $1 ORDER BY sort_order, id;

-- name: CreateConductWarningCriteriaSet :one
INSERT INTO conduct_warning_criteria_sets (code, name, description)
VALUES ($1, $2, $3)
RETURNING *;

-- name: UpdateConductWarningCriteriaSet :one
UPDATE conduct_warning_criteria_sets
SET code = $2, name = $3, description = $4, updated_at = now()
WHERE id = $1
RETURNING *;

-- name: DeleteConductWarningCriteriaBySet :exec
DELETE FROM conduct_warning_criteria WHERE criteria_set_id = $1;

-- name: InsertConductWarningCriterion :exec
INSERT INTO conduct_warning_criteria (criteria_set_id, criterion_type, params, is_enabled, sort_order)
VALUES ($1, $2, $3, $4, $5);

-- name: DeleteConductWarningCriteriaSet :exec
DELETE FROM conduct_warning_criteria_sets WHERE id = $1;

-- name: ConductWarningCriteriaSetUsed :one
SELECT EXISTS (SELECT 1 FROM conduct_warning_runs WHERE criteria_set_id = $1);

-- name: ClearDefaultConductWarningCriteriaSet :exec
UPDATE conduct_warning_criteria_sets SET is_default = false, updated_at = now() WHERE is_default AND id <> $1;

-- name: SetDefaultConductWarningCriteriaSet :one
UPDATE conduct_warning_criteria_sets SET is_default = true, updated_at = now() WHERE id = $1 RETURNING *;

-- The main terms up to a term, oldest first. Summer content counts towards the next main term.
-- name: ConductWarningTermKeys :many
SELECT (y.code || '/' || t.code)::text AS term_key
FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id
WHERE t.code <> 'HK03' AND y.code || '/' || t.code <= (
    SELECT ty.code || '/' || tt.code FROM academic_terms tt JOIN academic_years ty ON ty.id = tt.academic_year_id WHERE tt.id = sqlc.arg(academic_term_id))
ORDER BY 1;

-- Students to judge in a term: those with a conduct score in it and the members of the classes that
-- have one; a record without a number is no score. A student out of study is judged only with a score; one whose latest decision up to the
-- term is leave (3), dismissal (5) or withdrawal (7) is excluded and only counted.
-- name: ConductWarningFacts :many
WITH target AS (
    SELECT t.id, y.code || '/' || t.code AS term_key
    FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id
    WHERE t.id = sqlc.arg(academic_term_id)
), scored AS (
    SELECT student_id, student_class_id FROM student_conduct_scores
    WHERE academic_term_id = (SELECT id FROM target) AND jsonb_typeof(source_data->'LastScore') = 'number'
), status_decision AS (
    SELECT DISTINCT ON (d.student_id) d.student_id, d.decision_type_id
    FROM student_decisions d
    JOIN academic_terms t ON t.id = d.academic_term_id
    JOIN academic_years y ON y.id = t.academic_year_id
    WHERE d.decision_type_id IN (3, 4, 5, 7) AND y.code || '/' || t.code <= (SELECT term_key FROM target)
    ORDER BY d.student_id, y.code DESC, t.code DESC, d.sign_date DESC, d.id DESC
)
SELECT s.id AS student_id,
    coalesce(sd.student_class_id, s.student_class_id, 0)::bigint AS student_class_id,
    coalesce(d.decision_type_id IN (3, 5, 7), false)::boolean AS is_excluded
FROM students s
LEFT JOIN scored sd ON sd.student_id = s.id
LEFT JOIN status_decision d ON d.student_id = s.id
LEFT JOIN student_classes sc ON sc.id = coalesce(sd.student_class_id, s.student_class_id)
WHERE (sd.student_id IS NOT NULL
    OR s.is_in_class AND s.student_class_id IN (SELECT student_class_id FROM scored)
    -- The same notion of a student in study as AcademicWarningFacts; the excluded are listed to be counted.
    AND (coalesce(d.decision_type_id IN (3, 4, 5, 7), false)
        OR s.detail_data->>'StudyStatusSource' = 'decision'
        OR coalesce(nullif(btrim(s.detail_data->>'StudyStatusID'), ''), nullif(btrim(s.overview_data->>'StudyStatusID'), ''), '1') = '1'))
AND (cardinality(sqlc.arg(cohort_ids)::bigint[]) = 0 OR sc.cohort_id = ANY (sqlc.arg(cohort_ids)::bigint[]))
AND (cardinality(sqlc.arg(student_class_ids)::bigint[]) = 0 OR sc.id = ANY (sqlc.arg(student_class_ids)::bigint[]))
ORDER BY s.student_id;

-- Conduct scores of the main terms up to a term, NULL where the school gave no number. Read only.
-- name: ConductWarningScores :many
SELECT c.student_id, (y.code || '/' || t.code)::text AS term_key,
    (CASE WHEN jsonb_typeof(c.source_data->'LastScore') = 'number' THEN (c.source_data->>'LastScore')::numeric END)::numeric AS score
FROM student_conduct_scores c
JOIN academic_terms t ON t.id = c.academic_term_id
JOIN academic_years y ON y.id = t.academic_year_id
WHERE t.code <> 'HK03' AND y.code || '/' || t.code <= (
    SELECT ty.code || '/' || tt.code FROM academic_terms tt JOIN academic_years ty ON ty.id = tt.academic_year_id WHERE tt.id = sqlc.arg(academic_term_id));

-- Leave (3) and return (4) decisions up to a term, oldest first.
-- name: ConductWarningLeaves :many
SELECT d.student_id, (y.code || '/' || t.code)::text AS term_key, (d.decision_type_id = 3)::boolean AS starts_leave
FROM student_decisions d
JOIN academic_terms t ON t.id = d.academic_term_id
JOIN academic_years y ON y.id = t.academic_year_id
WHERE d.decision_type_id IN (3, 4) AND y.code || '/' || t.code <= (
    SELECT ty.code || '/' || tt.code FROM academic_terms tt JOIN academic_years ty ON ty.id = tt.academic_year_id WHERE tt.id = sqlc.arg(academic_term_id))
ORDER BY d.student_id, y.code, t.code, d.sign_date, d.id;

-- name: CreateConductWarningRun :one
INSERT INTO conduct_warning_runs (academic_year_id, academic_term_id, criteria_set_id, criteria_snapshot, student_count, level_counts, created_by, cohort_ids, student_class_ids)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
RETURNING *;

-- A run replaces the computed figures of a student's term and keeps its review.
-- name: UpsertConductWarningAssessment :exec
INSERT INTO conduct_warning_assessments (student_id, academic_year_id, academic_term_id, run_id, student_class_id, level, score, at_risk_count, evidence)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
ON CONFLICT (student_id, academic_term_id) DO UPDATE
SET run_id = EXCLUDED.run_id, student_class_id = EXCLUDED.student_class_id, level = EXCLUDED.level, score = EXCLUDED.score,
    at_risk_count = EXCLUDED.at_risk_count, evidence = EXCLUDED.evidence, updated_at = now();

-- Students of the run scope no longer judged in the term lose their earlier result.
-- name: DeleteStaleConductWarningAssessments :exec
DELETE FROM conduct_warning_assessments a
WHERE a.academic_term_id = sqlc.arg(academic_term_id)
AND NOT (a.student_id = ANY (sqlc.arg(student_ids)::bigint[]))
AND (cardinality(sqlc.arg(cohort_ids)::bigint[]) = 0 OR EXISTS (
    SELECT 1 FROM student_classes sc WHERE sc.id = a.student_class_id AND sc.cohort_id = ANY (sqlc.arg(cohort_ids)::bigint[])))
AND (cardinality(sqlc.arg(student_class_ids)::bigint[]) = 0 OR a.student_class_id = ANY (sqlc.arg(student_class_ids)::bigint[]));

-- name: ListConductWarningRuns :many
SELECT sqlc.embed(r), y.code AS year_code, t.code AS term_code, cs.code AS criteria_set_code, cs.name AS criteria_set_name,
    array(SELECT c.code FROM cohorts c WHERE c.id = ANY (r.cohort_ids) ORDER BY c.code)::text[] AS cohort_codes,
    array(SELECT sc.code FROM student_classes sc WHERE sc.id = ANY (r.student_class_ids) ORDER BY sc.code)::text[] AS class_codes
FROM conduct_warning_runs r
JOIN academic_years y ON y.id = r.academic_year_id
JOIN academic_terms t ON t.id = r.academic_term_id
JOIN conduct_warning_criteria_sets cs ON cs.id = r.criteria_set_id
WHERE sqlc.arg(academic_term_id)::bigint = 0 OR r.academic_term_id = sqlc.arg(academic_term_id)
ORDER BY r.created_at DESC, r.id DESC
LIMIT 100;

-- name: ListConductWarningAssessments :many
SELECT sqlc.embed(a), s.student_id AS student_code, coalesce(c.code, '')::text AS class_code,
coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')::text AS student_name
FROM conduct_warning_assessments a
JOIN students s ON s.id = a.student_id
LEFT JOIN student_classes c ON c.id = a.student_class_id
WHERE a.academic_term_id = sqlc.arg(academic_term_id)
-- A level filter of -1 keeps the students without a level.
AND (sqlc.narg(level)::smallint IS NULL OR a.level = sqlc.narg(level) OR sqlc.narg(level) = -1 AND a.level IS NULL)
AND (sqlc.arg(review_status)::text = '' OR a.review_status = sqlc.arg(review_status))
-- No review waits for a student below Chú ý (level 2).
AND (sqlc.arg(review_status)::text <> 'PENDING' OR a.level IS NULL OR a.level >= 2)
-- One criterion above the safe level; level 0 means any level.
AND (sqlc.arg(criterion_type)::text = '' OR EXISTS (SELECT 1 FROM jsonb_array_elements(a.evidence) e
    WHERE e->>'criterion_type' = sqlc.arg(criterion_type) AND (e->>'level')::int > 0
    AND (sqlc.arg(criterion_level)::int = 0 OR (e->>'level')::int = sqlc.arg(criterion_level))))
AND (sqlc.arg(class_code)::text = '' OR c.code = sqlc.arg(class_code))
AND (sqlc.arg(search)::text = '' OR search_text(s.student_id) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR
search_text(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) LIKE '%' || search_text(sqlc.arg(search)) || '%')
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, a.student_class_id, a.academic_year_id)
ORDER BY a.level DESC NULLS LAST, a.score DESC NULLS LAST, a.at_risk_count DESC, s.student_id
LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- name: CountConductWarningAssessments :one
SELECT count(*)
FROM conduct_warning_assessments a
JOIN students s ON s.id = a.student_id
LEFT JOIN student_classes c ON c.id = a.student_class_id
WHERE a.academic_term_id = sqlc.arg(academic_term_id)
-- A level filter of -1 keeps the students without a level.
AND (sqlc.narg(level)::smallint IS NULL OR a.level = sqlc.narg(level) OR sqlc.narg(level) = -1 AND a.level IS NULL)
AND (sqlc.arg(review_status)::text = '' OR a.review_status = sqlc.arg(review_status))
-- No review waits for a student below Chú ý (level 2).
AND (sqlc.arg(review_status)::text <> 'PENDING' OR a.level IS NULL OR a.level >= 2)
-- One criterion above the safe level; level 0 means any level.
AND (sqlc.arg(criterion_type)::text = '' OR EXISTS (SELECT 1 FROM jsonb_array_elements(a.evidence) e
    WHERE e->>'criterion_type' = sqlc.arg(criterion_type) AND (e->>'level')::int > 0
    AND (sqlc.arg(criterion_level)::int = 0 OR (e->>'level')::int = sqlc.arg(criterion_level))))
AND (sqlc.arg(class_code)::text = '' OR c.code = sqlc.arg(class_code))
AND (sqlc.arg(search)::text = '' OR search_text(s.student_id) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR
search_text(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) LIKE '%' || search_text(sqlc.arg(search)) || '%')
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, a.student_class_id, a.academic_year_id);

-- Students per level of a term, -1 for those without a level, before the level filter.
-- name: ConductWarningLevelCounts :many
SELECT coalesce(a.level, -1)::integer AS level, count(*) AS students
FROM conduct_warning_assessments a
LEFT JOIN student_classes c ON c.id = a.student_class_id
WHERE a.academic_term_id = sqlc.arg(academic_term_id)
AND (sqlc.arg(class_code)::text = '' OR c.code = sqlc.arg(class_code))
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, a.student_class_id, a.academic_year_id)
GROUP BY 1;

-- name: LockConductWarningAssessment :one
SELECT * FROM conduct_warning_assessments a WHERE a.id = sqlc.arg(id)
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, a.student_class_id, a.academic_year_id)
FOR UPDATE;

-- name: ReviewConductWarningAssessment :one
UPDATE conduct_warning_assessments
SET review_status = $2, review_note = $3, reviewed_at = now()
WHERE id = $1
RETURNING *;

-- Stored conduct results of one student, oldest term first, with the run that evaluated each term.
-- name: StudentConductWarningHistory :many
SELECT a.id, a.academic_term_id, a.academic_year_id, y.code AS year_code, t.code AS term_code, coalesce(c.code, '')::text AS class_code,
    a.level, a.score, a.at_risk_count, a.evidence, a.review_status, a.review_note, a.reviewed_at, a.updated_at,
    a.run_id, r.created_at AS run_created_at, cs.code AS criteria_set_code
FROM conduct_warning_assessments a
JOIN students s ON s.id = a.student_id
JOIN academic_terms t ON t.id = a.academic_term_id
JOIN academic_years y ON y.id = a.academic_year_id
JOIN conduct_warning_runs r ON r.id = a.run_id
JOIN conduct_warning_criteria_sets cs ON cs.id = r.criteria_set_id
LEFT JOIN student_classes c ON c.id = a.student_class_id
WHERE s.student_id = sqlc.arg(student_code)
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, a.student_class_id, a.academic_year_id)
ORDER BY y.code, t.code;
