package httpapi

import (
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/academicwarning"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
)

var academicWarningRoutes = []struct{ method, path string }{
	{"GET", "/api/v1/academic-warnings/criteria-types"}, {"GET", "/api/v1/academic-warnings/criteria-sets"},
	{"POST", "/api/v1/academic-warnings/criteria-sets"}, {"GET", "/api/v1/academic-warnings/criteria-sets/1"},
	{"PUT", "/api/v1/academic-warnings/criteria-sets/1"}, {"DELETE", "/api/v1/academic-warnings/criteria-sets/1"},
	{"POST", "/api/v1/academic-warnings/criteria-sets/1/make-default"}, {"GET", "/api/v1/academic-warnings/runs"},
	{"GET", "/api/v1/academic-warnings/run-preview"}, {"POST", "/api/v1/academic-warnings/runs"}, {"GET", "/api/v1/academic-warnings/assessments"},
	{"PATCH", "/api/v1/academic-warnings/assessments/1"}, {"GET", "/api/v1/students/2312001/academic-warnings"},
}

func TestAcademicWarningRoutesRequireAdminAndTrustedOrigin(t *testing.T) {
	authService, err := auth.NewService(nil)
	if err != nil {
		t.Fatal(err)
	}
	handler := New(fakePinger{}, testLogger(), AuthOptions{Service: authService, AcademicWarningService: academicwarning.NewService(nil), StudentService: students.NewService(nil), Origin: "https://academic.example.edu"})
	for _, route := range academicWarningRoutes {
		req := httptest.NewRequest(route.method, route.path, strings.NewReader(`{}`))
		req.Header.Set("Origin", "https://academic.example.edu")
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		if res.Code != 401 {
			t.Fatalf("%s %s: %d", route.method, route.path, res.Code)
		}
		if route.method != "GET" {
			req = httptest.NewRequest(route.method, route.path, strings.NewReader(`{}`))
			req.Header.Set("Origin", "https://untrusted.example")
			res = httptest.NewRecorder()
			handler.ServeHTTP(res, req)
			if res.Code != 403 {
				t.Fatalf("untrusted origin accepted: %s %s %d", route.method, route.path, res.Code)
			}
		}
	}
}
