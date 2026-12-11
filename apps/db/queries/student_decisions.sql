-- name: ListStudentDecisions :many
SELECT sqlc.embed(d), sqlc.embed(s)
FROM student_decisions d JOIN students s ON s.id = d.student_id
WHERE (sqlc.arg(student_code)::text = '' OR s.student_id = sqlc.arg(student_code))
AND (sqlc.arg(search)::text = '' OR search_text(s.student_id) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR search_text(d.decision_number) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR
search_text(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) LIKE '%' || search_text(sqlc.arg(search)) || '%')
AND (sqlc.arg(year_study)::text = '' OR d.year_study = sqlc.arg(year_study))
AND (sqlc.arg(term_id)::text = '' OR d.term_id = sqlc.arg(term_id))
AND (sqlc.narg(is_academic_warning)::boolean IS NULL OR d.is_academic_warning = sqlc.narg(is_academic_warning))
AND (sqlc.narg(decision_type_id)::integer IS NULL OR d.decision_type_id = sqlc.narg(decision_type_id))
AND (sqlc.narg(sign_from)::date IS NULL OR d.sign_date >= sqlc.narg(sign_from))
AND (sqlc.narg(sign_to)::date IS NULL OR d.sign_date <= sqlc.narg(sign_to))
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, s.student_class_id, d.academic_year_id)
ORDER BY d.sign_date DESC, d.id DESC LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- name: CountStudentDecisions :one
SELECT count(*) AS total_count,
    count(*) FILTER (WHERE d.is_academic_warning) AS academic_warning_count,
    count(DISTINCT d.student_id) FILTER (WHERE d.is_academic_warning) AS academic_warning_student_count
FROM student_decisions d JOIN students s ON s.id = d.student_id
WHERE (sqlc.arg(student_code)::text = '' OR s.student_id = sqlc.arg(student_code))
AND (sqlc.arg(search)::text = '' OR search_text(s.student_id) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR search_text(d.decision_number) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR
search_text(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) LIKE '%' || search_text(sqlc.arg(search)) || '%')
AND (sqlc.arg(year_study)::text = '' OR d.year_study = sqlc.arg(year_study))
AND (sqlc.arg(term_id)::text = '' OR d.term_id = sqlc.arg(term_id))
AND (sqlc.narg(is_academic_warning)::boolean IS NULL OR d.is_academic_warning = sqlc.narg(is_academic_warning))
AND (sqlc.narg(decision_type_id)::integer IS NULL OR d.decision_type_id = sqlc.narg(decision_type_id))
AND (sqlc.narg(sign_from)::date IS NULL OR d.sign_date >= sqlc.narg(sign_from))
AND (sqlc.narg(sign_to)::date IS NULL OR d.sign_date <= sqlc.narg(sign_to))
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, s.student_class_id, d.academic_year_id);

-- name: GetStudentDecision :one
SELECT sqlc.embed(d), sqlc.embed(s) FROM student_decisions d JOIN students s ON s.id = d.student_id WHERE d.id = sqlc.arg(id)
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, s.student_class_id, d.academic_year_id);

-- name: StudentDecisionByKey :one
SELECT * FROM student_decisions WHERE student_id = $1 AND decision_number = $2;

-- name: SerializeStudentDecisionImports :exec
SELECT pg_advisory_xact_lock(360, 9);

-- name: SaveStudentDecision :one
INSERT INTO student_decisions (student_id, decision_number, year_study, term_id, decision_type_id, sign_date, source_update_date, source_data, imported_by, academic_year_id, academic_term_id)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
ON CONFLICT (student_id, decision_number) DO UPDATE SET
 academic_year_id=EXCLUDED.academic_year_id, academic_term_id=EXCLUDED.academic_term_id,
 year_study=EXCLUDED.year_study, term_id=EXCLUDED.term_id, decision_type_id=EXCLUDED.decision_type_id,
 sign_date=EXCLUDED.sign_date, source_update_date=EXCLUDED.source_update_date, source_data=EXCLUDED.source_data,
 imported_by=EXCLUDED.imported_by, updated_at=now()
RETURNING *;

-- name: RecordStudentDecisionAudit :exec
INSERT INTO audit_events (entity_type, entity_id, action, before_data, after_data, admin_id, request_id)
VALUES ('student_decision', $1, $2, $3, $4, $5, $6);

-- name: StudentDecisionHistory :many
SELECT * FROM audit_events WHERE entity_type='student_decision' AND entity_id=$1
ORDER BY occurred_at DESC,id DESC LIMIT $2 OFFSET $3;

-- name: CountStudentDecisionHistory :one
SELECT count(*) FROM audit_events WHERE entity_type='student_decision' AND entity_id=$1;

-- name: DecisionAcademicYearByCode :one
SELECT id FROM academic_years WHERE code = $1 FOR SHARE;

-- name: DecisionAcademicTermByCode :one
SELECT id FROM academic_terms WHERE academic_year_id = $1 AND code = $2 FOR SHARE;
