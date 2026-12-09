package httpapi

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/googleauth"
)

// The state cookie carries "state.nonce.verifier" from the redirect to Google back to the callback.
const googleStateCookieName = "academic360_google_oauth"
const googleStateCookiePath = "/api/v1/auth/google"

func registerGoogleRoutes(apiMux *http.ServeMux, logger *slog.Logger, options AuthOptions) {
	google := options.GoogleClient
	apiMux.HandleFunc("GET /auth/providers", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]bool{"google": google != nil})
	})
	if google == nil {
		return
	}
	apiMux.HandleFunc("GET /auth/google/start", googleStartHandler(google, options.SessionCookieSecure))
	apiMux.HandleFunc("GET /auth/google/callback", googleCallbackHandler(options.Service, google, logger, options.SessionCookieSecure))
}

func googleStartHandler(google *googleauth.Client, cookieSecure bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		state, nonce, verifier := randomToken(), randomToken(), randomToken()
		http.SetCookie(w, &http.Cookie{
			Name:     googleStateCookieName,
			Value:    state + "." + nonce + "." + verifier,
			Path:     googleStateCookiePath,
			MaxAge:   600,
			HttpOnly: true,
			Secure:   cookieSecure,
			// Lax so the cookie comes back on Google's top-level redirect to the callback.
			SameSite: http.SameSiteLaxMode,
		})
		http.Redirect(w, r, google.AuthURL(state, nonce, verifier), http.StatusFound)
	}
}

// googleCallbackHandler finishes sign-in and sends the browser to the app, or to the login page
// with google_error set to cancelled, domain, not_provisioned, or failed.
func googleCallbackHandler(service *auth.Service, google *googleauth.Client, logger *slog.Logger, cookieSecure bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		fail := func(code string) {
			http.Redirect(w, r, "/login?google_error="+code, http.StatusFound)
		}
		cookie, cookieErr := r.Cookie(googleStateCookieName)
		http.SetCookie(w, &http.Cookie{
			Name: googleStateCookieName, Value: "", Path: googleStateCookiePath, MaxAge: -1,
			HttpOnly: true, Secure: cookieSecure, SameSite: http.SameSiteLaxMode,
		})
		query := r.URL.Query()
		if query.Get("error") == "access_denied" {
			fail("cancelled")
			return
		}
		var parts []string
		if cookieErr == nil {
			parts = strings.Split(cookie.Value, ".")
		}
		if len(parts) != 3 || query.Get("code") == "" ||
			subtle.ConstantTimeCompare([]byte(parts[0]), []byte(query.Get("state"))) != 1 {
			fail("failed")
			return
		}

		requestID := requestIDFrom(r.Context())
		email, err := google.Exchange(r.Context(), query.Get("code"), parts[2], parts[1])
		if errors.Is(err, googleauth.ErrWrongDomain) {
			if err := service.RecordGoogleLoginFailure(r.Context(), requestID); err != nil {
				logger.Error("record google login failure", slog.String("request_id", requestID), slog.String("error", err.Error()))
			}
			fail("domain")
			return
		}
		if err != nil {
			logger.Error("google sign-in failed", slog.String("request_id", requestID), slog.String("error", err.Error()))
			fail("failed")
			return
		}
		encodedToken, actor, err := service.LoginWithGoogle(r.Context(), requestID, email)
		if errors.Is(err, auth.ErrAccountNotProvisioned) {
			fail("not_provisioned")
			return
		}
		if err != nil {
			logger.Error("google sign-in failed", slog.String("request_id", requestID), slog.String("error", err.Error()))
			fail("failed")
			return
		}
		setSessionCookie(w, encodedToken, actor.ExpiresAt, cookieSecure)
		http.Redirect(w, r, "/", http.StatusFound)
	}
}

func randomToken() string {
	var value [32]byte
	_, _ = rand.Read(value[:])
	return base64.RawURLEncoding.EncodeToString(value[:])
}
