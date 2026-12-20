package config

import (
	"strings"
	"testing"
)

func TestFromEnvUsesDefaultsAndValues(t *testing.T) {
	values := map[string]string{
		"DB_PASSWORD":           "test-password",
		"DB_NAME":               "academic360_test",
		"ADMIN_USERNAME":        "admin",
		"ADMIN_PASSWORD":        "at-least-12-test-characters",
		"APP_ORIGIN":            "http://localhost:8811",
		"SESSION_COOKIE_SECURE": "false",
	}

	config, err := fromEnv(func(key string) (string, bool) {
		value, ok := values[key]
		return value, ok
	})
	if err != nil {
		t.Fatalf("fromEnv() error = %v", err)
	}

	if config.APIPort != 8812 || config.DBHost != "localhost" || config.DBPort != 5432 {
		t.Fatalf("unexpected defaults: %+v", config)
	}
	if config.DBName != "academic360_test" || config.DBUser != "postgres" {
		t.Fatalf("unexpected database configuration: %+v", config)
	}
	if config.AdminUsername != "admin" || config.AppOrigin != "http://localhost:8811" || config.SessionCookieSecure {
		t.Fatalf("unexpected admin configuration: %+v", config)
	}
}

func TestFromEnvRequiresPassword(t *testing.T) {
	_, err := fromEnv(func(string) (string, bool) { return "", false })
	if err == nil || !strings.Contains(err.Error(), "DB_PASSWORD") {
		t.Fatalf("expected DB_PASSWORD error, got %v", err)
	}
}

func TestFromEnvRejectsInvalidDatabasePort(t *testing.T) {
	values := map[string]string{
		"DB_PASSWORD":           "test-password",
		"DB_PORT":               "70000",
		"ADMIN_USERNAME":        "admin",
		"ADMIN_PASSWORD":        "at-least-12-test-characters",
		"APP_ORIGIN":            "http://localhost:8811",
		"SESSION_COOKIE_SECURE": "false",
	}
	_, err := fromEnv(func(key string) (string, bool) {
		value, ok := values[key]
		return value, ok
	})
	if err == nil || !strings.Contains(err.Error(), "DB_PORT") {
		t.Fatalf("expected DB_PORT error, got %v", err)
	}
}

func TestFromEnvRejectsInvalidAPIPort(t *testing.T) {
	values := map[string]string{
		"API_PORT":              "8812/api",
		"DB_PASSWORD":           "test-password",
		"ADMIN_USERNAME":        "admin",
		"ADMIN_PASSWORD":        "at-least-12-test-characters",
		"APP_ORIGIN":            "http://localhost:8811",
		"SESSION_COOKIE_SECURE": "false",
	}
	_, err := fromEnv(func(key string) (string, bool) {
		value, ok := values[key]
		return value, ok
	})
	if err == nil || !strings.Contains(err.Error(), "API_PORT") {
		t.Fatalf("expected API_PORT error, got %v", err)
	}
}

func TestFromEnvRejectsWeakAdminPassword(t *testing.T) {
	values := map[string]string{
		"DB_PASSWORD":           "test-password",
		"ADMIN_USERNAME":        "admin",
		"ADMIN_PASSWORD":        "short",
		"APP_ORIGIN":            "http://localhost:8811",
		"SESSION_COOKIE_SECURE": "false",
	}
	_, err := fromEnv(func(key string) (string, bool) {
		value, ok := values[key]
		return value, ok
	})
	if err == nil || !strings.Contains(err.Error(), "ADMIN_PASSWORD") {
		t.Fatalf("expected ADMIN_PASSWORD error, got %v", err)
	}
}

func TestFromEnvRequiresSecureCookieForHTTPS(t *testing.T) {
	values := map[string]string{
		"DB_PASSWORD":           "test-password",
		"ADMIN_USERNAME":        "admin",
		"ADMIN_PASSWORD":        "at-least-12-test-characters",
		"APP_ORIGIN":            "https://academic.example.edu",
		"SESSION_COOKIE_SECURE": "false",
	}
	_, err := fromEnv(func(key string) (string, bool) {
		value, ok := values[key]
		return value, ok
	})
	if err == nil || !strings.Contains(err.Error(), "SESSION_COOKIE_SECURE") {
		t.Fatalf("expected SESSION_COOKIE_SECURE error, got %v", err)
	}
}

func TestFromEnvNormalizesDefaultHTTPSPort(t *testing.T) {
	values := map[string]string{
		"DB_PASSWORD":           "test-password",
		"ADMIN_USERNAME":        "admin",
		"ADMIN_PASSWORD":        "at-least-12-test-characters",
		"APP_ORIGIN":            "HTTPS://Academic.Example.edu:443/",
		"SESSION_COOKIE_SECURE": "true",
	}
	config, err := fromEnv(func(key string) (string, bool) {
		value, ok := values[key]
		return value, ok
	})
	if err != nil {
		t.Fatalf("fromEnv() error = %v", err)
	}
	if config.AppOrigin != "https://academic.example.edu" || !config.SessionCookieSecure {
		t.Fatalf("unexpected normalized origin configuration: %+v", config)
	}
}

func TestFromEnvRequiresBothGoogleCredentials(t *testing.T) {
	values := map[string]string{
		"DB_PASSWORD":           "test-password",
		"ADMIN_USERNAME":        "admin",
		"ADMIN_PASSWORD":        "at-least-12-test-characters",
		"APP_ORIGIN":            "http://localhost:8811",
		"SESSION_COOKIE_SECURE": "false",
		"GOOGLE_CLIENT_ID":      "client-id.apps.googleusercontent.com",
	}
	_, err := fromEnv(func(key string) (string, bool) {
		value, ok := values[key]
		return value, ok
	})
	if err == nil || !strings.Contains(err.Error(), "GOOGLE_CLIENT_SECRET") {
		t.Fatalf("expected GOOGLE_CLIENT_SECRET error, got %v", err)
	}
}

func TestFromEnvReadsActivityAPI(t *testing.T) {
	values := map[string]string{
		"DB_PASSWORD":      "test-password",
		"ADMIN_USERNAME":   "admin",
		"ADMIN_PASSWORD":   "at-least-12-test-characters",
		"APP_ORIGIN":       "http://localhost:8811",
		"ACTIVITY_API_URL": "https://activity.example.edu/api",
		"ACTIVITY_API_KEY": "key",
	}
	lookup := func(key string) (string, bool) {
		value, ok := values[key]
		return value, ok
	}
	cfg, err := fromEnv(lookup)
	if err != nil || cfg.ActivityAPIURL != "https://activity.example.edu/api" || cfg.ActivityAPIKey != "key" {
		t.Fatalf("config %+v, %v", cfg, err)
	}
	values["ACTIVITY_API_URL"] = "activity.example.edu"
	if _, err = fromEnv(lookup); err == nil || !strings.Contains(err.Error(), "ACTIVITY_API_URL") {
		t.Fatalf("expected ACTIVITY_API_URL error, got %v", err)
	}
}
