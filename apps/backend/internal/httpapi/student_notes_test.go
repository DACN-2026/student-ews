package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
)

func TestStudentNoteRequestValidation(t *testing.T) {
	routes := http.NewServeMux()
	registerStudentNoteRoutes(routes, students.NewService(nil))
	long, _ := json.Marshal(map[string]string{"content": strings.Repeat("á", 5001)})
	for _, test := range []struct{ method, path, body string }{
		{"POST", "/students/001/notes", `null`},
		{"POST", "/students/001/notes", `{"content":null}`},
		{"POST", "/students/001/notes", `{"content":123}`},
		{"POST", "/students/001/notes", `{"content":"valid","created_by":99}`},
		{"POST", "/students/001/notes", `{"content":"valid","created_at":"2020-01-01T00:00:00Z"}`},
		{"POST", "/students/001/notes", `{"content":"one"}{"content":"two"}`},
		{"POST", "/students/001/notes", `{"content":" \n "}`},
		{"POST", "/students/001/notes", string(long)},
		{"PATCH", "/students/001/notes/abc", `{"content":"valid"}`},
		{"DELETE", "/students/001/notes/1", `{"content":"not allowed"}`},
		{"GET", "/students/001/notes?page=abc", ``},
		{"GET", "/students/001/notes?page=0", ``},
	} {
		request := httptest.NewRequest(test.method, test.path, strings.NewReader(test.body))
		response := httptest.NewRecorder()
		routes.ServeHTTP(response, request)
		if response.Code != http.StatusBadRequest {
			t.Fatalf("%s %s: %d %s", test.method, test.path, response.Code, response.Body.String())
		}
	}
}
