package config

import (
	"errors"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"
	"unicode/utf8"
)

type Config struct {
	APIPort             uint16
	DBHost              string
	DBPort              uint16
	DBName              string
	DBUser              string
	DBPassword          string
	AdminUsername       string
	AdminPassword       string
	AppOrigin           string
	SessionCookieSecure bool
	// Google sign-in is enabled only when both are set (SPEC 13 §5.4).
	GoogleClientID     string
	GoogleClientSecret string
	// The activity-management system's API; activity data is unavailable while the URL is empty.
	ActivityAPIURL string
	ActivityAPIKey string
}

type lookupEnv func(string) (string, bool)

func Load() (Config, error) {
	return fromEnv(os.LookupEnv)
}

func fromEnv(lookup lookupEnv) (Config, error) {
	apiPortText := valueOrDefault(lookup, "API_PORT", "8812")
	apiPort, err := strconv.ParseUint(apiPortText, 10, 16)
	if err != nil || apiPort == 0 {
		return Config{}, errors.New("API_PORT must be an integer from 1 to 65535")
	}

	portText := valueOrDefault(lookup, "DB_PORT", "5432")
	port, err := strconv.ParseUint(portText, 10, 16)
	if err != nil || port == 0 {
		return Config{}, errors.New("DB_PORT must be an integer from 1 to 65535")
	}

	password, ok := lookup("DB_PASSWORD")
	if !ok || strings.TrimSpace(password) == "" {
		return Config{}, errors.New("DB_PASSWORD is required; copy .env.example and set a local password")
	}

	adminUsername, ok := lookup("ADMIN_USERNAME")
	adminUsername = strings.TrimSpace(adminUsername)
	if !ok || adminUsername == "" || !utf8.ValidString(adminUsername) || utf8.RuneCountInString(adminUsername) > 100 {
		return Config{}, errors.New("ADMIN_USERNAME is required and must be at most 100 characters")
	}

	adminPassword, ok := lookup("ADMIN_PASSWORD")
	if !ok || strings.TrimSpace(adminPassword) == "" || !utf8.ValidString(adminPassword) ||
		utf8.RuneCountInString(adminPassword) < 12 || len(adminPassword) > 72 {
		return Config{}, errors.New("ADMIN_PASSWORD is required, must contain at least 12 characters, and must not exceed 72 bytes")
	}

	appOrigin, ok := lookup("APP_ORIGIN")
	if !ok {
		return Config{}, errors.New("APP_ORIGIN is required")
	}
	appOrigin, err = normalizeOrigin(appOrigin)
	if err != nil {
		return Config{}, err
	}

	cookieSecureText := valueOrDefault(lookup, "SESSION_COOKIE_SECURE", "false")
	cookieSecure, err := strconv.ParseBool(cookieSecureText)
	if err != nil {
		return Config{}, errors.New("SESSION_COOKIE_SECURE must be true or false")
	}
	if strings.HasPrefix(appOrigin, "https://") && !cookieSecure {
		return Config{}, errors.New("SESSION_COOKIE_SECURE must be true when APP_ORIGIN uses HTTPS")
	}
	if strings.HasPrefix(appOrigin, "http://") && cookieSecure {
		return Config{}, errors.New("SESSION_COOKIE_SECURE must be false when APP_ORIGIN uses HTTP")
	}

	googleClientID := valueOrDefault(lookup, "GOOGLE_CLIENT_ID", "")
	googleClientSecret := valueOrDefault(lookup, "GOOGLE_CLIENT_SECRET", "")
	if (googleClientID == "") != (googleClientSecret == "") {
		return Config{}, errors.New("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together")
	}

	activityAPIURL := valueOrDefault(lookup, "ACTIVITY_API_URL", "")
	if activityAPIURL != "" {
		parsed, err := url.Parse(activityAPIURL)
		if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
			return Config{}, errors.New("ACTIVITY_API_URL must be an HTTP or HTTPS URL")
		}
	}

	return Config{
		APIPort:             uint16(apiPort),
		DBHost:              valueOrDefault(lookup, "DB_HOST", "localhost"),
		DBPort:              uint16(port),
		DBName:              valueOrDefault(lookup, "DB_NAME", "academic360"),
		DBUser:              valueOrDefault(lookup, "DB_USER", "postgres"),
		DBPassword:          password,
		AdminUsername:       adminUsername,
		AdminPassword:       adminPassword,
		AppOrigin:           appOrigin,
		SessionCookieSecure: cookieSecure,
		GoogleClientID:      googleClientID,
		GoogleClientSecret:  googleClientSecret,
		ActivityAPIURL:      activityAPIURL,
		ActivityAPIKey:      valueOrDefault(lookup, "ACTIVITY_API_KEY", ""),
	}, nil
}

func normalizeOrigin(value string) (string, error) {
	parsed, err := url.Parse(strings.TrimSpace(value))
	if err != nil || (strings.ToLower(parsed.Scheme) != "http" && strings.ToLower(parsed.Scheme) != "https") || parsed.Host == "" ||
		parsed.User != nil || (parsed.Path != "" && parsed.Path != "/") || parsed.RawQuery != "" || parsed.Fragment != "" {
		return "", errors.New("APP_ORIGIN must be an HTTP or HTTPS origin without a path, query, or fragment")
	}

	scheme := strings.ToLower(parsed.Scheme)
	host := strings.ToLower(parsed.Hostname())
	port := parsed.Port()
	if (scheme == "http" && port == "80") || (scheme == "https" && port == "443") {
		port = ""
	}
	if port != "" {
		host = net.JoinHostPort(host, port)
	} else if strings.Contains(host, ":") {
		host = "[" + host + "]"
	}
	return scheme + "://" + host, nil
}

func valueOrDefault(lookup lookupEnv, key, fallback string) string {
	if value, ok := lookup(key); ok && strings.TrimSpace(value) != "" {
		return strings.TrimSpace(value)
	}
	return fallback
}
