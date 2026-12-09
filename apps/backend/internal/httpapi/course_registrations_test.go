package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
)

func TestCourseRegistrationRoutesRequireAdminAndTrustedOrigin(t *testing.T) {
	authService, err := auth.NewService(nil)
	if err != nil {
		t.Fatal(err)
	}
	handler := New(fakePinger{}, testLogger(), AuthOptions{Service: authService, StudentService: students.NewService(nil), Origin: "https://academic.example.edu"})
	for _, route := range []struct{ method, path string }{
		{"GET", "/api/v1/course-registrations/term-summaries"}, {"GET", "/api/v1/course-registrations/1/history"},
		{"GET", "/api/v1/course-registrations/progress?student_class_id=1&academic_term_id=1"},
		{"GET", "/api/v1/students/001/course-registrations/terms"}, {"GET", "/api/v1/students/001/course-registrations/comparison"},
		{"POST", "/api/v1/course-registrations/imports/preview"}, {"POST", "/api/v1/course-registrations/imports/confirm"},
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

func TestCourseRegistrationRequestValidation(t *testing.T) {
	routes := http.NewServeMux()
	registerCourseRegistrationRoutes(routes, students.NewService(nil))
	for _, test := range []struct{ method, path, body string }{
		{"GET", "/course-registrations/term-summaries?page=0", ""}, {"GET", "/course-registrations/term-summaries?page_size=101", ""},
		{"GET", "/course-registrations/term-summaries?academic_year_id=abc", ""}, {"GET", "/course-registrations/term-summaries?academic_term_id=0", ""},
		{"GET", "/course-registrations/abc/history", ""}, {"GET", "/course-registrations/0/history", ""},
		{"GET", "/students/001/course-registrations/comparison?academic_term_id=abc", ""},
		{"GET", "/course-registrations/progress", ""}, {"GET", "/course-registrations/progress?student_class_id=1", ""},
		{"GET", "/course-registrations/progress?student_class_id=abc&academic_term_id=1", ""},
		{"GET", "/course-registrations/progress?student_class_id=1&academic_term_id=0", ""},
		{"POST", "/course-registrations/imports/preview", ""}, {"POST", "/course-registrations/imports/preview", "null"}, {"POST", "/course-registrations/imports/preview", "{}"},
		{"POST", "/course-registrations/imports/confirm", "[] []"}, {"POST", "/course-registrations/imports/preview", strings.Repeat(" ", 10<<20) + "[]"},
	} {
		req := httptest.NewRequest(test.method, test.path, strings.NewReader(test.body))
		res := httptest.NewRecorder()
		routes.ServeHTTP(res, req)
		if res.Code != 400 {
			t.Fatalf("%s %s: %d %s", test.method, test.path, res.Code, res.Body.String())
		}
	}
}
