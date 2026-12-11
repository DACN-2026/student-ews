-- name: StudentCourseScores :many
SELECT sc.* FROM student_course_scores sc
JOIN student_course_registrations r ON r.id = sc.registration_id
WHERE r.student_id = sqlc.arg(student_id)
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, r.student_class_id, r.academic_year_id)
ORDER BY sc.registration_id;

-- name: StudentTermResults :many
SELECT * FROM student_term_results tr WHERE tr.student_id = sqlc.arg(student_id)
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, tr.student_class_id, tr.academic_year_id)
ORDER BY tr.academic_term_id;

-- name: SaveCourseScore :one
INSERT INTO student_course_scores (registration_id, score_10, score_4, letter_grade, imported_by)
VALUES ($1,$2,$3,$4,$5)
ON CONFLICT (registration_id) DO UPDATE SET
 score_10=EXCLUDED.score_10, score_4=EXCLUDED.score_4, letter_grade=EXCLUDED.letter_grade,
 imported_by=EXCLUDED.imported_by, updated_at=now()
RETURNING *;

-- name: SaveTermResult :one
INSERT INTO student_term_results (student_id, academic_year_id, academic_term_id, student_class_id, term_gpa_4, term_gpa_10, term_passed_credits, cumulative_gpa_4, cumulative_gpa_10, cumulative_passed_credits, cumulative_studied_credits, classification, imported_by)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
ON CONFLICT (student_id, academic_term_id) DO UPDATE SET
 academic_year_id=EXCLUDED.academic_year_id, student_class_id=EXCLUDED.student_class_id,
 term_gpa_4=EXCLUDED.term_gpa_4, term_gpa_10=EXCLUDED.term_gpa_10, term_passed_credits=EXCLUDED.term_passed_credits,
 cumulative_gpa_4=EXCLUDED.cumulative_gpa_4, cumulative_gpa_10=EXCLUDED.cumulative_gpa_10,
 cumulative_passed_credits=EXCLUDED.cumulative_passed_credits, cumulative_studied_credits=EXCLUDED.cumulative_studied_credits,
 classification=EXCLUDED.classification, imported_by=EXCLUDED.imported_by, updated_at=now()
RETURNING *;

-- name: RecordScoreAudit :exec
INSERT INTO audit_events (entity_type, entity_id, action, before_data, after_data, admin_id, request_id)
VALUES ($1, $2, $3, $4, $5, $6, $7);

-- name: ListTermResults :many
SELECT sqlc.embed(s), sqlc.embed(tr), y.code AS year_study, t.code AS term_code, c.code AS class_code
FROM student_term_results tr
JOIN students s ON s.id = tr.student_id
JOIN academic_years y ON y.id = tr.academic_year_id
JOIN academic_terms t ON t.id = tr.academic_term_id
JOIN student_classes c ON c.id = tr.student_class_id
WHERE (sqlc.arg(search)::text = '' OR search_text(s.student_id) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR
search_text(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) LIKE '%' || search_text(sqlc.arg(search)) || '%')
AND (sqlc.arg(academic_year_id)::bigint = 0 OR tr.academic_year_id = sqlc.arg(academic_year_id))
AND (sqlc.arg(academic_term_id)::bigint = 0 OR tr.academic_term_id = sqlc.arg(academic_term_id))
AND (sqlc.arg(class_code)::text = '' OR c.code = sqlc.arg(class_code))
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, tr.student_class_id, tr.academic_year_id)
-- Newest term first; inside it class, specialization (the program code ends in it), then
-- Vietnamese name order: given name (the last word) first, then the whole name.
ORDER BY y.code DESC, t.code DESC, c.code, coalesce(nullif(btrim(s.detail_data->>'StudyProgramID'), ''), btrim(s.overview_data->>'StudyProgramID'), ''),
    regexp_replace(btrim(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')), '^.*\s', '') COLLATE "vi-x-icu",
    btrim(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) COLLATE "vi-x-icu",
    s.student_id
LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- name: CountTermResults :one
SELECT count(*) AS total_count
FROM student_term_results tr
JOIN students s ON s.id = tr.student_id
JOIN student_classes c ON c.id = tr.student_class_id
WHERE (sqlc.arg(search)::text = '' OR search_text(s.student_id) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR
search_text(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) LIKE '%' || search_text(sqlc.arg(search)) || '%')
AND (sqlc.arg(academic_year_id)::bigint = 0 OR tr.academic_year_id = sqlc.arg(academic_year_id))
AND (sqlc.arg(academic_term_id)::bigint = 0 OR tr.academic_term_id = sqlc.arg(academic_term_id))
AND (sqlc.arg(class_code)::text = '' OR c.code = sqlc.arg(class_code))
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, tr.student_class_id, tr.academic_year_id);
