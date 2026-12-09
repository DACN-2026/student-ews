-- name: InsertAdminIfMissing :execrows
INSERT INTO admin_accounts (id, username, password_hash)
VALUES (1, $1, $2)
ON CONFLICT (id) DO NOTHING;

-- name: GetAdminCredentialsForUpdate :one
SELECT id, username, password_hash
FROM admin_accounts
WHERE id = 1
FOR UPDATE;

-- name: GetAccountCredentialsByUsername :one
SELECT id, username, password_hash, is_active
FROM admin_accounts
WHERE username = $1;

-- name: GetAccountByEmail :one
SELECT id, is_active
FROM admin_accounts
WHERE email <> '' AND lower(email) = lower($1);

-- name: GetAccountCredentialsForUpdate :one
SELECT id, username, password_hash
FROM admin_accounts
WHERE id = $1
FOR UPDATE;

-- name: UpdateAdminCredentials :exec
UPDATE admin_accounts
SET username = $1, password_hash = $2, updated_at = now()
WHERE id = 1;

-- The bootstrap account always stays an active administrator.
-- name: EnsureBootstrapAdmin :exec
WITH activated AS (
    UPDATE admin_accounts SET is_active = true WHERE id = 1 AND NOT is_active
)
INSERT INTO account_roles (account_id, role) VALUES (1, 'ADMIN')
ON CONFLICT DO NOTHING;

-- name: UpdateAccountPassword :exec
UPDATE admin_accounts
SET password_hash = $2, must_change_password = $3, updated_at = now()
WHERE id = $1;

-- name: RecordAccountLogin :exec
UPDATE admin_accounts SET last_login_at = now() WHERE id = $1;

-- name: RevokeAllAdminSessions :exec
UPDATE admin_sessions
SET revoked_at = now()
WHERE admin_id = 1 AND revoked_at IS NULL;

-- name: RevokeAccountSessions :exec
UPDATE admin_sessions
SET revoked_at = now()
WHERE admin_id = sqlc.arg(admin_id) AND revoked_at IS NULL
AND token_hash <> sqlc.arg(keep_token_hash);

-- name: DeleteInactiveAdminSessions :exec
DELETE FROM admin_sessions
WHERE expires_at <= now() OR revoked_at IS NOT NULL;

-- name: CreateAdminSession :one
INSERT INTO admin_sessions (token_hash, admin_id, auth_method, expires_at)
VALUES ($1, $2, $3, now() + interval '8 hours')
RETURNING expires_at;

-- A Google session does not use the password, so it is never forced to change it.
-- name: GetActiveAdminSession :one
SELECT s.admin_id, a.username, a.full_name,
    (a.must_change_password AND s.auth_method = 'password')::boolean AS must_change_password, s.expires_at,
    coalesce((SELECT array_agg(r.role ORDER BY r.role) FROM account_roles r WHERE r.account_id = a.id), '{}')::text[] AS roles
FROM admin_sessions AS s
JOIN admin_accounts AS a ON a.id = s.admin_id
WHERE s.token_hash = $1
  AND s.revoked_at IS NULL
  AND s.expires_at > now()
  AND a.is_active;

-- name: RevokeAdminSession :execrows
UPDATE admin_sessions
SET revoked_at = now()
WHERE token_hash = $1 AND revoked_at IS NULL;

-- name: RecordAdminAuthEvent :exec
INSERT INTO admin_auth_events (event_type, admin_id, request_id)
VALUES ($1, $2, $3);
