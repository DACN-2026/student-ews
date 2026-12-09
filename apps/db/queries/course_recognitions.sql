-- name: StudentCourseRecognitions :many
SELECT sqlc.embed(r), coalesce(y.code, '')::text AS year_study, coalesce(t.code, '')::text AS term_code
FROM student_course_recognitions r
JOIN students s ON s.id = r.student_id
LEFT JOIN academic_years y ON y.id = r.academic_year_id
LEFT JOIN academic_terms t ON t.id = r.academic_term_id
WHERE r.student_id = sqlc.arg(student_id)
AND access_student_visible(sqlc.narg(scope_account_id)::smallint, s.student_class_id)
ORDER BY y.code NULLS FIRST, t.code NULLS FIRST, r.course_code;

-- name: SaveCourseRecognition :one
INSERT INTO student_course_recognitions (student_id, kind, academic_year_id, academic_term_id, course_code, course_name, credits, curriculum_group_code, study_program_code, is_non_accumulating, score_10, score_4, letter_grade, imported_by)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
ON CONFLICT (student_id, course_code) DO UPDATE SET
 kind=EXCLUDED.kind, academic_year_id=EXCLUDED.academic_year_id, academic_term_id=EXCLUDED.academic_term_id,
 course_name=EXCLUDED.course_name, credits=EXCLUDED.credits, curriculum_group_code=EXCLUDED.curriculum_group_code,
 study_program_code=EXCLUDED.study_program_code, is_non_accumulating=EXCLUDED.is_non_accumulating,
 score_10=EXCLUDED.score_10, score_4=EXCLUDED.score_4, letter_grade=EXCLUDED.letter_grade,
 imported_by=EXCLUDED.imported_by, updated_at=now()
RETURNING *;

-- name: CourseRecognitionsForCurriculumProgress :many
SELECT sqlc.embed(r), coalesce(y.code, '')::text AS year_study, coalesce(t.code, '')::text AS term_code
FROM student_course_recognitions r
JOIN students s ON s.id = r.student_id
LEFT JOIN academic_years y ON y.id = r.academic_year_id
LEFT JOIN academic_terms t ON t.id = r.academic_term_id
WHERE (cardinality(sqlc.arg(cohort_ids)::bigint[]) = 0 OR s.cohort_id = ANY (sqlc.arg(cohort_ids)::bigint[]))
AND (cardinality(sqlc.arg(student_class_ids)::bigint[]) = 0 OR s.student_class_id = ANY (sqlc.arg(student_class_ids)::bigint[]))
AND access_student_visible(sqlc.narg(scope_account_id)::smallint, s.student_class_id)
ORDER BY r.student_id, y.code NULLS FIRST, t.code NULLS FIRST, r.course_code;
