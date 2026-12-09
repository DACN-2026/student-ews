package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
)

func TestConductScoreRoutesRequireAdminAndTrustedOrigin(t *testing.T) {
	authService, err := auth.NewService(nil)
	if err != nil {
		t.Fatal(err)
	}
	handler := New(fakePinger{}, testLogger(), AuthOptions{Service: authService, StudentService: students.NewService(nil), Origin: "https://academic.example.edu"})
	for _, route := range []struct{ method, path string }{
		{"GET", "/api/v1/conduct-scores"}, {"GET", "/api/v1/conduct-scores/1"}, {"GET", "/api/v1/conduct-scores/1/history"}, {"GET", "/api/v1/students/001/conduct-scores"},
		{"POST", "/api/v1/conduct-scores/imports/preview"}, {"POST", "/api/v1/conduct-scores/imports/confirm"},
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
func TestConductScoreRequestValidation(t *testing.T) {
	routes := http.NewServeMux()
	registerConductScoreRoutes(routes, students.NewService(nil))
	for _, test := range []struct{ method, path, body string }{
		{"GET", "/conduct-scores?page=0", ""}, {"GET", "/conduct-scores?page_size=101", ""}, {"GET", "/conduct-scores?academic_term_id=20", ""}, {"GET", "/conduct-scores?academic_year_id=abc", ""}, {"GET", "/conduct-scores/abc", ""}, {"GET", "/conduct-scores/0/history", ""},
		{"GET", "/conduct-scores/1/history?page=2147483647", ""}, {"GET", "/students/001/conduct-scores?page=abc", ""},
		{"POST", "/conduct-scores/imports/preview", "null"}, {"POST", "/conduct-scores/imports/preview", "{}"},
		{"POST", "/conduct-scores/imports/confirm", "[] []"}, {"POST", "/conduct-scores/imports/preview", strings.Repeat(" ", 10<<20) + "[]"},
	} {
		req := httptest.NewRequest(test.method, test.path, strings.NewReader(test.body))
		res := httptest.NewRecorder()
		routes.ServeHTTP(res, req)
		if res.Code != 400 {
			t.Fatalf("%s %s: %d %s", test.method, test.path, res.Code, res.Body.String())
		}
	}
	req := httptest.NewRequest("POST", "/conduct-scores/imports/preview", strings.NewReader(`{"metadata":{"YearStudy":"2024-2025","TermId":"HK02","Id":"CTK48A"},"rows":[{}]}`))
	res := httptest.NewRecorder()
	routes.ServeHTTP(res, req)
	if res.Code != 200 || !strings.Contains(res.Body.String(), `"row":1`) || strings.Contains(res.Body.String(), `"confirmed":true`) {
		t.Fatalf("invalid row: %d %s", res.Code, res.Body.String())
	}
}

func TestConductScoreRoutesMountedOnParentMux(t *testing.T) {
	authService, err := auth.NewService(nil)
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	registerStudentRoutes(mux, AuthOptions{Service: authService, StudentService: students.NewService(nil)})
	for _, route := range []struct{ method, path, pattern string }{
		{"GET", "/conduct-scores?page=1&page_size=20", "/conduct-scores"},
		{"GET", "/conduct-scores/1", "/conduct-scores/"},
		{"GET", "/conduct-scores/1/history", "/conduct-scores/"},
		{"POST", "/conduct-scores/imports/preview", "/conduct-scores/"},
		{"POST", "/conduct-scores/imports/confirm", "/conduct-scores/"},
	} {
		_, pattern := mux.Handler(httptest.NewRequest(route.method, route.path, nil))
		if pattern != route.pattern {
			t.Errorf("%s %s mounted at %q, want %q", route.method, route.path, pattern, route.pattern)
		}
	}
}
