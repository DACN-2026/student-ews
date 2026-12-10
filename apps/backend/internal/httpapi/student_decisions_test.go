package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
)

func TestDecisionRoutesRequireAdminAndTrustedOrigin(t *testing.T) {
	authService, err := auth.NewService(nil)
	if err != nil {
		t.Fatal(err)
	}
	handler := New(fakePinger{}, testLogger(), AuthOptions{Service: authService, StudentService: students.NewService(nil), Origin: "https://academic.example.edu"})
	for _, route := range []struct{ method, path string }{
		{"GET", "/api/v1/student-decisions"}, {"GET", "/api/v1/student-decisions/1"}, {"GET", "/api/v1/student-decisions/1/history"}, {"GET", "/api/v1/students/001/decisions"},
		{"POST", "/api/v1/student-decisions/imports/preview"}, {"POST", "/api/v1/student-decisions/imports/confirm"},
	} {
		req := httptest.NewRequest(route.method, route.path, strings.NewReader(`[]`))
		req.Header.Set("Origin", "https://academic.example.edu")
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		if res.Code != 401 || res.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("%s %s: %d", route.method, route.path, res.Code)
		}
		if route.method == "POST" {
			req = httptest.NewRequest(route.method, route.path, strings.NewReader(`[]`))
			req.Header.Set("Origin", "https://untrusted.example")
			res = httptest.NewRecorder()
			handler.ServeHTTP(res, req)
			if res.Code != 403 {
				t.Fatalf("untrusted origin accepted: %d", res.Code)
			}
		}
	}
}
func TestDecisionRequestValidation(t *testing.T) {
	routes := http.NewServeMux()
	registerStudentDecisionRoutes(routes, students.NewService(nil))
	for _, test := range []struct{ method, path, body string }{
		{"GET", "/student-decisions?is_academic_warning=abc", ""},
		{"GET", "/student-decisions?is_academic_warning=", ""},
		{"GET", "/student-decisions?is_academic_warning=1", ""},
		{"GET", "/students/001/decisions?is_academic_warning=true&is_academic_warning=false", ""},
		{"GET", "/student-decisions?page=0", ""}, {"GET", "/student-decisions?page_size=101", ""}, {"GET", "/student-decisions?decision_type_id=abc", ""},
		{"GET", "/student-decisions?decision_type_id=2147483648", ""},
		{"GET", "/student-decisions?sign_from=28%2F09%2F2026", ""}, {"GET", "/student-decisions?sign_from=", ""}, {"GET", "/students/001/decisions?sign_to=2026-13-01", ""}, {"GET", "/student-decisions/abc", ""}, {"GET", "/student-decisions/0/history", ""},
		{"GET", "/student-decisions/1/history?page=2147483647", ""}, {"GET", "/students/001/decisions?page=abc", ""},
		{"POST", "/student-decisions/imports/preview", "null"}, {"POST", "/student-decisions/imports/preview", "{}"},
		{"POST", "/student-decisions/imports/confirm", "[] []"}, {"POST", "/student-decisions/imports/preview", strings.Repeat(" ", 10<<20) + "[]"},
	} {
		req := httptest.NewRequest(test.method, test.path, strings.NewReader(test.body))
		res := httptest.NewRecorder()
		routes.ServeHTTP(res, req)
		if res.Code != 400 {
			t.Fatalf("%s %s: %d %s", test.method, test.path, res.Code, res.Body.String())
		}
	}
	req := httptest.NewRequest("POST", "/student-decisions/imports/preview", strings.NewReader(`[{}]`))
	res := httptest.NewRecorder()
	routes.ServeHTTP(res, req)
	if res.Code != 200 || !strings.Contains(res.Body.String(), `"row":1`) || strings.Contains(res.Body.String(), `"confirmed":true`) {
		t.Fatalf("invalid row: %d %s", res.Code, res.Body.String())
	}
}
