-- +goose Up
-- The system log (SPEC 13 §5.3) lists events newest first across all entities and accounts.
CREATE INDEX audit_events_occurred_idx ON audit_events (occurred_at DESC, id DESC);
CREATE INDEX admin_auth_events_occurred_idx ON admin_auth_events (occurred_at DESC, id DESC);

-- +goose Down
DROP INDEX admin_auth_events_occurred_idx;
DROP INDEX audit_events_occurred_idx;
