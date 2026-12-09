package httpapi

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/googleauth"
)

func googleTestHandler(t *testing.T, google *googleauth.Client) http.Handler {
	t.Helper()
	authService, err := auth.NewService(nil)
	if err != nil {
		t.Fatal(err)
	}
	return New(fakePinger{}, testLogger(), AuthOptions{Service: authService, GoogleClient: google, Origin: "http://localhost:8811"})
}

func TestAuthProvidersReportsGoogle(t *testing.T) {
	for _, test := range []struct {
		google *googleauth.Client
		want   string
	}{
		{nil, `{"google":false}`},
		{googleauth.NewClient("id", "secret", "http://localhost:8811/api/v1/auth/google/callback"), `{"google":true}`},
	} {
		response := httptest.NewRecorder()
		googleTestHandler(t, test.google).ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/api/v1/auth/providers", nil))
		if response.Code != http.StatusOK || strings.TrimSpace(response.Body.String()) != test.want {
			t.Fatalf("providers = %d %s, want %s", response.Code, response.Body.String(), test.want)
		}
	}
}

func TestGoogleStartRedirectsWithState(t *testing.T) {
	handler := googleTestHandler(t, googleauth.NewClient("id", "secret", "http://localhost:8811/api/v1/auth/google/callback"))
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/api/v1/auth/google/start", nil))
	if response.Code != http.StatusFound {
		t.Fatalf("status = %d", response.Code)
	}
	cookies := response.Result().Cookies()
	if len(cookies) != 1 || cookies[0].Name != googleStateCookieName || !cookies[0].HttpOnly || cookies[0].Path != googleStateCookiePath {
		t.Fatalf("cookies = %+v", cookies)
	}
	parts := strings.Split(cookies[0].Value, ".")
	location, err := url.Parse(response.Header().Get("Location"))
	if err != nil || len(parts) != 3 || location.Host != "accounts.google.com" ||
		location.Query().Get("state") != parts[0] || location.Query().Get("nonce") != parts[1] {
		t.Fatalf("location = %s, cookie = %s", location, cookies[0].Value)
	}
}

func TestGoogleCallbackRejectsBeforeExchange(t *testing.T) {
	handler := googleTestHandler(t, googleauth.NewClient("id", "secret", "http://localhost:8811/api/v1/auth/google/callback"))
	for _, test := range []struct {
		name   string
		query  string
		cookie string
		want   string
	}{
		{"user cancelled", "error=access_denied&state=s", "s.n.v", "/login?google_error=cancelled"},
		{"no state cookie", "code=c&state=s", "", "/login?google_error=failed"},
		{"state mismatch", "code=c&state=other", "s.n.v", "/login?google_error=failed"},
		{"no code", "state=s", "s.n.v", "/login?google_error=failed"},
	} {
		t.Run(test.name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodGet, "/api/v1/auth/google/callback?"+test.query, nil)
			if test.cookie != "" {
				request.AddCookie(&http.Cookie{Name: googleStateCookieName, Value: test.cookie})
			}
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != http.StatusFound || response.Header().Get("Location") != test.want {
				t.Fatalf("callback = %d %s, want %s", response.Code, response.Header().Get("Location"), test.want)
			}
			if cookies := response.Result().Cookies(); len(cookies) != 1 || cookies[0].MaxAge >= 0 {
				t.Fatalf("state cookie not cleared: %+v", cookies)
			}
		})
	}
}
