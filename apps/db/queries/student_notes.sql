-- name: ListStudentNotes :many
SELECT sqlc.embed(student_notes), coalesce(nullif(admin_accounts.full_name, ''), admin_accounts.username)::text AS created_by_name
FROM student_notes
JOIN admin_accounts ON admin_accounts.id = student_notes.created_by
WHERE student_notes.student_id = $1 AND student_notes.deleted_at IS NULL
ORDER BY student_notes.created_at DESC, student_notes.id DESC
LIMIT $2 OFFSET $3;

-- name: CountStudentNotes :one
SELECT count(*) FROM student_notes WHERE student_id = $1 AND deleted_at IS NULL;

-- name: StudentNoteAuthor :one
SELECT coalesce(nullif(full_name, ''), username)::text AS name FROM admin_accounts WHERE id = $1;

-- name: LockStudentNote :one
SELECT * FROM student_notes WHERE id = $1 AND student_id = $2 AND deleted_at IS NULL FOR UPDATE;

-- name: CreateStudentNote :one
INSERT INTO student_notes (student_id, content, created_by) VALUES ($1, $2, $3) RETURNING *;

-- name: UpdateStudentNote :one
UPDATE student_notes SET content = $2, updated_at = now() WHERE id = $1 RETURNING *;

-- name: DeleteStudentNote :one
UPDATE student_notes SET deleted_at = now() WHERE id = $1 RETURNING *;

-- name: RecordStudentNoteAudit :exec
INSERT INTO audit_events (entity_type, entity_id, action, before_data, after_data, admin_id, request_id)
VALUES ('student_note', $1, $2, $3, $4, $5, $6);
