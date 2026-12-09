package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"net"
	"strings"
	"time"

	dbgen "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

var (
	ErrInvalidCredentials = errors.New("invalid credentials")
	ErrRateLimited        = errors.New("login rate limit exceeded")
	ErrSessionInvalid     = errors.New("session is invalid")
	ErrPasswordInvalid    = errors.New("password is invalid")
	// ErrAccountNotProvisioned means no active account carries the signed-in Google email.
	ErrAccountNotProvisioned = errors.New("account not provisioned")
)

// MinPasswordLength applies to every password set through the API (SPEC 13 §2).
const MinPasswordLength = 12

const (
	adminID           int16 = 1
	sessionTokenBytes       = 32
)

type Actor struct {
	AdminID            int16
	Username           string
	FullName           string
	Roles              []Role
	MustChangePassword bool
	ExpiresAt          time.Time
	TokenHash          []byte
}

type Service struct {
	pool              *pgxpool.Pool
	queries           *dbgen.Queries
	dummyPasswordHash []byte
	limiter           *loginLimiter
}

func NewService(pool *pgxpool.Pool) (*Service, error) {
	dummyPasswordHash, err := bcrypt.GenerateFromPassword([]byte("academic360-invalid-login-placeholder"), bcrypt.DefaultCost)
	if err != nil {
		return nil, fmt.Errorf("prepare login comparison: %w", err)
	}
	return &Service{
		pool:              pool,
		queries:           dbgen.New(pool),
		dummyPasswordHash: dummyPasswordHash,
		limiter:           newLoginLimiter(),
	}, nil
}

func (s *Service) Bootstrap(ctx context.Context, username, password string) error {
	bootstrapHash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return fmt.Errorf("hash admin password: %w", err)
	}
	defer clear(bootstrapHash)

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin admin bootstrap: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := s.queries.WithTx(tx)

	inserted, err := queries.InsertAdminIfMissing(ctx, dbgen.InsertAdminIfMissingParams{
		Username:     username,
		PasswordHash: string(bootstrapHash),
	})
	if err != nil {
		return fmt.Errorf("create admin account: %w", err)
	}
	account, err := queries.GetAdminCredentialsForUpdate(ctx)
	if err != nil {
		return fmt.Errorf("read admin account: %w", err)
	}

	passwordChanged := bcrypt.CompareHashAndPassword([]byte(account.PasswordHash), []byte(password)) != nil
	credentialsChanged := inserted > 0 || account.Username != username || passwordChanged
	if credentialsChanged {
		passwordHash := account.PasswordHash
		if inserted > 0 || passwordChanged {
			passwordHash = string(bootstrapHash)
		}
		if inserted == 0 {
			if err := queries.UpdateAdminCredentials(ctx, dbgen.UpdateAdminCredentialsParams{
				Username:     username,
				PasswordHash: passwordHash,
			}); err != nil {
				return fmt.Errorf("update admin credentials: %w", err)
			}
			if err := queries.RevokeAllAdminSessions(ctx); err != nil {
				return fmt.Errorf("revoke admin sessions: %w", err)
			}
		}
		if err := recordEvent(ctx, queries, "credentials_changed", pgtype.Int2{Int16: adminID, Valid: true}, pgtype.Text{}); err != nil {
			return fmt.Errorf("record admin credential change: %w", err)
		}
	}
	if err := queries.EnsureBootstrapAdmin(ctx); err != nil {
		return fmt.Errorf("ensure bootstrap admin role: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit admin bootstrap: %w", err)
	}
	return nil
}

func (s *Service) Login(ctx context.Context, requestID, username, password, remoteAddr string) (string, Actor, error) {
	key := loginKey(username, remoteAddr)
	if s.limiter.blocked(key, time.Now()) {
		return "", Actor{}, ErrRateLimited
	}

	account, err := s.queries.GetAccountCredentialsByUsername(ctx, username)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return "", Actor{}, fmt.Errorf("read admin credentials: %w", err)
	}

	adminKnown := err == nil
	passwordHash := s.dummyPasswordHash
	if err == nil {
		passwordHash = []byte(account.PasswordHash)
	}
	passwordErr := bcrypt.CompareHashAndPassword(passwordHash, []byte(password))
	// A disabled account fails like a wrong password (SPEC 13 §5.1).
	if !adminKnown || passwordErr != nil || !account.IsActive {
		s.limiter.failed(key, time.Now())
		adminIDValue := pgtype.Int2{}
		if adminKnown {
			adminIDValue = pgtype.Int2{Int16: account.ID, Valid: true}
		}
		if err := recordEvent(ctx, s.queries, "login_failure", adminIDValue, pgtype.Text{String: requestID, Valid: requestID != ""}); err != nil {
			return "", Actor{}, fmt.Errorf("record failed admin login: %w", err)
		}
		return "", Actor{}, ErrInvalidCredentials
	}

	encodedToken, actor, err := s.startSession(ctx, account.ID, "password", "login_success", requestID)
	if err != nil {
		return "", Actor{}, err
	}
	s.limiter.succeeded(key)
	actor.Username = account.Username
	return encodedToken, actor, nil
}

// LoginWithGoogle opens a session for the active account whose email matches a verified Google
// identity. Accounts are never created here; an unknown or locked email fails (SPEC 13 §5.4).
func (s *Service) LoginWithGoogle(ctx context.Context, requestID, email string) (string, Actor, error) {
	account, err := s.queries.GetAccountByEmail(ctx, email)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return "", Actor{}, fmt.Errorf("read account by email: %w", err)
	}
	if err != nil || !account.IsActive {
		adminIDValue := pgtype.Int2{}
		if err == nil {
			adminIDValue = pgtype.Int2{Int16: account.ID, Valid: true}
		}
		if err := recordEvent(ctx, s.queries, "google_login_failure", adminIDValue, pgtype.Text{String: requestID, Valid: requestID != ""}); err != nil {
			return "", Actor{}, fmt.Errorf("record failed google login: %w", err)
		}
		return "", Actor{}, ErrAccountNotProvisioned
	}
	return s.startSession(ctx, account.ID, "google", "google_login_success", requestID)
}

// RecordGoogleLoginFailure logs a Google identity rejected before any account was looked up.
func (s *Service) RecordGoogleLoginFailure(ctx context.Context, requestID string) error {
	if err := recordEvent(ctx, s.queries, "google_login_failure", pgtype.Int2{}, pgtype.Text{String: requestID, Valid: requestID != ""}); err != nil {
		return fmt.Errorf("record failed google login: %w", err)
	}
	return nil
}

func (s *Service) startSession(ctx context.Context, accountID int16, authMethod, eventType, requestID string) (string, Actor, error) {
	var token [sessionTokenBytes]byte
	if _, err := rand.Read(token[:]); err != nil {
		return "", Actor{}, fmt.Errorf("generate admin session: %w", err)
	}
	encodedToken := base64.RawURLEncoding.EncodeToString(token[:])
	tokenHash := hashToken(token[:])

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return "", Actor{}, fmt.Errorf("begin admin login: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := s.queries.WithTx(tx)
	if err := queries.DeleteInactiveAdminSessions(ctx); err != nil {
		return "", Actor{}, fmt.Errorf("delete inactive admin sessions: %w", err)
	}
	expiresAt, err := queries.CreateAdminSession(ctx, dbgen.CreateAdminSessionParams{TokenHash: tokenHash, AdminID: accountID, AuthMethod: authMethod})
	if err != nil {
		return "", Actor{}, fmt.Errorf("create admin session: %w", err)
	}
	if !expiresAt.Valid {
		return "", Actor{}, errors.New("created admin session has no expiry")
	}
	if err := queries.RecordAccountLogin(ctx, accountID); err != nil {
		return "", Actor{}, fmt.Errorf("record account login: %w", err)
	}
	if err := recordEvent(ctx, queries, eventType, pgtype.Int2{Int16: accountID, Valid: true}, pgtype.Text{String: requestID, Valid: requestID != ""}); err != nil {
		return "", Actor{}, fmt.Errorf("record successful admin login: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return "", Actor{}, fmt.Errorf("commit admin login: %w", err)
	}
	return encodedToken, Actor{
		AdminID:   accountID,
		ExpiresAt: expiresAt.Time,
		TokenHash: tokenHash,
	}, nil
}

func (s *Service) Authenticate(ctx context.Context, encodedToken string) (Actor, error) {
	token, err := base64.RawURLEncoding.DecodeString(encodedToken)
	if err != nil || len(token) != sessionTokenBytes {
		return Actor{}, ErrSessionInvalid
	}
	tokenHash := hashToken(token)
	row, err := s.queries.GetActiveAdminSession(ctx, tokenHash)
	if errors.Is(err, pgx.ErrNoRows) {
		return Actor{}, ErrSessionInvalid
	}
	if err != nil {
		return Actor{}, fmt.Errorf("read admin session: %w", err)
	}
	if !row.ExpiresAt.Valid {
		return Actor{}, ErrSessionInvalid
	}
	roles := make([]Role, 0, len(row.Roles))
	for _, role := range row.Roles {
		roles = append(roles, Role(role))
	}
	return Actor{
		AdminID:            row.AdminID,
		Username:           row.Username,
		FullName:           row.FullName,
		Roles:              roles,
		MustChangePassword: row.MustChangePassword,
		ExpiresAt:          row.ExpiresAt.Time,
		TokenHash:          tokenHash,
	}, nil
}

func (s *Service) Logout(ctx context.Context, requestID string, actor Actor) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin admin logout: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := s.queries.WithTx(tx)
	rows, err := queries.RevokeAdminSession(ctx, actor.TokenHash)
	if err != nil {
		return fmt.Errorf("revoke admin session: %w", err)
	}
	if rows == 0 {
		return ErrSessionInvalid
	}
	if err := recordEvent(ctx, queries, "logout", pgtype.Int2{Int16: actor.AdminID, Valid: true}, pgtype.Text{String: requestID, Valid: requestID != ""}); err != nil {
		return fmt.Errorf("record admin logout: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit admin logout: %w", err)
	}
	return nil
}

// ChangePassword replaces the actor's own password and revokes the actor's other sessions.
func (s *Service) ChangePassword(ctx context.Context, requestID string, actor Actor, currentPassword, newPassword string) error {
	if len([]rune(newPassword)) < MinPasswordLength || newPassword == currentPassword {
		return ErrPasswordInvalid
	}
	newHash, err := bcrypt.GenerateFromPassword([]byte(newPassword), bcrypt.DefaultCost)
	if err != nil {
		return fmt.Errorf("hash new password: %w", err)
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin password change: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := s.queries.WithTx(tx)
	account, err := queries.GetAccountCredentialsForUpdate(ctx, actor.AdminID)
	if err != nil {
		return fmt.Errorf("read account credentials: %w", err)
	}
	if bcrypt.CompareHashAndPassword([]byte(account.PasswordHash), []byte(currentPassword)) != nil {
		return ErrInvalidCredentials
	}
	if err := queries.UpdateAccountPassword(ctx, dbgen.UpdateAccountPasswordParams{ID: actor.AdminID, PasswordHash: string(newHash), MustChangePassword: false}); err != nil {
		return fmt.Errorf("update password: %w", err)
	}
	if err := queries.RevokeAccountSessions(ctx, dbgen.RevokeAccountSessionsParams{AdminID: actor.AdminID, KeepTokenHash: actor.TokenHash}); err != nil {
		return fmt.Errorf("revoke other sessions: %w", err)
	}
	if err := recordEvent(ctx, queries, "password_changed", pgtype.Int2{Int16: actor.AdminID, Valid: true}, pgtype.Text{String: requestID, Valid: requestID != ""}); err != nil {
		return fmt.Errorf("record password change: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit password change: %w", err)
	}
	return nil
}

func (s *Service) RecordLoginFailure(ctx context.Context, requestID string) error {
	if err := recordEvent(ctx, s.queries, "login_failure", pgtype.Int2{}, pgtype.Text{String: requestID, Valid: requestID != ""}); err != nil {
		return fmt.Errorf("record limited admin login: %w", err)
	}
	return nil
}

type actorContextKey struct{}

func WithActor(ctx context.Context, actor Actor) context.Context {
	return context.WithValue(ctx, actorContextKey{}, actor)
}

func ActorFromContext(ctx context.Context) (Actor, bool) {
	actor, ok := ctx.Value(actorContextKey{}).(Actor)
	return actor, ok
}

func recordEvent(ctx context.Context, queries *dbgen.Queries, eventType string, adminID pgtype.Int2, requestID pgtype.Text) error {
	return queries.RecordAdminAuthEvent(ctx, dbgen.RecordAdminAuthEventParams{
		EventType: eventType,
		AdminID:   adminID,
		RequestID: requestID,
	})
}

func hashToken(token []byte) []byte {
	hash := sha256.Sum256(token)
	return hash[:]
}

func loginKey(username, remoteAddr string) string {
	ip := remoteAddr
	if host, _, err := net.SplitHostPort(remoteAddr); err == nil {
		ip = host
	}
	return strings.ToLower(username) + "\x00" + ip
}
