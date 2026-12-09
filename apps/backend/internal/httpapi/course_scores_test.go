package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
)

func TestCourseScoreRoutesRequireAdminAndTrustedOrigin(t *testing.T) {
	authService, err := auth.NewService(nil)
	if err != nil {
		t.Fatal(err)
	}
	handler := New(fakePinger{}, testLogger(), AuthOptions{Service: authService, StudentService: students.NewService(nil), Origin: "https://academic.example.edu"})
	for _, route := range []struct{ method, path string }{
		{"GET", "/api/v1/course-scores/term-results"}, {"GET", "/api/v1/students/001/course-scores"},
		{"POST", "/api/v1/course-scores/imports/preview"}, {"POST", "/api/v1/course-scores/imports/confirm"},
	} {
		req := httptest.NewRequest(route.method, route.path, strings.NewReader(`[]`))
		req.Header.Set("Origin", "https://academic.example.edu")
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		if res.Code != 401 {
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

func TestCourseScoreRequestValidation(t *testing.T) {
	routes := http.NewServeMux()
	registerCourseScoreRoutes(routes, students.NewService(nil))
	for _, test := range []struct{ method, path, body string }{
		{"GET", "/course-scores/term-results?page=0", ""}, {"GET", "/course-scores/term-results?page_size=101", ""},
		{"GET", "/course-scores/term-results?academic_year_id=abc", ""}, {"GET", "/course-scores/term-results?academic_term_id=0", ""},
		{"POST", "/course-scores/imports/preview", ""}, {"POST", "/course-scores/imports/preview", "{}"},
		{"POST", "/course-scores/imports/confirm", "[] []"}, {"POST", "/course-scores/imports/preview", strings.Repeat(" ", 10<<20) + "[]"},
	} {
		req := httptest.NewRequest(test.method, test.path, strings.NewReader(test.body))
		res := httptest.NewRecorder()
		routes.ServeHTTP(res, req)
		if res.Code != 400 {
			t.Fatalf("%s %s: %d %s", test.method, test.path, res.Code, res.Body.String())
		}
	}
}
