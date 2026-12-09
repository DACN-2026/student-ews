package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
)

func TestStudentRoutesRequireAdminAndTrustedOrigin(t *testing.T) {
	service, err := auth.NewService(nil)
	if err != nil {
		t.Fatal(err)
	}
	handler := New(fakePinger{}, testLogger(), AuthOptions{Service: service, StudentService: students.NewService(nil), Origin: "https://academic.example.edu"})
	for _, route := range []struct{ method, path string }{
		{"GET", "/api/v1/students"}, {"GET", "/api/v1/students/001"}, {"GET", "/api/v1/students/001/history"},
		{"GET", "/api/v1/students/statuses"}, {"GET", "/api/v1/students/001/dashboard"},
		{"GET", "/api/v1/students/001/notes"}, {"POST", "/api/v1/students/001/notes"},
		{"PATCH", "/api/v1/students/001/notes/1"}, {"DELETE", "/api/v1/students/001/notes/1"},
		{"PATCH", "/api/v1/students/001/contacts"}, {"POST", "/api/v1/students/imports/overview/preview"}, {"POST", "/api/v1/students/imports/detail/confirm"},
	} {
		request := httptest.NewRequest(route.method, route.path, strings.NewReader(`[]`))
		request.Header.Set("Origin", "https://academic.example.edu")
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if response.Code != http.StatusUnauthorized {
			t.Fatalf("%s %s: %d %s", route.method, route.path, response.Code, response.Body.String())
		}
		if response.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("profile responses must not be cached")
		}
	}
	for _, method := range []string{"PATCH", "POST"} {
		request := httptest.NewRequest(method, "/api/v1/students/001/contacts", strings.NewReader(`{}`))
		request.Header.Set("Origin", "https://untrusted.example")
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if response.Code != http.StatusForbidden {
			t.Fatalf("untrusted %s origin accepted: %d", method, response.Code)
		}
	}
}
