// Package googleauth signs users in with Google Workspace through the OpenID Connect
// authorization code flow (SPEC 13 §5.4).
package googleauth

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// HostedDomain is the only Google Workspace domain allowed to sign in.
const HostedDomain = "dlu.edu.vn"

const (
	authEndpoint  = "https://accounts.google.com/o/oauth2/v2/auth"
	tokenEndpoint = "https://oauth2.googleapis.com/token"
)

var (
	// ErrWrongDomain means the Google account does not belong to HostedDomain.
	ErrWrongDomain = errors.New("google account outside hosted domain")
	// ErrInvalidIdentity means the token response or ID token failed verification.
	ErrInvalidIdentity = errors.New("google identity is invalid")
)

type Client struct {
	clientID     string
	clientSecret string
	redirectURL  string
	tokenURL     string
	httpClient   *http.Client
	now          func() time.Time
}

func NewClient(clientID, clientSecret, redirectURL string) *Client {
	return &Client{
		clientID:     clientID,
		clientSecret: clientSecret,
		redirectURL:  redirectURL,
		tokenURL:     tokenEndpoint,
		httpClient:   &http.Client{Timeout: 10 * time.Second},
		now:          time.Now,
	}
}

// AuthURL is where the browser is sent to sign in; verifier is the PKCE code verifier.
func (c *Client) AuthURL(state, nonce, verifier string) string {
	challenge := sha256.Sum256([]byte(verifier))
	query := url.Values{
		"client_id":             {c.clientID},
		"redirect_uri":          {c.redirectURL},
		"response_type":         {"code"},
		"scope":                 {"openid email"},
		"state":                 {state},
		"nonce":                 {nonce},
		"code_challenge":        {base64.RawURLEncoding.EncodeToString(challenge[:])},
		"code_challenge_method": {"S256"},
		"hd":                    {HostedDomain},
		"prompt":                {"select_account"},
	}
	return authEndpoint + "?" + query.Encode()
}

type idTokenClaims struct {
	Issuer        string `json:"iss"`
	Audience      string `json:"aud"`
	Expiry        int64  `json:"exp"`
	Nonce         string `json:"nonce"`
	Email         string `json:"email"`
	EmailVerified bool   `json:"email_verified"`
	HostedDomain  string `json:"hd"`
}

// Exchange redeems the authorization code and returns the verified email of the signed-in user.
func (c *Client) Exchange(ctx context.Context, code, verifier, nonce string) (string, error) {
	form := url.Values{
		"code":          {code},
		"client_id":     {c.clientID},
		"client_secret": {c.clientSecret},
		"redirect_uri":  {c.redirectURL},
		"grant_type":    {"authorization_code"},
		"code_verifier": {verifier},
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, c.tokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return "", fmt.Errorf("build google token request: %w", err)
	}
	request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	response, err := c.httpClient.Do(request)
	if err != nil {
		return "", fmt.Errorf("request google token: %w", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return "", fmt.Errorf("%w: token endpoint returned %d", ErrInvalidIdentity, response.StatusCode)
	}
	var body struct {
		IDToken string `json:"id_token"`
	}
	if err := json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&body); err != nil {
		return "", fmt.Errorf("%w: decode token response: %v", ErrInvalidIdentity, err)
	}
	claims, err := decodeClaims(body.IDToken)
	if err != nil {
		return "", err
	}
	return c.verify(claims, nonce)
}

// decodeClaims reads the ID token payload without checking its signature: the token came straight
// from Google's token endpoint over TLS, which OpenID Connect Core §3.1.3.7 accepts in its place.
func decodeClaims(idToken string) (idTokenClaims, error) {
	parts := strings.Split(idToken, ".")
	if len(parts) != 3 {
		return idTokenClaims{}, fmt.Errorf("%w: malformed id token", ErrInvalidIdentity)
	}
	payload, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return idTokenClaims{}, fmt.Errorf("%w: decode id token: %v", ErrInvalidIdentity, err)
	}
	var claims idTokenClaims
	if err := json.Unmarshal(payload, &claims); err != nil {
		return idTokenClaims{}, fmt.Errorf("%w: parse id token: %v", ErrInvalidIdentity, err)
	}
	return claims, nil
}

func (c *Client) verify(claims idTokenClaims, nonce string) (string, error) {
	switch {
	case claims.Issuer != "https://accounts.google.com" && claims.Issuer != "accounts.google.com":
		return "", fmt.Errorf("%w: issuer %q", ErrInvalidIdentity, claims.Issuer)
	case claims.Audience != c.clientID:
		return "", fmt.Errorf("%w: audience mismatch", ErrInvalidIdentity)
	case c.now().Unix() >= claims.Expiry:
		return "", fmt.Errorf("%w: expired", ErrInvalidIdentity)
	case nonce == "" || claims.Nonce != nonce:
		return "", fmt.Errorf("%w: nonce mismatch", ErrInvalidIdentity)
	case claims.Email == "" || !claims.EmailVerified:
		return "", fmt.Errorf("%w: email not verified", ErrInvalidIdentity)
	}
	// The hd parameter only steers Google's account chooser; the hd claim is what proves membership.
	if !strings.EqualFold(claims.HostedDomain, HostedDomain) || !strings.HasSuffix(strings.ToLower(claims.Email), "@"+HostedDomain) {
		return "", ErrWrongDomain
	}
	return claims.Email, nil
}
