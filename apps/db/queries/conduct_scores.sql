-- name: ListConductScores :many
SELECT sqlc.embed(d), sqlc.embed(s)
FROM student_conduct_scores d JOIN students s ON s.id = d.student_id
WHERE (sqlc.arg(student_code)::text = '' OR s.student_id = sqlc.arg(student_code))
AND (sqlc.arg(search)::text = '' OR search_text(s.student_id) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR
search_text(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) LIKE '%' || search_text(sqlc.arg(search)) || '%')
AND (sqlc.arg(academic_year_id)::bigint = 0 OR d.academic_year_id = sqlc.arg(academic_year_id))
AND (sqlc.arg(academic_term_id)::bigint = 0 OR d.academic_term_id = sqlc.arg(academic_term_id))
AND (sqlc.arg(class_code)::text = '' OR d.class_code = sqlc.arg(class_code))
AND d.term_id <> 'HK03' -- the summer term is never assessed
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, d.student_class_id, d.academic_year_id)
-- Newest term first; inside it class, specialization (the program code ends in it), then
-- Vietnamese name order: given name (the last word) first, then the whole name.
ORDER BY d.year_study DESC, d.term_id DESC, d.class_code, coalesce(nullif(btrim(s.detail_data->>'StudyProgramID'), ''), btrim(s.overview_data->>'StudyProgramID'), ''),
    regexp_replace(btrim(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')), '^.*\s', '') COLLATE "vi-x-icu",
    btrim(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) COLLATE "vi-x-icu",
    s.student_id
LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- The latest term, by academic time, with a score the class filter and scope would show.
-- name: LatestConductScoreTerm :one
SELECT y.id AS academic_year_id, t.id AS academic_term_id, y.code AS year_code, t.code AS term_code
FROM student_conduct_scores d
JOIN academic_years y ON y.id = d.academic_year_id
JOIN academic_terms t ON t.id = d.academic_term_id
WHERE (sqlc.arg(class_code)::text = '' OR d.class_code = sqlc.arg(class_code))
AND d.term_id <> 'HK03'
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, d.student_class_id, d.academic_year_id)
ORDER BY y.code DESC, t.code DESC
LIMIT 1;

-- name: CountConductScores :one
SELECT count(*) AS total_count
FROM student_conduct_scores d JOIN students s ON s.id = d.student_id
WHERE (sqlc.arg(student_code)::text = '' OR s.student_id = sqlc.arg(student_code))
AND (sqlc.arg(search)::text = '' OR search_text(s.student_id) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR
search_text(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) LIKE '%' || search_text(sqlc.arg(search)) || '%')
AND (sqlc.arg(academic_year_id)::bigint = 0 OR d.academic_year_id = sqlc.arg(academic_year_id))
AND (sqlc.arg(academic_term_id)::bigint = 0 OR d.academic_term_id = sqlc.arg(academic_term_id))
AND (sqlc.arg(class_code)::text = '' OR d.class_code = sqlc.arg(class_code))
AND d.term_id <> 'HK03'
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, d.student_class_id, d.academic_year_id);

-- name: GetConductScore :one
SELECT sqlc.embed(d), sqlc.embed(s) FROM student_conduct_scores d JOIN students s ON s.id = d.student_id WHERE d.id = sqlc.arg(id)
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, d.student_class_id, d.academic_year_id);

-- name: ConductScoreByKey :one
SELECT * FROM student_conduct_scores WHERE student_id = $1 AND academic_term_id = $2;

-- name: SerializeConductScoreImports :exec
SELECT pg_advisory_xact_lock(360, 12);

-- name: SaveConductScore :one
INSERT INTO student_conduct_scores (student_id, year_study, term_id, class_code, source_data, imported_by, academic_year_id, academic_term_id, student_class_id)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
ON CONFLICT (student_id, academic_term_id) DO UPDATE SET
 academic_year_id=EXCLUDED.academic_year_id, student_class_id=EXCLUDED.student_class_id,
 year_study=EXCLUDED.year_study, term_id=EXCLUDED.term_id,
 class_code=EXCLUDED.class_code, source_data=EXCLUDED.source_data,
 imported_by=EXCLUDED.imported_by, updated_at=now()
RETURNING *;

-- name: RecordConductScoreAudit :exec
INSERT INTO audit_events (entity_type, entity_id, action, before_data, after_data, admin_id, request_id)
VALUES ('student_conduct_score', $1, $2, $3, $4, $5, $6);

-- name: ConductScoreHistory :many
SELECT * FROM audit_events WHERE entity_type='student_conduct_score' AND entity_id=$1
ORDER BY occurred_at DESC,id DESC LIMIT $2 OFFSET $3;

-- name: CountConductScoreHistory :one
SELECT count(*) FROM audit_events WHERE entity_type='student_conduct_score' AND entity_id=$1;

-- name: ConductAcademicYearByCode :one
SELECT id FROM academic_years WHERE code = $1 FOR SHARE;

-- name: ConductAcademicTermByCode :one
SELECT id FROM academic_terms WHERE academic_year_id = $1 AND code = $2 FOR SHARE;
