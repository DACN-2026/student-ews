package httpapi

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/academicwarning"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/access"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/catalog"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/googleauth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
)

const requestIDHeader = "X-Request-ID"

type Pinger interface {
	Ping(context.Context) error
}

type contextKey struct{}

type fieldError struct {
	Field   string `json:"field"`
	Message string `json:"message"`
}

type errorBody struct {
	Code      string       `json:"code"`
	Message   string       `json:"message"`
	RequestID string       `json:"request_id"`
	Details   []fieldError `json:"details,omitempty"`
}

type errorResponse struct {
	Error errorBody `json:"error"`
}

type AuthOptions struct {
	Service                *auth.Service
	CatalogService         *catalog.Service
	CurriculumService      *curriculum.Service
	StudentService         *students.Service
	AcademicWarningService *academicwarning.Service
	ConductWarningService  *academicwarning.ConductService
	AccessService          *access.Service
	GoogleClient           *googleauth.Client
	Origin                 string
	SessionCookieSecure    bool
}

const sessionCookieName = "academic360_admin_session"
const sessionLifetime = 8 * time.Hour

type loginRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

type adminResponse struct {
	Username  string    `json:"username"`
	ExpiresAt time.Time `json:"expires_at"`
}

type meResponse struct {
	ID                 int16             `json:"id"`
	Username           string            `json:"username"`
	FullName           string            `json:"full_name"`
	Roles              []auth.Role       `json:"roles"`
	Permissions        []auth.Permission `json:"permissions"`
	FullScope          bool              `json:"full_scope"`
	MustChangePassword bool              `json:"must_change_password"`
	ExpiresAt          time.Time         `json:"expires_at"`
}

type changePasswordRequest struct {
	CurrentPassword string `json:"current_password"`
	NewPassword     string `json:"new_password"`
}

func New(pinger Pinger, logger *slog.Logger, authOptions AuthOptions) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health/live", liveHandler)
	mux.HandleFunc("GET /health/ready", readyHandler(pinger))
	registerAuthRoutes(mux, logger, authOptions)

	var handler http.Handler = mux
	handler = recoverMiddleware(logger, handler)
	handler = requestLogMiddleware(logger, handler)
	handler = requestIDMiddleware(handler)
	return handler
}

func registerAuthRoutes(mux *http.ServeMux, logger *slog.Logger, options AuthOptions) {
	apiMux := http.NewServeMux()
	service := options.Service
	if service == nil {
		apiMux.Handle("/", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			writeError(w, r, http.StatusServiceUnavailable, "service_unavailable", "Dịch vụ chưa sẵn sàng.", nil)
		}))
		apiHandler := noStoreMiddleware(originMiddleware(options.Origin, apiMux))
		mux.Handle("/api/v1/", http.StripPrefix("/api/v1", apiHandler))
		return
	}

	apiMux.HandleFunc("POST /auth/login", loginHandler(service, options.SessionCookieSecure))
	apiMux.Handle("GET /auth/me", requireAuth(service, http.HandlerFunc(meHandler)))
	apiMux.Handle("POST /auth/logout", requireAuth(service, http.HandlerFunc(logoutHandler(service, options.SessionCookieSecure))))
	apiMux.Handle("POST /auth/change-password", requireAuth(service, http.HandlerFunc(changePasswordHandler(service))))
	registerGoogleRoutes(apiMux, logger, options)
	registerCatalogRoutes(apiMux, options)
	registerCurriculumRoutes(apiMux, options)
	registerStudentRoutes(apiMux, options)
	registerAcademicWarningRoutes(apiMux, options)
	registerConductWarningRoutes(apiMux, options)
	registerAccessRoutes(apiMux, options)
	apiMux.Handle("/", requireAuth(service, http.HandlerFunc(apiNotFoundHandler)))

	apiHandler := noStoreMiddleware(originMiddleware(options.Origin, apiMux))
	mux.Handle("/api/v1/", http.StripPrefix("/api/v1", apiHandler))
}

func apiNotFoundHandler(w http.ResponseWriter, r *http.Request) {
	writeError(w, r, http.StatusNotFound, "not_found", "Không tìm thấy API.", nil)
}

func noStoreMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		next.ServeHTTP(w, r)
	})
}

func loginHandler(service *auth.Service, cookieSecure bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var body loginRequest
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096))
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&body); err != nil {
			writeError(w, r, http.StatusBadRequest, "validation_error", "Thông tin đăng nhập không hợp lệ.", nil)
			return
		}
		if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
			writeError(w, r, http.StatusBadRequest, "validation_error", "Thông tin đăng nhập không hợp lệ.", nil)
			return
		}
		if strings.TrimSpace(body.Username) == "" || body.Password == "" ||
			!utf8.ValidString(body.Username) || utf8.RuneCountInString(body.Username) > 100 {
			writeError(w, r, http.StatusBadRequest, "validation_error", "Thông tin đăng nhập không hợp lệ.", nil)
			return
		}

		encodedToken, actor, err := service.Login(r.Context(), requestIDFrom(r.Context()), body.Username, body.Password, r.RemoteAddr)
		if errors.Is(err, auth.ErrInvalidCredentials) {
			writeError(w, r, http.StatusUnauthorized, "invalid_credentials", "Tên đăng nhập hoặc mật khẩu không đúng.", nil)
			return
		}
		if errors.Is(err, auth.ErrRateLimited) {
			if recordErr := service.RecordLoginFailure(r.Context(), requestIDFrom(r.Context())); recordErr != nil {
				writeError(w, r, http.StatusServiceUnavailable, "service_unavailable", "Dịch vụ chưa sẵn sàng.", nil)
				return
			}
			w.Header().Set("Retry-After", "900")
			writeError(w, r, http.StatusTooManyRequests, "login_rate_limited", "Quá nhiều lần đăng nhập không thành công. Vui lòng thử lại sau 15 phút.", nil)
			return
		}
		if err != nil {
			writeError(w, r, http.StatusServiceUnavailable, "service_unavailable", "Dịch vụ chưa sẵn sàng.", nil)
			return
		}

		setSessionCookie(w, encodedToken, actor.ExpiresAt, cookieSecure)
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, http.StatusOK, adminResponse{Username: actor.Username, ExpiresAt: actor.ExpiresAt})
	}
}

func meHandler(w http.ResponseWriter, r *http.Request) {
	actor, ok := auth.ActorFromContext(r.Context())
	if !ok {
		writeError(w, r, http.StatusUnauthorized, "unauthenticated", "Vui lòng đăng nhập.", nil)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	roles := actor.Roles
	if roles == nil {
		roles = []auth.Role{}
	}
	writeJSON(w, http.StatusOK, meResponse{
		ID:                 actor.AdminID,
		Username:           actor.Username,
		FullName:           actor.FullName,
		Roles:              roles,
		Permissions:        actor.PermissionList(),
		FullScope:          actor.FullScope(),
		MustChangePassword: actor.MustChangePassword,
		ExpiresAt:          actor.ExpiresAt,
	})
}

func changePasswordHandler(service *auth.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		actor, _ := auth.ActorFromContext(r.Context())
		var body changePasswordRequest
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096))
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&body); err != nil || !utf8.ValidString(body.NewPassword) {
			writeError(w, r, http.StatusBadRequest, "validation_error", "Thông tin đổi mật khẩu không hợp lệ.", nil)
			return
		}
		err := service.ChangePassword(r.Context(), requestIDFrom(r.Context()), actor, body.CurrentPassword, body.NewPassword)
		switch {
		case errors.Is(err, auth.ErrPasswordInvalid):
			writeError(w, r, http.StatusBadRequest, "validation_error", "Mật khẩu mới phải có ít nhất 12 ký tự và khác mật khẩu hiện tại.", nil)
		case errors.Is(err, auth.ErrInvalidCredentials):
			writeError(w, r, http.StatusBadRequest, "validation_error", "Mật khẩu hiện tại không đúng.", nil)
		case err != nil:
			writeError(w, r, http.StatusServiceUnavailable, "service_unavailable", "Dịch vụ chưa sẵn sàng.", nil)
		default:
			w.WriteHeader(http.StatusNoContent)
		}
	}
}

func logoutHandler(service *auth.Service, cookieSecure bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		actor, ok := auth.ActorFromContext(r.Context())
		if !ok {
			writeError(w, r, http.StatusUnauthorized, "unauthenticated", "Vui lòng đăng nhập.", nil)
			return
		}
		if err := service.Logout(r.Context(), requestIDFrom(r.Context()), actor); err != nil {
			if errors.Is(err, auth.ErrSessionInvalid) {
				clearSessionCookie(w, cookieSecure)
				writeError(w, r, http.StatusUnauthorized, "unauthenticated", "Phiên đăng nhập không còn hiệu lực.", nil)
				return
			}
			writeError(w, r, http.StatusServiceUnavailable, "service_unavailable", "Dịch vụ chưa sẵn sàng.", nil)
			return
		}
		clearSessionCookie(w, cookieSecure)
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusNoContent)
	}
}

func requireAuth(service *auth.Service, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cookie, err := r.Cookie(sessionCookieName)
		if err != nil {
			writeError(w, r, http.StatusUnauthorized, "unauthenticated", "Vui lòng đăng nhập.", nil)
			return
		}
		actor, err := service.Authenticate(r.Context(), cookie.Value)
		if errors.Is(err, auth.ErrSessionInvalid) {
			writeError(w, r, http.StatusUnauthorized, "unauthenticated", "Phiên đăng nhập không còn hiệu lực.", nil)
			return
		}
		if err != nil {
			writeError(w, r, http.StatusServiceUnavailable, "service_unavailable", "Dịch vụ chưa sẵn sàng.", nil)
			return
		}
		if !authorize(w, r, actor) {
			return
		}
		next.ServeHTTP(forActor(w, actor), r.WithContext(auth.WithActor(r.Context(), actor)))
	})
}

func originMiddleware(expectedOrigin string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Method != http.MethodOptions && r.Header.Get("Origin") != expectedOrigin {
			writeError(w, r, http.StatusForbidden, "origin_forbidden", "Yêu cầu từ địa chỉ này không được phép.", nil)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func setSessionCookie(w http.ResponseWriter, token string, expiresAt time.Time, secure bool) {
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookieName,
		Value:    token,
		Path:     "/api/v1",
		Expires:  expiresAt,
		MaxAge:   int(sessionLifetime.Seconds()),
		HttpOnly: true,
		Secure:   secure,
		SameSite: http.SameSiteLaxMode,
	})
}

func clearSessionCookie(w http.ResponseWriter, secure bool) {
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookieName,
		Value:    "",
		Path:     "/api/v1",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   secure,
		SameSite: http.SameSiteLaxMode,
	})
}

func liveHandler(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "alive"})
}

func readyHandler(pinger Pinger) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if pinger == nil {
			writeError(w, r, http.StatusServiceUnavailable, "database_unavailable", "Dịch vụ chưa sẵn sàng.", nil)
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := pinger.Ping(ctx); err != nil {
			writeError(w, r, http.StatusServiceUnavailable, "database_unavailable", "Dịch vụ chưa sẵn sàng.", nil)
			return
		}

		writeJSON(w, http.StatusOK, map[string]string{"status": "ready"})
	}
}

func requestIDMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requestID := r.Header.Get(requestIDHeader)
		if !validRequestID(requestID) {
			requestID = newRequestID()
		}
		w.Header().Set(requestIDHeader, requestID)
		ctx := context.WithValue(r.Context(), contextKey{}, requestID)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func requestLogMiddleware(logger *slog.Logger, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		started := time.Now()
		status := &statusWriter{ResponseWriter: w}
		next.ServeHTTP(status, r)
		code := status.status
		if code == 0 {
			code = http.StatusOK
		}
		logger.Info("http request",
			slog.String("request_id", requestIDFrom(r.Context())),
			slog.String("method", r.Method),
			slog.String("path", r.URL.Path),
			slog.Int("status", code),
			slog.Duration("duration", time.Since(started)),
		)
	})
}

func recoverMiddleware(logger *slog.Logger, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if recover() != nil {
				logger.Error("recovered from HTTP handler panic", slog.String("request_id", requestIDFrom(r.Context())))
				writeError(w, r, http.StatusInternalServerError, "internal_error", "Đã xảy ra lỗi nội bộ.", nil)
			}
		}()
		next.ServeHTTP(w, r)
	})
}

type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(status int) {
	if w.status != 0 {
		return
	}
	w.status = status
	w.ResponseWriter.WriteHeader(status)
}

func (w *statusWriter) Write(body []byte) (int, error) {
	if w.status == 0 {
		w.WriteHeader(http.StatusOK)
	}
	return w.ResponseWriter.Write(body)
}

func (w *statusWriter) Unwrap() http.ResponseWriter {
	return w.ResponseWriter
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	if _, hide := w.(withoutAccountIDs); hide {
		body = dropAccountIDs(body)
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

// withoutAccountIDs marks the response to a user who cannot read the system log: which account
// wrote or imported a record is part of that log.
type withoutAccountIDs struct{ http.ResponseWriter }

func (w withoutAccountIDs) Unwrap() http.ResponseWriter { return w.ResponseWriter }

func forActor(w http.ResponseWriter, actor auth.Actor) http.ResponseWriter {
	if actor.Can(auth.PermAccountsManage) {
		return w
	}
	return withoutAccountIDs{w}
}

// dropAccountIDs removes the account id fields at any depth, including stored snapshots.
func dropAccountIDs(body any) any {
	encoded, err := json.Marshal(body)
	if err != nil {
		return body
	}
	decoder := json.NewDecoder(bytes.NewReader(encoded))
	decoder.UseNumber()
	var value any
	if err = decoder.Decode(&value); err != nil {
		return nil
	}
	var drop func(any)
	drop = func(node any) {
		switch node := node.(type) {
		case map[string]any:
			delete(node, "imported_by")
			delete(node, "admin_id")
			for _, child := range node {
				drop(child)
			}
		case []any:
			for _, child := range node {
				drop(child)
			}
		}
	}
	drop(value)
	return value
}

func writeError(w http.ResponseWriter, r *http.Request, status int, code, message string, details []fieldError) {
	writeJSON(w, status, errorResponse{
		Error: errorBody{
			Code:      code,
			Message:   message,
			RequestID: requestIDFrom(r.Context()),
			Details:   details,
		},
	})
}

func requestIDFrom(ctx context.Context) string {
	requestID, _ := ctx.Value(contextKey{}).(string)
	return requestID
}

func validRequestID(requestID string) bool {
	if len(requestID) == 0 || len(requestID) > 128 {
		return false
	}
	for _, char := range requestID {
		if !(char >= 'a' && char <= 'z') && !(char >= 'A' && char <= 'Z') &&
			!(char >= '0' && char <= '9') && !strings.ContainsRune("._-", char) {
			return false
		}
	}
	return true
}

func newRequestID() string {
	var value [16]byte
	if _, err := rand.Read(value[:]); err == nil {
		return hex.EncodeToString(value[:])
	}
	return hex.EncodeToString([]byte(time.Now().UTC().Format("20060102150405.000000000")))
}
