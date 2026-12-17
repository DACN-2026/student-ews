package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
)

func TestAuthorize(t *testing.T) {
	advisor := auth.Actor{Roles: []auth.Role{auth.RoleAdvisor}}
	board := auth.Actor{Roles: []auth.Role{auth.RoleFacultyBoard}}
	affairs := auth.Actor{Roles: []auth.Role{auth.RoleStudentAffairs}}
	admin := auth.Actor{Roles: []auth.Role{auth.RoleAdmin}}
	mustChange := auth.Actor{Roles: []auth.Role{auth.RoleAdmin}, MustChangePassword: true}
	cases := []struct {
		name         string
		actor        auth.Actor
		method, path string
		code         string
	}{
		{"reads need a session only", advisor, "GET", "/students", ""},
		{"advisor writes notes", advisor, "POST", "/students/001/notes", ""},
		{"advisor edits contacts", advisor, "PATCH", "/students/001/contacts", ""},
		{"advisor reviews warnings", advisor, "PATCH", "/academic-warnings/assessments/5", ""},
		{"advisor cannot change conduct criteria", advisor, "PUT", "/conduct-warnings/criteria-sets/1", "forbidden"},
		{"admin makes a conduct set the default", admin, "POST", "/conduct-warnings/criteria-sets/1/make-default", ""},
		{"advisor reviews conduct warnings", advisor, "PATCH", "/conduct-warnings/assessments/5", ""},
		{"advisor cannot run conduct warnings", advisor, "POST", "/conduct-warnings/runs", "forbidden"},
		{"advisor cannot preview a conduct run", advisor, "GET", "/conduct-warnings/run-preview", "forbidden"},
		{"advisor cannot import", advisor, "POST", "/conduct-scores/imports/confirm", "forbidden"},
		{"advisor cannot run warnings", advisor, "POST", "/academic-warnings/runs", "forbidden"},
		{"board cannot edit catalog", board, "PATCH", "/catalog/departments/1", "forbidden"},
		{"board writes notes", board, "DELETE", "/students/001/notes/3", ""},
		{"student affairs imports conduct", affairs, "POST", "/conduct-scores/imports/preview", ""},
		{"student affairs cannot import scores", affairs, "POST", "/course-scores/imports/confirm", "forbidden"},
		{"student affairs cannot set the current term", affairs, "POST", "/catalog/academic-terms/4/make-current", "forbidden"},
		{"accounts are admin only, reads included", board, "GET", "/access/accounts", "forbidden"},
		{"admin manages accounts", admin, "POST", "/access/accounts", ""},
		{"the system log is admin only", board, "GET", "/access/audit-events", "forbidden"},
		{"admin reads the access log", admin, "GET", "/access/auth-events", ""},
		{"a student's change history is admin only", advisor, "GET", "/students/001/history", "forbidden"},
		{"catalog change history is admin only", board, "GET", "/catalog/departments/1/history", "forbidden"},
		{"conduct change history is admin only", affairs, "GET", "/conduct-scores/1/history", "forbidden"},
		{"registration change history is admin only", board, "GET", "/course-registrations/1/history", "forbidden"},
		{"decision change history is admin only", advisor, "GET", "/student-decisions/1/history", "forbidden"},
		{"tuition change history is admin only", affairs, "GET", "/tuition-exemptions/1/history", "forbidden"},
		{"curriculum change history is admin only", board, "GET", "/curriculum/versions/9/history", "forbidden"},
		{"admin reads a student's change history", admin, "GET", "/students/001/history", ""},
		{"the warning history of a student is not a system log", advisor, "GET", "/students/001/academic-warnings", ""},
		{"nor is the conduct warning history", advisor, "GET", "/students/001/conduct-warnings", ""},
		{"admin edits curriculum", admin, "POST", "/curriculum/versions/9/actions", ""},
		{"unlisted writes are refused", admin, "POST", "/students/001/unknown", "forbidden"},
		{"everyone changes their password", advisor, "POST", "/auth/change-password", ""},
		{"password change blocks other routes", mustChange, "GET", "/students", "password_change_required"},
		{"password change allows the session routes", mustChange, "GET", "/auth/me", ""},
		{"password change allows changing it", mustChange, "POST", "/auth/change-password", ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			recorder := httptest.NewRecorder()
			request := httptest.NewRequest(c.method, c.path, nil)
			allowed := authorize(recorder, request, c.actor)
			if allowed != (c.code == "") {
				t.Fatalf("allowed = %v, body %s", allowed, recorder.Body.String())
			}
			if !allowed && (recorder.Code != http.StatusForbidden || !strings.Contains(recorder.Body.String(), `"code":"`+c.code+`"`)) {
				t.Fatalf("refusal %d %s", recorder.Code, recorder.Body.String())
			}
		})
	}
}
