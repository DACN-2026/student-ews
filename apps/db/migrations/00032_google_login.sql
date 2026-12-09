-- +goose Up
-- Google sign-in matches an account by email, so a non-empty email identifies one account.
CREATE UNIQUE INDEX admin_accounts_email_key ON admin_accounts (lower(email)) WHERE email <> '';

-- Google sessions skip the forced password change (SPEC 13 §5.4).
ALTER TABLE admin_sessions
    ADD COLUMN auth_method text NOT NULL DEFAULT 'password' CHECK (auth_method IN ('password', 'google'));

ALTER TABLE admin_auth_events DROP CONSTRAINT admin_auth_events_event_type_check;
ALTER TABLE admin_auth_events ADD CONSTRAINT admin_auth_events_event_type_check CHECK (
    event_type IN ('login_success', 'login_failure', 'logout', 'credentials_changed', 'password_changed', 'password_reset',
        'google_login_success', 'google_login_failure')
);

-- +goose Down
DELETE FROM admin_auth_events WHERE event_type IN ('google_login_success', 'google_login_failure');
ALTER TABLE admin_auth_events DROP CONSTRAINT admin_auth_events_event_type_check;
ALTER TABLE admin_auth_events ADD CONSTRAINT admin_auth_events_event_type_check CHECK (
    event_type IN ('login_success', 'login_failure', 'logout', 'credentials_changed', 'password_changed', 'password_reset')
);
ALTER TABLE admin_sessions DROP COLUMN auth_method;
DROP INDEX admin_accounts_email_key;
