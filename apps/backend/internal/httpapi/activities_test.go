package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
)

func TestActivityRoutesRequireImportPermission(t *testing.T) {
	authService, err := auth.NewService(nil)
	if err != nil {
		t.Fatal(err)
	}
	handler := New(fakePinger{}, testLogger(), AuthOptions{Service: authService, StudentService: students.NewService(nil), Origin: "https://academic.example.edu"})
	for _, route := range []struct{ method, path string }{
		{"POST", "/api/v1/activities/imports/preview"}, {"POST", "/api/v1/activities/imports/confirm"}, {"GET", "/api/v1/students/001/activities"}, {"GET", "/api/v1/activities"}, {"GET", "/api/v1/activities/1"},
	} {
		req := httptest.NewRequest(route.method, route.path, strings.NewReader(`{}`))
		req.Header.Set("Origin", "https://academic.example.edu")
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		if res.Code != 401 || res.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("%s %s: %d", route.method, route.path, res.Code)
		}
	}
	for _, c := range []struct {
		role         auth.Role
		method, path string
		allowed      bool
	}{
		{auth.RoleAdvisor, "POST", "/activities/imports/preview", false},
		{auth.RoleAdvisor, "POST", "/activities/imports/confirm", false},
		{auth.RoleStudentAffairs, "POST", "/activities/imports/confirm", true},
		{auth.RoleAdvisor, "GET", "/students/001/activities", true},
		{auth.RoleAdvisor, "GET", "/activities", true},
		{auth.RoleAdvisor, "GET", "/activities/1", true},
	} {
		req := httptest.NewRequest(c.method, c.path, nil)
		if got := authorize(httptest.NewRecorder(), req, auth.Actor{Roles: []auth.Role{c.role}}); got != c.allowed {
			t.Fatalf("%s %s %s: allowed = %v", c.role, c.method, c.path, got)
		}
	}
}

func TestActivityRequestValidation(t *testing.T) {
	routes := http.NewServeMux()
	registerActivityRoutes(routes, students.NewService(nil))
	call := func(method, path, body string) *httptest.ResponseRecorder {
		res := httptest.NewRecorder()
		routes.ServeHTTP(res, httptest.NewRequest(method, path, strings.NewReader(body)))
		return res
	}
	for _, body := range []string{
		"null", "{}", `{"participations":[],"evidence":[]}`, `{"activities":[{}]}`,
		`{"activities":[],"participations":[],"evidence":[]}`,
		`{"activities":[{}],"participations":[],"evidence":[]} {}`, strings.Repeat(" ", 10<<20) + "{}",
	} {
		if res := call("POST", "/activities/imports/preview", body); res.Code != 400 {
			t.Fatalf("%.60s: %d %s", body, res.Code, res.Body.String())
		}
	}
	if res := call("GET", "/students/001/activities?academic_term_id=abc", ""); res.Code != 400 {
		t.Fatalf("term id: %d %s", res.Code, res.Body.String())
	}
	// The School's lists carry more fields than are read, and a bad row is reported, not refused.
	res := call("POST", "/activities/imports/confirm", `{"success":true,"activities":[{"activity_id":1,"semester":{"id":2}}],"participations":[],"evidence":[]}`)
	if res.Code != 200 || !strings.Contains(res.Body.String(), `"row":1`) || !strings.Contains(res.Body.String(), `"confirmed":false`) {
		t.Fatalf("invalid row: %d %s", res.Code, res.Body.String())
	}
}
