package auth

import (
	"context"
	"encoding/base64"
	"errors"
	"testing"
	"time"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/config"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database"
)

func TestAdminBootstrapAndSessionLifecycle(t *testing.T) {
	cfg, err := config.Load()
	if err != nil {
		t.Skip("set PostgreSQL and admin environment variables to run authentication integration checks")
	}
	if cfg.DBName != "academic360_test" {
		t.Skip("authentication integration checks only run against academic360_test")
	}

	pool, err := database.NewPool(context.Background(), cfg)
	if err != nil {
		t.Skipf("create authentication test database pool: %v", err)
	}
	defer pool.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	var databaseName string
	if err := pool.QueryRow(ctx, "SELECT current_database()").Scan(&databaseName); err != nil {
		t.Fatalf("read current database: %v", err)
	}
	if databaseName != "academic360_test" {
		t.Fatalf("connected to %q, want academic360_test", databaseName)
	}
	var authTablesExist bool
	if err := pool.QueryRow(ctx, "SELECT to_regclass('admin_accounts') IS NOT NULL").Scan(&authTablesExist); err != nil {
		t.Fatalf("check authentication schema: %v", err)
	}
	if !authTablesExist {
		t.Skip("apply the P1-03 migration to academic360_test before running authentication integration checks")
	}
	if _, err := pool.Exec(ctx, "TRUNCATE admin_auth_events, admin_sessions, admin_accounts RESTART IDENTITY"); err != nil {
		t.Fatalf("reset authentication test data: %v", err)
	}
	defer func() {
		_, _ = pool.Exec(context.Background(), "TRUNCATE admin_auth_events, admin_sessions, admin_accounts RESTART IDENTITY")
	}()

	service, err := NewService(pool)
	if err != nil {
		t.Fatalf("create admin service: %v", err)
	}
	if err := service.Bootstrap(ctx, "admin", "first-admin-password-42"); err != nil {
		t.Fatalf("bootstrap admin: %v", err)
	}
	if err := service.Bootstrap(ctx, "admin", "first-admin-password-42"); err != nil {
		t.Fatalf("repeat admin bootstrap: %v", err)
	}
	var accountCount int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM admin_accounts").Scan(&accountCount); err != nil {
		t.Fatalf("count admin accounts: %v", err)
	}
	if accountCount != 1 {
		t.Fatalf("admin account count = %d, want 1", accountCount)
	}
	var passwordHash string
	if err := pool.QueryRow(ctx, "SELECT password_hash FROM admin_accounts WHERE id = 1").Scan(&passwordHash); err != nil {
		t.Fatalf("read admin password hash: %v", err)
	}
	if passwordHash == "first-admin-password-42" {
		t.Fatal("admin password was stored in plain text")
	}

	tokenOne, actorOne, err := service.Login(ctx, "request-login-1", "admin", "first-admin-password-42", "127.0.0.1:41001")
	if err != nil {
		t.Fatalf("login on first session: %v", err)
	}
	tokenTwo, actorTwo, err := service.Login(ctx, "request-login-2", "admin", "first-admin-password-42", "127.0.0.1:41002")
	if err != nil {
		t.Fatalf("login on second session: %v", err)
	}
	if actorTwo.ExpiresAt.Sub(time.Now()) < 7*time.Hour+59*time.Minute {
		t.Fatalf("session expiry is too soon: %s", actorTwo.ExpiresAt)
	}
	if _, err := service.Authenticate(ctx, tokenOne); err != nil {
		t.Fatalf("authenticate active session: %v", err)
	}
	rawToken, err := base64.RawURLEncoding.DecodeString(tokenOne)
	if err != nil {
		t.Fatalf("decode session token: %v", err)
	}
	var storedRawTokenCount int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM admin_sessions WHERE token_hash = $1", rawToken).Scan(&storedRawTokenCount); err != nil {
		t.Fatalf("check raw token storage: %v", err)
	}
	if storedRawTokenCount != 0 {
		t.Fatal("raw session token was stored in the database")
	}

	if err := service.Logout(ctx, "request-logout-1", actorOne); err != nil {
		t.Fatalf("logout first session: %v", err)
	}
	if _, err := service.Authenticate(ctx, tokenOne); !errors.Is(err, ErrSessionInvalid) {
		t.Fatalf("logged-out session error = %v, want ErrSessionInvalid", err)
	}
	if _, err := service.Authenticate(ctx, tokenTwo); err != nil {
		t.Fatalf("logout should leave the other session active: %v", err)
	}

	rotatedService, err := NewService(pool)
	if err != nil {
		t.Fatalf("create rotated admin service: %v", err)
	}
	if err := rotatedService.Bootstrap(ctx, "admin-renamed", "second-admin-password-42"); err != nil {
		t.Fatalf("rotate admin credentials: %v", err)
	}
	if _, err := service.Authenticate(ctx, tokenTwo); !errors.Is(err, ErrSessionInvalid) {
		t.Fatalf("credential rotation session error = %v, want ErrSessionInvalid", err)
	}
	tokenThree, actorThree, err := rotatedService.Login(ctx, "request-login-3", "admin-renamed", "second-admin-password-42", "127.0.0.1:41003")
	if err != nil {
		t.Fatalf("login with rotated credentials: %v", err)
	}
	if _, _, err := rotatedService.Login(ctx, "request-login-4", "admin", "second-admin-password-42", "127.0.0.1:41004"); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("old username login error = %v, want ErrInvalidCredentials", err)
	}

	for attempt := 0; attempt < loginFailureLimit; attempt++ {
		_, _, err := rotatedService.Login(ctx, "request-login-failure", "admin-renamed", "incorrect-admin-password", "127.0.0.2:42000")
		if !errors.Is(err, ErrInvalidCredentials) {
			t.Fatalf("failed login %d error = %v, want ErrInvalidCredentials", attempt+1, err)
		}
	}
	if _, _, err := rotatedService.Login(ctx, "request-login-limited", "admin-renamed", "second-admin-password-42", "127.0.0.2:42000"); !errors.Is(err, ErrRateLimited) {
		t.Fatalf("rate limited login error = %v, want ErrRateLimited", err)
	}

	if _, err := pool.Exec(ctx, "UPDATE admin_sessions SET expires_at = now() - interval '1 second' WHERE token_hash = $1", actorThree.TokenHash); err != nil {
		t.Fatalf("expire session: %v", err)
	}
	if _, err := rotatedService.Authenticate(ctx, tokenThree); !errors.Is(err, ErrSessionInvalid) {
		t.Fatalf("expired session error = %v, want ErrSessionInvalid", err)
	}
}
