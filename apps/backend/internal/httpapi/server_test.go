package httpapi

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/catalog"
)

type fakePinger struct {
	err error
}

func (p fakePinger) Ping(context.Context) error {
	return p.err
}

func testLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func TestHealthEndpoints(t *testing.T) {
	handler := New(fakePinger{}, testLogger(), AuthOptions{})

	live := httptest.NewRecorder()
	handler.ServeHTTP(live, httptest.NewRequest(http.MethodGet, "/health/live", nil))
	if live.Code != http.StatusOK || !strings.Contains(live.Body.String(), `"status":"alive"`) {
		t.Fatalf("unexpected liveness response: %d %s", live.Code, live.Body.String())
	}

	ready := httptest.NewRecorder()
	handler.ServeHTTP(ready, httptest.NewRequest(http.MethodGet, "/health/ready", nil))
	if ready.Code != http.StatusOK || !strings.Contains(ready.Body.String(), `"status":"ready"`) {
		t.Fatalf("unexpected readiness response: %d %s", ready.Code, ready.Body.String())
	}
}

func TestReadinessHidesDatabaseErrorAndReturnsRequestID(t *testing.T) {
	handler := New(fakePinger{err: errors.New("host=db.internal password=secret")}, testLogger(), AuthOptions{})
	request := httptest.NewRequest(http.MethodGet, "/health/ready", nil)
	request.Header.Set(requestIDHeader, "test-request-1")
	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	if response.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want %d", response.Code, http.StatusServiceUnavailable)
	}
	if response.Header().Get(requestIDHeader) != "test-request-1" {
		t.Fatalf("request ID header = %q", response.Header().Get(requestIDHeader))
	}
	if strings.Contains(response.Body.String(), "db.internal") || strings.Contains(response.Body.String(), "secret") {
		t.Fatalf("database error leaked to client: %s", response.Body.String())
	}
	if !strings.Contains(response.Body.String(), `"request_id":"test-request-1"`) {
		t.Fatalf("request ID missing from error body: %s", response.Body.String())
	}
}

func TestValidationErrorUsesCommonResponseShape(t *testing.T) {
	handler := requestIDMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		writeError(w, r, http.StatusBadRequest, "validation_error", "Dữ liệu không hợp lệ.", []fieldError{
			{Field: "student_id", Message: "Trường này bắt buộc."},
		})
	}))
	request := httptest.NewRequest(http.MethodPost, "/api/v1/example", nil)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)

	if response.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d", response.Code, http.StatusBadRequest)
	}
	if !strings.Contains(response.Body.String(), `"code":"validation_error"`) ||
		!strings.Contains(response.Body.String(), `"field":"student_id"`) ||
		!strings.Contains(response.Body.String(), `"request_id":`) {
		t.Fatalf("unexpected validation response: %s", response.Body.String())
	}
}

func TestInvalidRequestIDIsReplaced(t *testing.T) {
	handler := New(fakePinger{}, testLogger(), AuthOptions{})
	request := httptest.NewRequest(http.MethodGet, "/health/live", nil)
	request.Header.Set(requestIDHeader, "bad\r\nheader")
	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	requestID := response.Header().Get(requestIDHeader)
	if !validRequestID(requestID) || requestID == "bad\r\nheader" {
		t.Fatalf("invalid request ID was not replaced: %q", requestID)
	}
}

func TestRecoveryReturnsSafeError(t *testing.T) {
	handler := requestIDMiddleware(recoverMiddleware(testLogger(), http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		panic("sensitive database connection details")
	})))
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/panic", nil))

	if response.Code != http.StatusInternalServerError {
		t.Fatalf("status = %d, want %d", response.Code, http.StatusInternalServerError)
	}
	if strings.Contains(response.Body.String(), "sensitive database") {
		t.Fatalf("panic details leaked to client: %s", response.Body.String())
	}
}

func TestOriginMiddlewareRejectsMissingAndUntrustedOrigins(t *testing.T) {
	handler := originMiddleware("https://academic.example.edu", http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))

	for _, origin := range []string{"", "https://attacker.example"} {
		request := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
		if origin != "" {
			request.Header.Set("Origin", origin)
		}
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if response.Code != http.StatusForbidden {
			t.Fatalf("origin %q status = %d, want %d", origin, response.Code, http.StatusForbidden)
		}
	}

	request := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
	request.Header.Set("Origin", "https://academic.example.edu")
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusNoContent {
		t.Fatalf("matching origin status = %d, want %d", response.Code, http.StatusNoContent)
	}
}

func TestSessionCookieAttributes(t *testing.T) {
	response := httptest.NewRecorder()
	setSessionCookie(response, "opaque-session-value", time.Now().Add(sessionLifetime), true)
	cookies := response.Result().Cookies()
	if len(cookies) != 1 {
		t.Fatalf("cookie count = %d, want 1", len(cookies))
	}
	cookie := cookies[0]
	if cookie.Name != sessionCookieName || cookie.Value != "opaque-session-value" || !cookie.HttpOnly || !cookie.Secure || cookie.SameSite != http.SameSiteLaxMode {
		t.Fatalf("unexpected session cookie attributes: %+v", cookie)
	}
	if cookie.Path != "/api/v1" || cookie.MaxAge != int(sessionLifetime.Seconds()) {
		t.Fatalf("unexpected session cookie scope/lifetime: %+v", cookie)
	}
}

func TestAPIIsUnavailableWhenAuthenticationIsNotConfigured(t *testing.T) {
	handler := New(fakePinger{}, testLogger(), AuthOptions{})
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil))
	if response.Code != http.StatusServiceUnavailable {
		t.Fatalf("API status = %d, want %d", response.Code, http.StatusServiceUnavailable)
	}
}

func TestCatalogRoutesRequireAdminSession(t *testing.T) {
	authService, err := auth.NewService(nil)
	if err != nil {
		t.Fatalf("create auth service: %v", err)
	}
	handler := New(fakePinger{}, testLogger(), AuthOptions{
		Service:        authService,
		CatalogService: catalog.NewService(nil),
		Origin:         "http://localhost:8811",
	})

	read := httptest.NewRecorder()
	handler.ServeHTTP(read, httptest.NewRequest(http.MethodGet, "/api/v1/catalog/departments", nil))
	if read.Code != http.StatusUnauthorized {
		t.Fatalf("catalog GET status = %d, want %d: %s", read.Code, http.StatusUnauthorized, read.Body.String())
	}

	writeRequest := httptest.NewRequest(http.MethodPost, "/api/v1/catalog/departments", strings.NewReader("{}"))
	writeRequest.Header.Set("Origin", "http://localhost:8811")
	write := httptest.NewRecorder()
	handler.ServeHTTP(write, writeRequest)
	if write.Code != http.StatusUnauthorized {
		t.Fatalf("catalog POST status = %d, want %d: %s", write.Code, http.StatusUnauthorized, write.Body.String())
	}
}
