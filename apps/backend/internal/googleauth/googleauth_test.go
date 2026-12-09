package googleauth

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
	"time"
)

func TestAuthURLRequestsHostedDomainWithPKCE(t *testing.T) {
	client := NewClient("client-id", "secret", "http://localhost:8811/api/v1/auth/google/callback")
	parsed, err := url.Parse(client.AuthURL("state-1", "nonce-1", "verifier-1"))
	if err != nil {
		t.Fatal(err)
	}
	query := parsed.Query()
	for key, want := range map[string]string{
		"client_id":             "client-id",
		"redirect_uri":          "http://localhost:8811/api/v1/auth/google/callback",
		"state":                 "state-1",
		"nonce":                 "nonce-1",
		"hd":                    "dlu.edu.vn",
		"code_challenge_method": "S256",
		// base64url(sha256("verifier-1"))
		"code_challenge": "xTYRBLTDt1gS3-rw_3FBVafZ0iNg9bZYBbG8fRPvkEs",
	} {
		if got := query.Get(key); got != want {
			t.Errorf("%s = %q, want %q", key, got, want)
		}
	}
}

func TestExchangeVerifiesIdentity(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	valid := map[string]any{
		"iss": "https://accounts.google.com", "aud": "client-id", "exp": now.Add(time.Hour).Unix(),
		"nonce": "nonce-1", "email": "GiangVien.Test@dlu.edu.vn", "email_verified": true, "hd": "dlu.edu.vn",
	}
	with := func(key string, value any) map[string]any {
		claims := map[string]any{}
		for k, v := range valid {
			claims[k] = v
		}
		claims[key] = value
		return claims
	}
	tests := []struct {
		name    string
		claims  map[string]any
		status  int
		want    string
		wantErr error
	}{
		{name: "valid", claims: valid, status: http.StatusOK, want: "GiangVien.Test@dlu.edu.vn"},
		{name: "token endpoint error", claims: valid, status: http.StatusBadRequest, wantErr: ErrInvalidIdentity},
		{name: "wrong issuer", claims: with("iss", "https://evil.example"), status: http.StatusOK, wantErr: ErrInvalidIdentity},
		{name: "wrong audience", claims: with("aud", "other"), status: http.StatusOK, wantErr: ErrInvalidIdentity},
		{name: "expired", claims: with("exp", now.Unix()), status: http.StatusOK, wantErr: ErrInvalidIdentity},
		{name: "nonce mismatch", claims: with("nonce", "other"), status: http.StatusOK, wantErr: ErrInvalidIdentity},
		{name: "unverified email", claims: with("email_verified", false), status: http.StatusOK, wantErr: ErrInvalidIdentity},
		{name: "personal account", claims: with("hd", nil), status: http.StatusOK, wantErr: ErrWrongDomain},
		{name: "other workspace", claims: with("hd", "example.edu.vn"), status: http.StatusOK, wantErr: ErrWrongDomain},
		{name: "email outside domain", claims: with("email", "a@gmail.com"), status: http.StatusOK, wantErr: ErrWrongDomain},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if err := r.ParseForm(); err != nil || r.PostForm.Get("code") != "code-1" ||
					r.PostForm.Get("code_verifier") != "verifier-1" || r.PostForm.Get("client_secret") != "secret" {
					http.Error(w, "bad request", http.StatusBadRequest)
					return
				}
				w.WriteHeader(test.status)
				_ = json.NewEncoder(w).Encode(map[string]string{"id_token": fakeIDToken(t, test.claims)})
			}))
			defer server.Close()
			client := NewClient("client-id", "secret", "http://localhost/callback")
			client.tokenURL = server.URL
			client.now = func() time.Time { return now }

			got, err := client.Exchange(context.Background(), "code-1", "verifier-1", "nonce-1")
			if test.wantErr != nil {
				if !errors.Is(err, test.wantErr) {
					t.Fatalf("Exchange() error = %v, want %v", err, test.wantErr)
				}
				return
			}
			if err != nil || got != test.want {
				t.Fatalf("Exchange() = %q, %v; want %q", got, err, test.want)
			}
		})
	}
}

func fakeIDToken(t *testing.T, claims map[string]any) string {
	t.Helper()
	payload, err := json.Marshal(claims)
	if err != nil {
		t.Fatal(err)
	}
	return "eyJhbGciOiJSUzI1NiJ9." + base64.RawURLEncoding.EncodeToString(payload) + ".signature"
}
