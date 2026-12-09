package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
)

func TestReportRoutesRequireAdmin(t *testing.T) {
	authService, err := auth.NewService(nil)
	if err != nil {
		t.Fatal(err)
	}
	handler := New(fakePinger{}, testLogger(), AuthOptions{Service: authService, StudentService: students.NewService(nil), Origin: "https://academic.example.edu"})
	for _, path := range []string{"/api/v1/reports/statistics?academic_term_id=1", "/api/v1/reports/statistics/students?academic_term_id=1&metric=enrollment:all", "/api/v1/reports/curriculum?academic_term_id=1", "/api/v1/reports/curriculum/students?academic_term_id=1&metric=progress:BEHIND",
		"/api/v1/reports/statistics/export?academic_term_id=1", "/api/v1/reports/statistics/students/export?academic_term_id=1&metric=enrollment:all",
		"/api/v1/reports/curriculum/export?academic_term_id=1", "/api/v1/reports/curriculum/students/export?academic_term_id=1&metric=progress:BEHIND",
		"/api/v1/students/9990001/report"} {
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, httptest.NewRequest("GET", path, nil))
		if res.Code != 401 {
			t.Fatalf("%s: %d", path, res.Code)
		}
	}
}

func TestReportRequestValidation(t *testing.T) {
	routes := http.NewServeMux()
	registerReportRoutes(routes, students.NewService(nil))
	for _, path := range []string{
		"/reports/statistics", "/reports/statistics?cohort_id=1", "/reports/statistics?academic_term_id=abc",
		"/reports/statistics?academic_term_id=1&specialization_id=0",
		"/reports/statistics/students?academic_term_id=1", "/reports/statistics/students?academic_term_id=1&metric=unknown:x",
		"/reports/statistics/students?academic_term_id=1&metric=conduct:",
		"/reports/curriculum", "/reports/curriculum?academic_term_id=x", "/reports/curriculum/students?academic_term_id=1&metric=enrollment:all",
		"/reports/curriculum/students?academic_term_id=1&metric=block:",
		"/reports/statistics/export", "/reports/statistics/export?academic_term_id=x", "/reports/statistics/students/export?academic_term_id=1&metric=unknown:x",
		"/reports/curriculum/export?cohort_id=1", "/reports/curriculum/students/export?academic_term_id=1&metric=enrollment:all",
	} {
		res := httptest.NewRecorder()
		routes.ServeHTTP(res, httptest.NewRequest("GET", path, nil))
		if res.Code != 400 {
			t.Fatalf("%s: %d %s", path, res.Code, res.Body.String())
		}
	}
}

func TestDashboardRoute(t *testing.T) {
	authService, err := auth.NewService(nil)
	if err != nil {
		t.Fatal(err)
	}
	handler := New(fakePinger{}, testLogger(), AuthOptions{Service: authService, StudentService: students.NewService(nil), Origin: "https://academic.example.edu"})
	res := httptest.NewRecorder()
	handler.ServeHTTP(res, httptest.NewRequest("GET", "/api/v1/dashboard", nil))
	if res.Code != 401 {
		t.Fatalf("dashboard without session: %d", res.Code)
	}
	// Every dashboard and report path is registered on the API mux, not left to its 404.
	authService, _ = auth.NewService(nil)
	mux := http.NewServeMux()
	registerStudentRoutes(mux, AuthOptions{Service: authService, StudentService: students.NewService(nil)})
	for _, path := range []string{"/dashboard", "/dashboard/progress", "/dashboard/class", "/reports/programs", "/reports/statistics/export", "/reports/curriculum/students/export"} {
		if _, pattern := mux.Handler(httptest.NewRequest("GET", path, nil)); pattern == "" {
			t.Errorf("%s is not routed", path)
		}
	}
	routes := http.NewServeMux()
	registerDashboardRoutes(routes, students.NewService(nil))
	for _, path := range []string{"/dashboard?academic_term_id=abc", "/dashboard?academic_term_id=0", "/dashboard?terms=0", "/dashboard?terms=x", "/dashboard?terms=13",
		"/dashboard?student_class_id=x", "/dashboard/progress?academic_term_id=x", "/dashboard/progress?student_class_id=0", "/dashboard/class", "/dashboard/class?student_class_id=abc", "/dashboard/class?student_class_id=1&academic_term_id=x", "/dashboard/class?student_class_id=1&terms=0", "/dashboard/class?student_class_id=1&terms=13"} {
		res := httptest.NewRecorder()
		routes.ServeHTTP(res, httptest.NewRequest("GET", path, nil))
		if res.Code != 400 {
			t.Fatalf("%s: %d %s", path, res.Code, res.Body.String())
		}
	}
}
