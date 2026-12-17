-- name: ListStudents :many
SELECT sqlc.embed(students), coalesce(c.code, '')::text AS linked_class_code, coalesce(h.code, '')::text AS linked_cohort_code,
    (SELECT count(*) FROM student_notes WHERE student_notes.student_id = students.id AND student_notes.deleted_at IS NULL) AS note_count
FROM students
LEFT JOIN student_classes AS c ON c.id = students.student_class_id
LEFT JOIN cohorts AS h ON h.id = students.cohort_id
WHERE (sqlc.arg(search)::text = '' OR search_text(student_id) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR
search_text(coalesce(nullif(btrim(detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(detail_data->>'StudentName'), ''), nullif(btrim(detail_data->>'FirstName'), ''), nullif(btrim(overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(overview_data->>'StudentName'), ''), overview_data->>'FirstName', '')) LIKE '%' || search_text(sqlc.arg(search)) || '%')
AND (sqlc.arg(class_code)::text = '' OR coalesce(c.code, nullif(btrim(detail_data->>'ClassStudentID'), ''), btrim(overview_data->>'ClassStudentID'), '') = sqlc.arg(class_code))
AND (sqlc.arg(course_code)::text = '' OR coalesce(h.code, nullif(btrim(detail_data->>'CourseID'), ''), btrim(overview_data->>'CourseID')) = sqlc.arg(course_code))
AND (sqlc.arg(status_code)::text = '' OR (CASE WHEN NOT students.is_in_class THEN 'not_in_class' ELSE coalesce(nullif(btrim(detail_data->>'StudyStatusID'), ''), nullif(btrim(overview_data->>'StudyStatusID'), ''), '1') END) = sqlc.arg(status_code))
AND access_student_visible(sqlc.narg(scope_account_id)::smallint, students.student_class_id)
-- Class, then specialization (the program code ends in it), then Vietnamese name order:
-- given name (the last word) first, then the whole name.
ORDER BY coalesce(c.code, nullif(btrim(detail_data->>'ClassStudentID'), ''), btrim(overview_data->>'ClassStudentID'), ''),
    coalesce(nullif(btrim(detail_data->>'StudyProgramID'), ''), btrim(overview_data->>'StudyProgramID'), ''),
    regexp_replace(btrim(coalesce(nullif(btrim(detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(detail_data->>'StudentName'), ''), nullif(btrim(detail_data->>'FirstName'), ''), nullif(btrim(overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(overview_data->>'StudentName'), ''), overview_data->>'FirstName', '')), '^.*\s', '') COLLATE "vi-x-icu",
    btrim(coalesce(nullif(btrim(detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(detail_data->>'StudentName'), ''), nullif(btrim(detail_data->>'FirstName'), ''), nullif(btrim(overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(overview_data->>'StudentName'), ''), overview_data->>'FirstName', '')) COLLATE "vi-x-icu",
    students.student_id
LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- name: CountStudents :one
SELECT count(*) FROM students
LEFT JOIN student_classes AS c ON c.id = students.student_class_id
LEFT JOIN cohorts AS h ON h.id = students.cohort_id
WHERE (sqlc.arg(search)::text = '' OR search_text(student_id) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR
search_text(coalesce(nullif(btrim(detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(detail_data->>'StudentName'), ''), nullif(btrim(detail_data->>'FirstName'), ''), nullif(btrim(overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(overview_data->>'StudentName'), ''), overview_data->>'FirstName', '')) LIKE '%' || search_text(sqlc.arg(search)) || '%')
AND (sqlc.arg(class_code)::text = '' OR coalesce(c.code, nullif(btrim(detail_data->>'ClassStudentID'), ''), btrim(overview_data->>'ClassStudentID'), '') = sqlc.arg(class_code))
AND (sqlc.arg(course_code)::text = '' OR coalesce(h.code, nullif(btrim(detail_data->>'CourseID'), ''), btrim(overview_data->>'CourseID')) = sqlc.arg(course_code))
AND (sqlc.arg(status_code)::text = '' OR (CASE WHEN NOT students.is_in_class THEN 'not_in_class' ELSE coalesce(nullif(btrim(detail_data->>'StudyStatusID'), ''), nullif(btrim(overview_data->>'StudyStatusID'), ''), '1') END) = sqlc.arg(status_code))
AND access_student_visible(sqlc.narg(scope_account_id)::smallint, students.student_class_id);

-- Status options of the student list, same rule as its status filter (SPEC 21 §5.1).
-- name: ListStudentStatuses :many
SELECT status_code::text AS code, min(status_name)::text AS name, count(*) AS student_count FROM (
    SELECT CASE WHEN NOT is_in_class THEN 'not_in_class' ELSE coalesce(nullif(btrim(detail_data->>'StudyStatusID'), ''), nullif(btrim(overview_data->>'StudyStatusID'), ''), '1') END AS status_code,
        CASE WHEN NOT is_in_class THEN 'Không còn trong lớp' ELSE coalesce(nullif(btrim(detail_data->>'StudyStatusName'), ''), nullif(btrim(overview_data->>'StudyStatusName'), ''), 'Còn học') END AS status_name
    FROM students
    WHERE access_student_visible(sqlc.narg(scope_account_id)::smallint, student_class_id)
) AS statuses
GROUP BY status_code ORDER BY status_code;

-- Whether a student exists within the advisor scope (SPEC 13 §4.2).
-- name: StudentVisible :one
SELECT access_student_visible(sqlc.narg(scope_account_id)::smallint, student_class_id) FROM students WHERE student_id = sqlc.arg(student_code);

-- name: GetStudent :one
SELECT * FROM students WHERE student_id = $1;

-- name: LockStudent :one
SELECT * FROM students WHERE student_id = $1 FOR UPDATE;

-- name: ImportStudent :one
INSERT INTO students (student_id, overview_data, detail_data, student_class_id, cohort_id, is_in_class)
VALUES ($1, $2, $3, sqlc.narg(student_class_id), sqlc.narg(cohort_id), sqlc.arg(is_in_class))
ON CONFLICT (student_id) DO UPDATE SET
 is_in_class = EXCLUDED.is_in_class,
 student_class_id = EXCLUDED.student_class_id,
 cohort_id = EXCLUDED.cohort_id,
 overview_data = CASE WHEN sqlc.arg(is_detail)::boolean THEN students.overview_data ELSE EXCLUDED.overview_data END,
 detail_data = CASE WHEN sqlc.arg(is_detail)::boolean THEN EXCLUDED.detail_data ELSE students.detail_data END,
 imported_at = now()
RETURNING *;

-- name: UpdateStudentContacts :one
UPDATE students SET custom_student_phone = $2, custom_temporary_address = $3,
custom_parent_phone = $4, custom_updated_at = now() WHERE student_id = $1 RETURNING *;

-- name: RecordStudentAudit :exec
INSERT INTO audit_events (entity_type, entity_id, action, before_data, after_data, admin_id, request_id)
VALUES ('student', $1, $2, $3, $4, $5, $6);

-- name: StudentHistory :many
SELECT * FROM audit_events WHERE entity_type = 'student' AND entity_id = $1 ORDER BY id DESC LIMIT 100;

-- name: GetStudentProfile :one
SELECT sqlc.embed(students), coalesce(c.code, '')::text AS linked_class_code, coalesce(h.code, '')::text AS linked_cohort_code
FROM students
LEFT JOIN student_classes AS c ON c.id = students.student_class_id
LEFT JOIN cohorts AS h ON h.id = students.cohort_id
WHERE students.student_id = $1;

-- name: StudentClassByCode :one
SELECT id, cohort_id FROM student_classes WHERE code = $1 FOR SHARE;

-- name: StudentRelationCodes :one
SELECT
    coalesce((SELECT sc.code FROM student_classes AS sc WHERE sc.id = sqlc.narg(student_class_id)), '')::text AS class_code,
    coalesce((SELECT ch.code FROM cohorts AS ch WHERE ch.id = sqlc.narg(cohort_id)), '')::text AS cohort_code;

-- name: MissingStudentsInClasses :many
SELECT sqlc.embed(students),
    coalesce(c.code, nullif(btrim(students.detail_data->>'ClassStudentID'), ''), btrim(students.overview_data->>'ClassStudentID'), '')::text AS linked_class_code,
    coalesce(h.code, '')::text AS linked_cohort_code
FROM students
LEFT JOIN student_classes AS c ON c.id = students.student_class_id
LEFT JOIN cohorts AS h ON h.id = students.cohort_id
WHERE students.is_in_class
AND coalesce(c.code, nullif(btrim(students.detail_data->>'ClassStudentID'), ''), btrim(students.overview_data->>'ClassStudentID'), '') = ANY(sqlc.arg(class_codes)::text[])
AND NOT (students.student_id = ANY(sqlc.arg(student_ids)::text[]))
ORDER BY students.student_id;

-- name: MarkStudentAbsent :one
UPDATE students SET is_in_class = false, imported_at = now() WHERE student_id = $1 RETURNING *;

-- Kind of the latest decision that changes the study status: leave (3), return (4), dismissal (5)
-- or withdrawal (7). Any other kind, a cancelled decision included, says nothing about it.
-- name: LatestStatusDecisionKind :one
SELECT d.decision_type_id FROM student_decisions d
JOIN academic_terms t ON t.id = d.academic_term_id
JOIN academic_years y ON y.id = t.academic_year_id
WHERE d.student_id = $1 AND d.decision_type_id IN (3, 4, 5, 7)
ORDER BY y.code DESC, t.code DESC, d.sign_date DESC, d.id DESC
LIMIT 1;

-- name: SetStudentDetail :one
UPDATE students SET detail_data = $2 WHERE id = $1 RETURNING *;
