-- name: PublishedAppliedVersionByCode :one
SELECT * FROM curriculum_versions
WHERE kind='APPLIED' AND status='PUBLISHED' AND code=$1
ORDER BY version DESC, id DESC LIMIT 1;

-- The common part shared by the specializations of a cohort.
-- name: PublishedCommonAppliedVersion :one
SELECT * FROM curriculum_versions
WHERE kind='APPLIED' AND status='PUBLISHED' AND major_id=sqlc.arg(major_id) AND cohort_id=sqlc.arg(cohort_id) AND specialization_id IS NULL
ORDER BY version DESC, id DESC LIMIT 1;

-- Published term plans of exactly one scope, oldest term first (SPEC 19).
-- name: PublishedPlanSchedule :many
SELECT sqlc.embed(v), y.code AS year_code, t.code AS term_code
FROM curriculum_versions v
JOIN academic_terms t ON t.id = v.academic_term_id
JOIN academic_years y ON y.id = t.academic_year_id
WHERE v.kind='PLAN' AND v.status='PUBLISHED' AND v.major_id=sqlc.arg(major_id) AND v.cohort_id=sqlc.arg(cohort_id)
AND v.specialization_id IS NOT DISTINCT FROM sqlc.narg(specialization_id)
ORDER BY y.code, t.code, v.version DESC, v.id DESC;

-- name: SpecializationCode :one
SELECT code FROM specializations WHERE id = $1;

-- name: CohortCode :one
SELECT code FROM cohorts WHERE id = $1;

-- name: CurrentAcademicTermID :one
SELECT id FROM academic_terms WHERE is_current;

-- Students of a run scope: an empty cohort or class list means every one (SPEC 11 §5).
-- name: StudentsForCurriculumProgress :many
SELECT * FROM students
WHERE (cardinality(sqlc.arg(cohort_ids)::bigint[]) = 0 OR cohort_id = ANY (sqlc.arg(cohort_ids)::bigint[]))
AND (cardinality(sqlc.arg(student_class_ids)::bigint[]) = 0 OR student_class_id = ANY (sqlc.arg(student_class_ids)::bigint[]))
ORDER BY student_id;

-- name: CourseRegistrationsForCurriculumProgress :many
SELECT sqlc.embed(r), y.code AS year_study, t.code AS term_code, c.code AS class_code
FROM student_course_registrations r
JOIN students s ON s.id = r.student_id
JOIN academic_years y ON y.id = r.academic_year_id
JOIN academic_terms t ON t.id = r.academic_term_id
JOIN student_classes c ON c.id = r.student_class_id
WHERE (cardinality(sqlc.arg(cohort_ids)::bigint[]) = 0 OR s.cohort_id = ANY (sqlc.arg(cohort_ids)::bigint[]))
AND (cardinality(sqlc.arg(student_class_ids)::bigint[]) = 0 OR s.student_class_id = ANY (sqlc.arg(student_class_ids)::bigint[]))
ORDER BY r.student_id, y.code, t.code, r.course_code, r.id;

-- name: CreateCurriculumProgressRun :one
INSERT INTO curriculum_progress_runs (academic_year_id, academic_term_id, cohort_ids, student_class_ids, student_count, status_counts, created_by)
VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING *;

-- name: ListCurriculumProgressRuns :many
SELECT sqlc.embed(r), y.code AS year_code, t.code AS term_code,
    array(SELECT c.code FROM cohorts c WHERE c.id = ANY (r.cohort_ids) ORDER BY c.code)::text[] AS cohort_codes,
    array(SELECT sc.code FROM student_classes sc WHERE sc.id = ANY (r.student_class_ids) ORDER BY sc.code)::text[] AS class_codes,
    coalesce((SELECT coalesce(nullif(a.full_name, ''), a.username) FROM admin_accounts a WHERE a.id = r.created_by), '')::text AS created_by_name
FROM curriculum_progress_runs r
JOIN academic_years y ON y.id = r.academic_year_id
JOIN academic_terms t ON t.id = r.academic_term_id
WHERE r.academic_term_id = sqlc.arg(academic_term_id)
ORDER BY r.created_at DESC, r.id DESC
LIMIT 100;

-- A run replaces the stored result of a student's term (SPEC 11 §5).
-- name: UpsertCurriculumProgressAssessment :exec
INSERT INTO curriculum_progress_assessments (student_id, academic_year_id, academic_term_id, run_id, student_class_id, cohort_id, is_active,
    study_program_code, program_status, scope, track, framework_code, status, evaluation_semester, counted_credits, graduation_credits,
    common_counted_credits, common_required_credits, track_counted_credits, track_required_credits, passed_credits, in_progress_credits,
    remaining_required, remaining_groups, data_issues, detail)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26)
ON CONFLICT (student_id, academic_term_id) DO UPDATE
SET run_id = EXCLUDED.run_id, student_class_id = EXCLUDED.student_class_id, cohort_id = EXCLUDED.cohort_id, is_active = EXCLUDED.is_active,
    study_program_code = EXCLUDED.study_program_code, program_status = EXCLUDED.program_status, scope = EXCLUDED.scope, track = EXCLUDED.track,
    framework_code = EXCLUDED.framework_code, status = EXCLUDED.status, evaluation_semester = EXCLUDED.evaluation_semester,
    counted_credits = EXCLUDED.counted_credits, graduation_credits = EXCLUDED.graduation_credits,
    common_counted_credits = EXCLUDED.common_counted_credits, common_required_credits = EXCLUDED.common_required_credits,
    track_counted_credits = EXCLUDED.track_counted_credits, track_required_credits = EXCLUDED.track_required_credits,
    passed_credits = EXCLUDED.passed_credits, in_progress_credits = EXCLUDED.in_progress_credits,
    remaining_required = EXCLUDED.remaining_required, remaining_groups = EXCLUDED.remaining_groups, data_issues = EXCLUDED.data_issues,
    detail = EXCLUDED.detail, updated_at = now();

-- Students of the run scope no longer evaluated in the term lose their earlier result.
-- name: DeleteStaleCurriculumProgressAssessments :exec
DELETE FROM curriculum_progress_assessments a
WHERE a.academic_term_id = sqlc.arg(academic_term_id)
AND NOT (a.student_id = ANY (sqlc.arg(student_ids)::bigint[]))
AND (cardinality(sqlc.arg(cohort_ids)::bigint[]) = 0 OR a.cohort_id = ANY (sqlc.arg(cohort_ids)::bigint[]))
AND (cardinality(sqlc.arg(student_class_ids)::bigint[]) = 0 OR a.student_class_id = ANY (sqlc.arg(student_class_ids)::bigint[]));

-- Stored results are read only while their term is closed: reopening it hides them and closing it
-- again brings them back.
-- Stored results of a term, within the advisor scope; the detail is left out.
-- name: ListCurriculumProgressAssessments :many
SELECT a.student_id, a.is_active, a.study_program_code, a.program_status, coalesce(a.scope, '')::text AS scope, a.track, a.status,
    a.evaluation_semester, a.counted_credits, a.graduation_credits, a.common_counted_credits, a.common_required_credits,
    a.track_counted_credits, a.track_required_credits, a.passed_credits, a.in_progress_credits, a.remaining_required,
    a.remaining_groups, a.data_issues, s.student_id AS student_code, coalesce(c.code, '')::text AS class_code, coalesce(co.code, '')::text AS cohort_code,
coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')::text AS student_name
FROM curriculum_progress_assessments a
JOIN students s ON s.id = a.student_id
JOIN academic_terms t ON t.id = a.academic_term_id AND t.scores_finalized_at IS NOT NULL
LEFT JOIN student_classes c ON c.id = a.student_class_id
LEFT JOIN cohorts co ON co.id = a.cohort_id
WHERE a.academic_term_id = sqlc.arg(academic_term_id)
AND (sqlc.narg(cohort_id)::bigint IS NULL OR a.cohort_id = sqlc.narg(cohort_id))
AND (sqlc.narg(student_class_id)::bigint IS NULL OR a.student_class_id = sqlc.narg(student_class_id))
AND access_student_visible(sqlc.narg(scope_account_id)::smallint, s.student_class_id)
ORDER BY s.student_id;

-- The latest term, by academic time, holding a stored result that the same filters and scope would show.
-- name: LatestCurriculumProgressTerm :one
SELECT y.id AS academic_year_id, t.id AS academic_term_id, y.code AS year_code, t.code AS term_code
FROM curriculum_progress_assessments a
JOIN students s ON s.id = a.student_id
JOIN academic_years y ON y.id = a.academic_year_id
JOIN academic_terms t ON t.id = a.academic_term_id AND t.scores_finalized_at IS NOT NULL
WHERE (sqlc.narg(cohort_id)::bigint IS NULL OR a.cohort_id = sqlc.narg(cohort_id))
AND (sqlc.narg(student_class_id)::bigint IS NULL OR a.student_class_id = sqlc.narg(student_class_id))
AND access_student_visible(sqlc.narg(scope_account_id)::smallint, s.student_class_id)
ORDER BY y.code DESC, t.code DESC
LIMIT 1;

-- Stored details of a term by student, for statistics.
-- name: CurriculumProgressDetailsForTerm :many
SELECT a.student_id, a.detail
FROM curriculum_progress_assessments a
JOIN students s ON s.id = a.student_id
JOIN academic_terms t ON t.id = a.academic_term_id AND t.scores_finalized_at IS NOT NULL
WHERE a.academic_term_id = sqlc.arg(academic_term_id)
AND (sqlc.narg(cohort_id)::bigint IS NULL OR s.cohort_id = sqlc.narg(cohort_id))
AND (sqlc.narg(student_class_id)::bigint IS NULL OR s.student_class_id = sqlc.narg(student_class_id))
AND access_student_visible(sqlc.narg(scope_account_id)::smallint, s.student_class_id);

-- Stored results of one student, oldest term first.
-- name: StudentCurriculumProgressAssessments :many
SELECT sqlc.embed(a), y.code AS year_code, t.code AS term_code, coalesce(c.code, '')::text AS class_code
FROM curriculum_progress_assessments a
JOIN academic_years y ON y.id = a.academic_year_id
JOIN academic_terms t ON t.id = a.academic_term_id AND t.scores_finalized_at IS NOT NULL
LEFT JOIN student_classes c ON c.id = a.student_class_id
WHERE a.student_id = $1
ORDER BY y.code, t.code;

-- For each active student and semester N, the result of the earliest term reaching N, so a summer
-- term does not stand for its semester (SPEC 11 §6). Completed blocks are the root blocks read from
-- the detail.
-- name: CurriculumProgressBySemester :many
SELECT DISTINCT ON (a.student_id, a.evaluation_semester) a.student_id, coalesce(co.code, '')::text AS cohort_code,
    a.evaluation_semester::int AS semester, coalesce(a.scope, '')::text AS scope, a.counted_credits, a.graduation_credits,
    a.common_counted_credits, a.common_required_credits, a.status,
    array(SELECT b->>'code' FROM jsonb_array_elements(a.detail->'blocks') b
        WHERE coalesce(b->>'parent', '') = '' AND (b->>'completed')::boolean)::text[] AS completed_blocks,
    -- Who the numbers count, and the term each student is read at.
    s.student_id AS student_code, coalesce(c.code, '')::text AS class_code, y.code AS year_code, t.code AS term_code,
coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')::text AS student_name
FROM curriculum_progress_assessments a
JOIN students s ON s.id = a.student_id
JOIN academic_years y ON y.id = a.academic_year_id
JOIN academic_terms t ON t.id = a.academic_term_id AND t.scores_finalized_at IS NOT NULL
LEFT JOIN cohorts co ON co.id = a.cohort_id
LEFT JOIN student_classes c ON c.id = a.student_class_id
WHERE a.is_active AND a.status IN ('IN_PROGRESS', 'COMPLETED') AND a.evaluation_semester > 0
AND access_student_visible(sqlc.narg(scope_account_id)::smallint, s.student_class_id)
ORDER BY a.student_id, a.evaluation_semester, y.code, t.code;

-- name: RecordCurriculumProgressAudit :exec
INSERT INTO audit_events (entity_type, entity_id, action, before_data, after_data, admin_id, request_id)
VALUES ('curriculum_progress_run', $1, 'create', NULL, $2, $3, $4);
