package httpapi

import (
	"net/http"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
)

// routePermissions maps each write route (paths below /api/v1) to the permission it needs
// (docs/specs/13-SPEC-Access-Control-Permission-Matrix.md §2.2). An empty permission only
// needs a session. Reads need no entry; a write route missing here is refused.
var routePermissions = map[string]auth.Permission{
	"POST /auth/logout":          "",
	"POST /auth/change-password": "",

	"POST /catalog/academic-terms/{id}/make-current": auth.PermCatalogWrite,
	"POST /catalog/{resource}/imports/preview":       auth.PermCatalogWrite,
	"POST /catalog/{resource}/imports/confirm":       auth.PermCatalogWrite,
	"PATCH /catalog/{resource}/{id}":                 auth.PermCatalogWrite,
	"POST /catalog/{resource}":                       auth.PermCatalogWrite,

	"POST /curriculum/courses":                  auth.PermCurriculumWrite,
	"POST /curriculum/courses/imports/{action}": auth.PermCurriculumWrite,
	"POST /curriculum/plans/imports/{action}":   auth.PermCurriculumWrite,
	"POST /curriculum/plans/clones/{action}":    auth.PermCurriculumWrite,
	"POST /curriculum/imports/{action}":         auth.PermCurriculumWrite,
	"POST /curriculum/versions/{id}/actions":    auth.PermCurriculumWrite,

	"POST /students/imports/{kind}/{action}":       auth.PermStudentsImport,
	"PATCH /students/{id}/contacts":                auth.PermStudentContactsWrite,
	"POST /students/{id}/notes":                    auth.PermStudentNotesWrite,
	"PATCH /students/{id}/notes/{note_id}":         auth.PermStudentNotesWrite,
	"DELETE /students/{id}/notes/{note_id}":        auth.PermStudentNotesWrite,
	"POST /student-decisions/imports/{action}":     auth.PermDecisionsImport,
	"POST /tuition-exemptions/imports/{action}":    auth.PermTuitionImport,
	"POST /conduct-scores/imports/{action}":        auth.PermConductImport,
	"POST /course-registrations/imports/{action}":  auth.PermRegistrationsImport,
	"POST /course-scores/imports/{action}":         auth.PermScoresImport,
	"POST /course-scores/terms/{term_id}/finalize": auth.PermScoresImport,
	"POST /course-scores/terms/{term_id}/reopen":   auth.PermScoresImport,

	"POST /academic-warnings/criteria-sets":                   auth.PermWarningCriteriaWrite,
	"PUT /academic-warnings/criteria-sets/{id}":               auth.PermWarningCriteriaWrite,
	"DELETE /academic-warnings/criteria-sets/{id}":            auth.PermWarningCriteriaWrite,
	"POST /academic-warnings/criteria-sets/{id}/make-default": auth.PermWarningCriteriaWrite,
	"POST /academic-warnings/runs":                            auth.PermWarningRun,
	"GET /academic-warnings/run-preview":                      auth.PermWarningRun,
	"PATCH /academic-warnings/assessments/{id}":               auth.PermWarningReview,

	"POST /conduct-warnings/criteria-sets":                   auth.PermWarningCriteriaWrite,
	"PUT /conduct-warnings/criteria-sets/{id}":               auth.PermWarningCriteriaWrite,
	"DELETE /conduct-warnings/criteria-sets/{id}":            auth.PermWarningCriteriaWrite,
	"POST /conduct-warnings/criteria-sets/{id}/make-default": auth.PermWarningCriteriaWrite,
	"POST /conduct-warnings/runs":                            auth.PermWarningRun,
	"GET /conduct-warnings/run-preview":                      auth.PermWarningRun,
	"PATCH /conduct-warnings/assessments/{id}":               auth.PermWarningReview,

	"POST /curriculum-progress/runs": auth.PermProgressRun,

	"POST /access/{path...}":   auth.PermAccountsManage,
	"PATCH /access/{path...}":  auth.PermAccountsManage,
	"DELETE /access/{path...}": auth.PermAccountsManage,
	"GET /access/{path...}":    auth.PermAccountsManage,

	// The change history of a record is part of the system log: stored values before and after,
	// for the administrator only, like /access/audit-events.
	"GET /students/{id}/history":                          auth.PermAccountsManage,
	"GET /catalog/{resource}/{id}/history":                auth.PermAccountsManage,
	"GET /conduct-scores/{score_id}/history":              auth.PermAccountsManage,
	"GET /course-registrations/{registration_id}/history": auth.PermAccountsManage,
	"GET /student-decisions/{decision_id}/history":        auth.PermAccountsManage,
	"GET /tuition-exemptions/{exemption_id}/history":      auth.PermAccountsManage,
	"GET /curriculum/versions/{id}/history":               auth.PermAccountsManage,
}

// Routes a user who must change the password can still use (SPEC 13 §5.1).
var passwordChangeRoutes = map[string]bool{
	"GET /auth/me":               true,
	"POST /auth/logout":          true,
	"POST /auth/change-password": true,
}

var permissionPatterns = func() *http.ServeMux {
	mux := http.NewServeMux()
	for pattern := range routePermissions {
		mux.Handle(pattern, http.NotFoundHandler())
	}
	for pattern := range passwordChangeRoutes {
		if _, ok := routePermissions[pattern]; !ok {
			mux.Handle(pattern, http.NotFoundHandler())
		}
	}
	return mux
}()

// authorize writes the refusal and returns false when the actor may not call the route.
func authorize(w http.ResponseWriter, r *http.Request, actor auth.Actor) bool {
	_, pattern := permissionPatterns.Handler(r)
	if actor.MustChangePassword && !passwordChangeRoutes[pattern] {
		writeError(w, r, http.StatusForbidden, "password_change_required", "Vui lòng đổi mật khẩu trước khi tiếp tục.", nil)
		return false
	}
	permission, listed := routePermissions[pattern]
	isRead := r.Method == http.MethodGet || r.Method == http.MethodHead
	if (!listed && !isRead) || (listed && permission != "" && !actor.Can(permission)) {
		writeError(w, r, http.StatusForbidden, "forbidden", "Bạn không có quyền thực hiện thao tác này.", nil)
		return false
	}
	return true
}
