-- name: ListAccounts :many
SELECT a.id, a.username, a.full_name, a.email, a.is_active, a.must_change_password, a.last_login_at, a.created_at,
    coalesce((SELECT array_agg(r.role ORDER BY r.role) FROM account_roles r WHERE r.account_id = a.id), '{}')::text[] AS roles
FROM admin_accounts a
WHERE (sqlc.arg(search)::text = '' OR search_text(a.username) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR search_text(a.full_name) LIKE '%' || search_text(sqlc.arg(search)) || '%' OR search_text(a.email) LIKE '%' || search_text(sqlc.arg(search)) || '%')
AND (sqlc.arg(role)::text = '' OR EXISTS (SELECT 1 FROM account_roles r WHERE r.account_id = a.id AND r.role = sqlc.arg(role)))
AND (sqlc.narg(is_active)::boolean IS NULL OR a.is_active = sqlc.narg(is_active))
ORDER BY a.username;

-- name: GetAccount :one
SELECT a.id, a.username, a.full_name, a.email, a.is_active, a.must_change_password, a.last_login_at, a.created_at,
    coalesce((SELECT array_agg(r.role ORDER BY r.role) FROM account_roles r WHERE r.account_id = a.id), '{}')::text[] AS roles
FROM admin_accounts a
WHERE a.id = $1;

-- name: LockAccount :one
SELECT id FROM admin_accounts WHERE id = $1 FOR UPDATE;

-- name: AccountUsernameExists :one
SELECT EXISTS (SELECT 1 FROM admin_accounts WHERE lower(username) = lower($1));

-- name: AccountEmailInUse :one
SELECT EXISTS (
    SELECT 1 FROM admin_accounts
    WHERE email <> '' AND lower(email) = lower(sqlc.arg(email)) AND id <> sqlc.arg(exclude_id)
);

-- name: CreateAccount :one
INSERT INTO admin_accounts (username, password_hash, full_name, email, must_change_password)
VALUES ($1, $2, $3, $4, true)
RETURNING id;

-- name: UpdateAccountProfile :exec
UPDATE admin_accounts SET full_name = $2, email = $3, is_active = $4, updated_at = now() WHERE id = $1;

-- name: ResetAccountPassword :exec
UPDATE admin_accounts SET password_hash = $2, must_change_password = true, updated_at = now() WHERE id = $1;

-- name: DeleteAccountRoles :exec
DELETE FROM account_roles WHERE account_id = $1;

-- name: InsertAccountRole :exec
INSERT INTO account_roles (account_id, role) VALUES ($1, $2);

-- Serializes changes that could remove the last active administrator.
-- name: SerializeAccountChanges :exec
SELECT pg_advisory_xact_lock(360, 27);

-- name: CountActiveAdmins :one
SELECT count(*) FROM admin_accounts a
WHERE a.is_active AND EXISTS (SELECT 1 FROM account_roles r WHERE r.account_id = a.id AND r.role = 'ADMIN');

-- name: RevokeAllAccountSessions :exec
UPDATE admin_sessions SET revoked_at = now() WHERE admin_id = $1 AND revoked_at IS NULL;

-- name: RecordAccessAudit :exec
INSERT INTO audit_events (entity_type, entity_id, action, before_data, after_data, admin_id, request_id)
VALUES ($1, $2, $3, $4, $5, $6, $7);

-- name: RecordAccountAuthEvent :exec
INSERT INTO admin_auth_events (event_type, admin_id, request_id) VALUES ($1, $2, $3);

-- name: AccountHistory :many
SELECT e.*, coalesce(a.username, '')::text AS actor_username
FROM audit_events e LEFT JOIN admin_accounts a ON a.id = e.admin_id
WHERE e.entity_type = 'account' AND e.entity_id = $1
ORDER BY e.occurred_at DESC, e.id DESC LIMIT 100;

-- name: ListAdvisorAssignments :many
SELECT aa.id, aa.account_id, aa.student_class_id, aa.academic_year_id, aa.created_at,
    a.username, a.full_name, a.is_active,
    EXISTS (SELECT 1 FROM account_roles r WHERE r.account_id = a.id AND r.role = 'ADVISOR') AS has_advisor_role,
    c.code AS class_code, c.name AS class_name, y.code AS academic_year_code
FROM advisor_assignments aa
JOIN admin_accounts a ON a.id = aa.account_id
JOIN student_classes c ON c.id = aa.student_class_id
JOIN academic_years y ON y.id = aa.academic_year_id
WHERE (sqlc.arg(academic_year_id)::bigint = 0 OR aa.academic_year_id = sqlc.arg(academic_year_id))
AND (sqlc.arg(student_class_id)::bigint = 0 OR aa.student_class_id = sqlc.arg(student_class_id))
AND (sqlc.arg(account_id)::smallint = 0 OR aa.account_id = sqlc.arg(account_id))
ORDER BY y.code DESC, c.code, a.username;

-- name: AccountHasRole :one
SELECT EXISTS (SELECT 1 FROM account_roles WHERE account_id = $1 AND role = $2);

-- name: StudentClassExists :one
SELECT EXISTS (SELECT 1 FROM student_classes WHERE id = $1);

-- name: AcademicYearExists :one
SELECT EXISTS (SELECT 1 FROM academic_years WHERE id = $1);

-- name: InsertAdvisorAssignment :one
INSERT INTO advisor_assignments (account_id, student_class_id, academic_year_id, created_by)
VALUES ($1, $2, $3, $4)
ON CONFLICT (account_id, student_class_id, academic_year_id) DO NOTHING
RETURNING *;

-- name: DeleteAdvisorAssignment :one
DELETE FROM advisor_assignments WHERE id = $1 RETURNING *;

-- Assignments of the source year whose account still has the advisor role.
-- name: CopyAdvisorAssignments :many
INSERT INTO advisor_assignments (account_id, student_class_id, academic_year_id, created_by)
SELECT aa.account_id, aa.student_class_id, sqlc.arg(to_academic_year_id), sqlc.arg(created_by)
FROM advisor_assignments aa
WHERE aa.academic_year_id = sqlc.arg(from_academic_year_id)
AND EXISTS (SELECT 1 FROM account_roles r WHERE r.account_id = aa.account_id AND r.role = 'ADVISOR')
ON CONFLICT (account_id, student_class_id, academic_year_id) DO NOTHING
RETURNING *;

-- Classes and academic years an advisor may see records of (SPEC 13 §4.3).
-- name: AdvisorScopePairs :many
SELECT student_class_id, academic_year_id FROM advisor_assignments WHERE account_id = $1;
