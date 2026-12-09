-- +goose Up
CREATE TABLE admin_accounts (
    id smallint PRIMARY KEY CHECK (id = 1),
    username varchar(100) NOT NULL UNIQUE,
    password_hash text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE admin_sessions (
    token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    admin_id smallint NOT NULL REFERENCES admin_accounts (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    CHECK (expires_at > created_at)
);

CREATE INDEX admin_sessions_active_admin_idx
    ON admin_sessions (admin_id, expires_at)
    WHERE revoked_at IS NULL;

CREATE TABLE admin_auth_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_type text NOT NULL CHECK (
        event_type IN ('login_success', 'login_failure', 'logout', 'credentials_changed')
    ),
    admin_id smallint REFERENCES admin_accounts (id),
    request_id varchar(128),
    occurred_at timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE admin_auth_events;
DROP TABLE admin_sessions;
DROP TABLE admin_accounts;
