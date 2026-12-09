package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
)

func TestTuitionExemptionRoutesRequireAdminAndTrustedOrigin(t *testing.T) {
	authService, err := auth.NewService(nil)
	if err != nil {
		t.Fatal(err)
	}
	handler := New(fakePinger{}, testLogger(), AuthOptions{Service: authService, StudentService: students.NewService(nil), Origin: "https://academic.example.edu"})
	for _, route := range []struct{ method, path string }{
		{"GET", "/api/v1/tuition-exemptions"}, {"GET", "/api/v1/tuition-exemptions/categories"}, {"GET", "/api/v1/tuition-exemptions/1"}, {"GET", "/api/v1/tuition-exemptions/1/history"}, {"GET", "/api/v1/students/001/tuition-exemptions"},
		{"POST", "/api/v1/tuition-exemptions/imports/preview"}, {"POST", "/api/v1/tuition-exemptions/imports/confirm"},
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
func TestTuitionExemptionRequestValidation(t *testing.T) {
	routes := http.NewServeMux()
	registerTuitionExemptionRoutes(routes, students.NewService(nil))
	for _, test := range []struct{ method, path, body string }{
		{"GET", "/tuition-exemptions?page=0", ""}, {"GET", "/tuition-exemptions?page_size=101", ""}, {"GET", "/tuition-exemptions?term_id=HK01", ""}, {"GET", "/tuition-exemptions/abc", ""}, {"GET", "/tuition-exemptions/0/history", ""},
		{"GET", "/tuition-exemptions/1/history?page=2147483647", ""}, {"GET", "/students/001/tuition-exemptions?page=abc", ""},
		{"POST", "/tuition-exemptions/imports/preview", "null"}, {"POST", "/tuition-exemptions/imports/preview", "{}"},
		{"POST", "/tuition-exemptions/imports/confirm", "[] []"}, {"POST", "/tuition-exemptions/imports/preview", strings.Repeat(" ", 10<<20) + "[]"},
	} {
		req := httptest.NewRequest(test.method, test.path, strings.NewReader(test.body))
		res := httptest.NewRecorder()
		routes.ServeHTTP(res, req)
		if res.Code != 400 {
			t.Fatalf("%s %s: %d %s", test.method, test.path, res.Code, res.Body.String())
		}
	}
	req := httptest.NewRequest("POST", "/tuition-exemptions/imports/preview", strings.NewReader(`[{}]`))
	res := httptest.NewRecorder()
	routes.ServeHTTP(res, req)
	if res.Code != 200 || !strings.Contains(res.Body.String(), `"row":1`) || strings.Contains(res.Body.String(), `"confirmed":true`) {
		t.Fatalf("invalid row: %d %s", res.Code, res.Body.String())
	}
}

func TestTuitionExemptionRoutesMountedOnParentMux(t *testing.T) {
	authService, err := auth.NewService(nil)
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	registerStudentRoutes(mux, AuthOptions{Service: authService, StudentService: students.NewService(nil)})
	for _, route := range []struct{ method, path, pattern string }{
		{"GET", "/tuition-exemptions?page=1&page_size=20", "/tuition-exemptions"},
		{"GET", "/tuition-exemptions/categories", "/tuition-exemptions/"},
		{"GET", "/tuition-exemptions/1", "/tuition-exemptions/"},
		{"GET", "/tuition-exemptions/1/history", "/tuition-exemptions/"},
		{"POST", "/tuition-exemptions/imports/preview", "/tuition-exemptions/"},
		{"POST", "/tuition-exemptions/imports/confirm", "/tuition-exemptions/"},
	} {
		_, pattern := mux.Handler(httptest.NewRequest(route.method, route.path, nil))
		if pattern != route.pattern {
			t.Errorf("%s %s mounted at %q, want %q", route.method, route.path, pattern, route.pattern)
		}
	}
}
