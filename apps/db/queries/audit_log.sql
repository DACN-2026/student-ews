-- System log (SPEC 13 §5.3): change events and authentication events across all accounts.

-- name: ListAuditEvents :many
SELECT e.id, e.entity_type, e.entity_id, e.action, e.admin_id, e.request_id, e.occurred_at,
    a.username AS actor_username, a.full_name AS actor_full_name
FROM audit_events e JOIN admin_accounts a ON a.id = e.admin_id
WHERE (sqlc.arg(account_id)::smallint = 0 OR e.admin_id = sqlc.arg(account_id))
AND (sqlc.arg(entity_type)::text = '' OR e.entity_type = sqlc.arg(entity_type))
AND (sqlc.arg(action)::text = '' OR e.action = sqlc.arg(action))
AND (sqlc.arg(request_id)::text = '' OR e.request_id = sqlc.arg(request_id))
AND (sqlc.narg(occurred_from)::timestamptz IS NULL OR e.occurred_at >= sqlc.narg(occurred_from))
AND (sqlc.narg(occurred_to)::timestamptz IS NULL OR e.occurred_at < sqlc.narg(occurred_to))
ORDER BY e.occurred_at DESC, e.id DESC
LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- name: CountAuditEvents :one
SELECT count(*) FROM audit_events e
WHERE (sqlc.arg(account_id)::smallint = 0 OR e.admin_id = sqlc.arg(account_id))
AND (sqlc.arg(entity_type)::text = '' OR e.entity_type = sqlc.arg(entity_type))
AND (sqlc.arg(action)::text = '' OR e.action = sqlc.arg(action))
AND (sqlc.arg(request_id)::text = '' OR e.request_id = sqlc.arg(request_id))
AND (sqlc.narg(occurred_from)::timestamptz IS NULL OR e.occurred_at >= sqlc.narg(occurred_from))
AND (sqlc.narg(occurred_to)::timestamptz IS NULL OR e.occurred_at < sqlc.narg(occurred_to));

-- name: GetAuditEvent :one
SELECT e.*, a.username AS actor_username, a.full_name AS actor_full_name
FROM audit_events e JOIN admin_accounts a ON a.id = e.admin_id
WHERE e.id = $1;

-- name: AuditEventKinds :many
SELECT entity_type, action, count(*) AS events
FROM audit_events GROUP BY entity_type, action ORDER BY entity_type, action;

-- name: ListAuthEvents :many
SELECT e.id, e.event_type, e.admin_id, e.request_id, e.occurred_at,
    coalesce(a.username, '')::text AS username, coalesce(a.full_name, '')::text AS full_name
FROM admin_auth_events e LEFT JOIN admin_accounts a ON a.id = e.admin_id
WHERE (sqlc.arg(account_id)::smallint = 0 OR e.admin_id = sqlc.arg(account_id))
AND (sqlc.arg(event_type)::text = '' OR e.event_type = sqlc.arg(event_type))
AND (sqlc.narg(occurred_from)::timestamptz IS NULL OR e.occurred_at >= sqlc.narg(occurred_from))
AND (sqlc.narg(occurred_to)::timestamptz IS NULL OR e.occurred_at < sqlc.narg(occurred_to))
ORDER BY e.occurred_at DESC, e.id DESC
LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);

-- name: CountAuthEvents :one
SELECT count(*) FROM admin_auth_events e
WHERE (sqlc.arg(account_id)::smallint = 0 OR e.admin_id = sqlc.arg(account_id))
AND (sqlc.arg(event_type)::text = '' OR e.event_type = sqlc.arg(event_type))
AND (sqlc.narg(occurred_from)::timestamptz IS NULL OR e.occurred_at >= sqlc.narg(occurred_from))
AND (sqlc.narg(occurred_to)::timestamptz IS NULL OR e.occurred_at < sqlc.narg(occurred_to));
