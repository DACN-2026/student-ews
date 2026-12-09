package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
)

func TestCurriculumProgressRoutesRequireAdmin(t *testing.T) {
	authService, err := auth.NewService(nil)
	if err != nil {
		t.Fatal(err)
	}
	handler := New(fakePinger{}, testLogger(), AuthOptions{Service: authService, StudentService: students.NewService(nil), Origin: "https://academic.example.edu"})
	for _, path := range []string{"/api/v1/curriculum-progress?academic_term_id=1&cohort_id=1", "/api/v1/students/001/curriculum-progress"} {
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, httptest.NewRequest("GET", path, nil))
		if res.Code != 401 {
			t.Fatalf("%s: %d", path, res.Code)
		}
	}
}

func TestCurriculumProgressRequestValidation(t *testing.T) {
	routes := http.NewServeMux()
	registerCurriculumProgressRoutes(routes, students.NewService(nil))
	for _, path := range []string{
		"/curriculum-progress", "/curriculum-progress?student_class_id=1", "/curriculum-progress/runs",
		"/curriculum-progress?academic_term_id=abc&cohort_id=1", "/curriculum-progress?academic_term_id=1&cohort_id=0",
		"/students/001/curriculum-progress?academic_term_id=-1",
	} {
		res := httptest.NewRecorder()
		routes.ServeHTTP(res, httptest.NewRequest("GET", path, nil))
		if res.Code != 400 {
			t.Fatalf("%s: %d %s", path, res.Code, res.Body.String())
		}
	}
	for _, body := range []string{`{"academic_term_id":0}`, `{"academic_term_id":1,"other":1}`, `[]`} {
		res := httptest.NewRecorder()
		routes.ServeHTTP(res, httptest.NewRequest("POST", "/curriculum-progress/runs", strings.NewReader(body)))
		if res.Code != 400 {
			t.Fatalf("run %s: %d %s", body, res.Code, res.Body.String())
		}
	}
}
