-- name: ListCourseRegistrationTermSummaries :many
SELECT sqlc.embed(s), r.academic_year_id, r.academic_term_id, y.code AS year_study, t.code AS term_code,
 min(c.code)::text AS class_code, min(r.study_program_code)::text AS study_program_code,
 count(*) FILTER (WHERE NOT r.is_civic_activity) AS course_count,
 count(*) FILTER (WHERE r.is_civic_activity) AS civic_activities,
 coalesce(sum(r.credits) FILTER (WHERE NOT r.is_non_accumulating), 0)::double precision AS accumulating_credits,
 coalesce(sum(r.credits) FILTER (WHERE r.is_non_accumulating), 0)::double precision AS non_accumulating_credits,
 -- A blank result of a term whose scores are not finalized is still awaited.
 count(*) FILTER (WHERE (r.result_status = 'PENDING' OR r.result_status = 'NO_RESULT' AND t.scores_finalized_at IS NULL) AND NOT r.is_civic_activity) AS without_score,
 count(*) FILTER (WHERE (r.result_status IN ('FAILED', 'ABSENT') OR r.result_status = 'NO_RESULT' AND t.scores_finalized_at IS NOT NULL) AND NOT r.is_civic_activity) AS not_passed
FROM student_course_registrations r
JOIN students s ON s.id = r.student_id
JOIN academic_years y ON y.id = r.academic_year_id
JOIN academic_terms t ON t.id = r.academic_term_id
JOIN student_classes c ON c.id = r.student_class_id
WHERE (sqlc.arg(search)::text = '' OR search_text(s.student_id) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR
search_text(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) LIKE '%' || search_text(sqlc.arg(search)) || '%')
AND (sqlc.arg(academic_year_id)::bigint = 0 OR r.academic_year_id = sqlc.arg(academic_year_id))
AND (sqlc.arg(academic_term_id)::bigint = 0 OR r.academic_term_id = sqlc.arg(academic_term_id))
AND (sqlc.arg(class_code)::text = '' OR c.code = sqlc.arg(class_code))
AND (sqlc.arg(study_program_code)::text = '' OR r.study_program_code = sqlc.arg(study_program_code))
AND (sqlc.arg(course)::text = '' OR EXISTS (
 SELECT 1 FROM student_course_registrations m
 WHERE m.student_id = r.student_id AND m.academic_term_id = r.academic_term_id
 AND (search_text(m.course_code) LIKE '%' || search_text(sqlc.arg(course)) || '%' OR search_text(m.course_name) LIKE '%' || search_text(sqlc.arg(course)) || '%')))
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, r.student_class_id, r.academic_year_id)
GROUP BY s.id, r.academic_year_id, r.academic_term_id, y.code, t.code
-- Newest term first; inside it class, specialization (the program code ends in it), then
-- Vietnamese name order: given name (the last word) first, then the whole name.
ORDER BY y.code DESC, t.code DESC, min(c.code), min(r.study_program_code),
    regexp_replace(btrim(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')), '^.*\s', '') COLLATE "vi-x-icu",
    btrim(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) COLLATE "vi-x-icu",
    s.student_id
LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- name: CountCourseRegistrationTermSummaries :one
SELECT count(DISTINCT (r.student_id, r.academic_term_id)) AS total_count
FROM student_course_registrations r
JOIN students s ON s.id = r.student_id
JOIN student_classes c ON c.id = r.student_class_id
WHERE (sqlc.arg(search)::text = '' OR search_text(s.student_id) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR
search_text(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) LIKE '%' || search_text(sqlc.arg(search)) || '%')
AND (sqlc.arg(academic_year_id)::bigint = 0 OR r.academic_year_id = sqlc.arg(academic_year_id))
AND (sqlc.arg(academic_term_id)::bigint = 0 OR r.academic_term_id = sqlc.arg(academic_term_id))
AND (sqlc.arg(class_code)::text = '' OR c.code = sqlc.arg(class_code))
AND (sqlc.arg(study_program_code)::text = '' OR r.study_program_code = sqlc.arg(study_program_code))
AND (sqlc.arg(course)::text = '' OR EXISTS (
 SELECT 1 FROM student_course_registrations m
 WHERE m.student_id = r.student_id AND m.academic_term_id = r.academic_term_id
 AND (search_text(m.course_code) LIKE '%' || search_text(sqlc.arg(course)) || '%' OR search_text(m.course_name) LIKE '%' || search_text(sqlc.arg(course)) || '%')))
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, r.student_class_id, r.academic_year_id);

-- name: CourseRegistrationStudyPrograms :many
SELECT DISTINCT study_program_code FROM student_course_registrations ORDER BY study_program_code;

-- StudentCourseRegistrations for many students at once, for a list that compares every row.
-- name: CourseRegistrationsOfStudents :many
SELECT sqlc.embed(r), y.code AS year_study, t.code AS term_code, c.code AS class_code
FROM student_course_registrations r
JOIN academic_years y ON y.id = r.academic_year_id
JOIN academic_terms t ON t.id = r.academic_term_id
JOIN student_classes c ON c.id = r.student_class_id
WHERE r.student_id = ANY (sqlc.arg(student_ids)::bigint[])
ORDER BY r.student_id, y.code, t.code, r.course_code, r.id;

-- name: StudentCourseRegistrations :many
SELECT sqlc.embed(r), y.code AS year_study, t.code AS term_code, c.code AS class_code
FROM student_course_registrations r
JOIN academic_years y ON y.id = r.academic_year_id
JOIN academic_terms t ON t.id = r.academic_term_id
JOIN student_classes c ON c.id = r.student_class_id
WHERE r.student_id = $1
ORDER BY y.code, t.code, r.course_code, r.id;

-- name: SerializeCourseRegistrationImports :exec
SELECT pg_advisory_xact_lock(360, 23);

-- name: SaveCourseRegistration :one
INSERT INTO student_course_registrations (student_id, academic_year_id, academic_term_id, student_class_id, study_unit_id, schedule_study_unit_id, course_code, course_name, credits, curriculum_group_code, study_program_code, is_non_accumulating, is_civic_activity, result_status, imported_by)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
ON CONFLICT (student_id, study_unit_id) DO UPDATE SET
 academic_year_id=EXCLUDED.academic_year_id, academic_term_id=EXCLUDED.academic_term_id,
 student_class_id=EXCLUDED.student_class_id, schedule_study_unit_id=EXCLUDED.schedule_study_unit_id,
 course_code=EXCLUDED.course_code, course_name=EXCLUDED.course_name, credits=EXCLUDED.credits,
 curriculum_group_code=EXCLUDED.curriculum_group_code, study_program_code=EXCLUDED.study_program_code,
 is_non_accumulating=EXCLUDED.is_non_accumulating, is_civic_activity=EXCLUDED.is_civic_activity,
 result_status=EXCLUDED.result_status, imported_by=EXCLUDED.imported_by, updated_at=now()
RETURNING *;

-- name: RecordCourseRegistrationAudit :exec
INSERT INTO audit_events (entity_type, entity_id, action, before_data, after_data, admin_id, request_id)
VALUES ('student_course_registration', $1, $2, $3, $4, $5, $6);

-- name: CourseRegistrationExists :one
SELECT EXISTS(SELECT 1 FROM student_course_registrations r WHERE r.id = sqlc.arg(id)
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, r.student_class_id, r.academic_year_id));

-- name: CourseRegistrationHistory :many
SELECT * FROM audit_events WHERE entity_type='student_course_registration' AND entity_id=$1
ORDER BY occurred_at DESC,id DESC LIMIT $2 OFFSET $3;

-- name: CountCourseRegistrationHistory :one
SELECT count(*) FROM audit_events WHERE entity_type='student_course_registration' AND entity_id=$1;

-- name: PublishedAppliedScopeByCode :one
SELECT major_id, cohort_id, specialization_id FROM curriculum_versions
WHERE kind='APPLIED' AND status='PUBLISHED' AND code=$1
ORDER BY version DESC, id DESC LIMIT 1;

-- The plan of exactly the program's scope; a common plan never stands in for a specialized one (SPEC 19).
-- name: PublishedTermPlanID :one
SELECT id FROM curriculum_versions
WHERE kind='PLAN' AND status='PUBLISHED' AND academic_term_id=sqlc.arg(academic_term_id)
AND major_id=sqlc.arg(major_id) AND cohort_id=sqlc.arg(cohort_id)
AND specialization_id IS NOT DISTINCT FROM sqlc.narg(specialization_id)
ORDER BY version DESC, id DESC LIMIT 1;

-- name: StudentClassCode :one
SELECT code FROM student_classes WHERE id = $1;

-- name: ClassStudentsForProgress :many
SELECT * FROM students WHERE student_class_id IS NOT NULL
AND (sqlc.narg(student_class_id)::bigint IS NULL OR student_class_id = sqlc.narg(student_class_id))
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, student_class_id, sqlc.arg(academic_year_id))
-- A cohort that had not been enrolled yet had nothing to register in that year.
AND NOT EXISTS (SELECT 1 FROM student_classes c JOIN cohorts h ON h.id = c.cohort_id JOIN academic_years y ON y.id = sqlc.arg(academic_year_id)
    WHERE c.id = students.student_class_id AND h.enroll_year > left(y.code, 4)::integer)
ORDER BY student_id;

-- Every registration of the students currently in a class, whatever class they had at the time.
-- name: ClassCourseRegistrations :many
SELECT sqlc.embed(r), y.code AS year_study, t.code AS term_code, c.code AS class_code
FROM student_course_registrations r
JOIN students s ON s.id = r.student_id
JOIN academic_years y ON y.id = r.academic_year_id
JOIN academic_terms t ON t.id = r.academic_term_id
JOIN student_classes c ON c.id = r.student_class_id
WHERE (sqlc.narg(student_class_id)::bigint IS NULL OR s.student_class_id = sqlc.narg(student_class_id))
ORDER BY r.student_id, y.code, t.code, r.course_code, r.id;

-- name: TermHasRegistrations :one
SELECT EXISTS(SELECT 1 FROM student_course_registrations WHERE academic_term_id = $1);

-- name: StudentClassEnrollYear :one
SELECT h.enroll_year FROM student_classes c JOIN cohorts h ON h.id = c.cohort_id WHERE c.id = $1;
