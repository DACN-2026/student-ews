-- name: ListTuitionExemptions :many
SELECT sqlc.embed(d), sqlc.embed(s)
FROM student_tuition_exemptions d JOIN students s ON s.id = d.student_id
WHERE (sqlc.arg(student_code)::text = '' OR s.student_id = sqlc.arg(student_code))
AND (sqlc.arg(search)::text = '' OR search_text(s.student_id) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR search_text(d.decision_number) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR
search_text(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) LIKE '%' || search_text(sqlc.arg(search)) || '%')
AND (sqlc.arg(year_study)::text = '' OR d.year_study = sqlc.arg(year_study))
AND (sqlc.arg(term_id)::text = '' OR d.term_id = sqlc.arg(term_id))
AND (sqlc.arg(fee_object_dic_id)::text = '' OR d.fee_object_dic_id = sqlc.arg(fee_object_dic_id))
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, s.student_class_id, (SELECT y.id FROM academic_years y WHERE y.code = d.year_study))
ORDER BY d.year_study DESC, d.term_id DESC, d.id DESC LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- name: CountTuitionExemptions :one
SELECT count(*) AS total_count
FROM student_tuition_exemptions d JOIN students s ON s.id = d.student_id
WHERE (sqlc.arg(student_code)::text = '' OR s.student_id = sqlc.arg(student_code))
AND (sqlc.arg(search)::text = '' OR search_text(s.student_id) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR search_text(d.decision_number) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR
search_text(coalesce(nullif(btrim(s.detail_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.detail_data->>'StudentName'), ''), nullif(btrim(s.detail_data->>'FirstName'), ''), nullif(btrim(s.overview_data->>'StudentNameWithoutID'), ''), nullif(btrim(s.overview_data->>'StudentName'), ''), s.overview_data->>'FirstName', '')) LIKE '%' || search_text(sqlc.arg(search)) || '%')
AND (sqlc.arg(year_study)::text = '' OR d.year_study = sqlc.arg(year_study))
AND (sqlc.arg(term_id)::text = '' OR d.term_id = sqlc.arg(term_id))
AND (sqlc.arg(fee_object_dic_id)::text = '' OR d.fee_object_dic_id = sqlc.arg(fee_object_dic_id))
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, s.student_class_id, (SELECT y.id FROM academic_years y WHERE y.code = d.year_study));

-- name: GetTuitionExemption :one
SELECT sqlc.embed(d), sqlc.embed(s) FROM student_tuition_exemptions d JOIN students s ON s.id = d.student_id WHERE d.id = sqlc.arg(id)
AND access_record_visible(sqlc.narg(scope_account_id)::smallint, s.student_class_id, (SELECT y.id FROM academic_years y WHERE y.code = d.year_study));

-- name: TuitionExemptionByKey :one
SELECT * FROM student_tuition_exemptions WHERE student_id = $1 AND fee_object_id = $2;

-- name: SerializeTuitionExemptionImports :exec
SELECT pg_advisory_xact_lock(360, 11);

-- name: SaveTuitionExemption :one
INSERT INTO student_tuition_exemptions (student_id, fee_object_id, year_study, term_id, fee_object_dic_id, coefficient_basis_points, decision_number, source_data, imported_by)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
ON CONFLICT (student_id, fee_object_id) DO UPDATE SET
 year_study=EXCLUDED.year_study, term_id=EXCLUDED.term_id, fee_object_dic_id=EXCLUDED.fee_object_dic_id,
 coefficient_basis_points=EXCLUDED.coefficient_basis_points, decision_number=EXCLUDED.decision_number, source_data=EXCLUDED.source_data,
 imported_by=EXCLUDED.imported_by, updated_at=now()
RETURNING *;

-- name: RecordTuitionExemptionAudit :exec
INSERT INTO audit_events (entity_type, entity_id, action, before_data, after_data, admin_id, request_id)
VALUES ('student_tuition_exemption', $1, $2, $3, $4, $5, $6);

-- name: TuitionExemptionHistory :many
SELECT * FROM audit_events WHERE entity_type='student_tuition_exemption' AND entity_id=$1
ORDER BY occurred_at DESC,id DESC LIMIT $2 OFFSET $3;

-- name: CountTuitionExemptionHistory :one
SELECT count(*) FROM audit_events WHERE entity_type='student_tuition_exemption' AND entity_id=$1;
-- name: TuitionExemptionCategories :many
SELECT DISTINCT fee_object_dic_id AS code, source_data->>'FeeObjectDicName' AS name FROM student_tuition_exemptions ORDER BY code, name;
