package httpapi

import (
	"net/http"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/academicwarning"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
)

// The conduct warning routes mirror the academic ones; bodies and permissions are read the same way.
func registerConductWarningRoutes(mux *http.ServeMux, options AuthOptions) {
	if options.Service == nil || options.ConductWarningService == nil {
		return
	}
	service := options.ConductWarningService
	routes := http.NewServeMux()
	routes.HandleFunc("GET /conduct-warnings/criteria-types", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, academicwarning.ConductCriterionTypes)
	})
	routes.HandleFunc("GET /conduct-warnings/criteria-sets", func(w http.ResponseWriter, r *http.Request) {
		result, err := service.ListCriteriaSets(r.Context())
		writeConductWarning(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("POST /conduct-warnings/criteria-sets", func(w http.ResponseWriter, r *http.Request) {
		var body academicwarning.CriteriaSetInput
		if !readAcademicWarningBody(w, r, &body) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := service.SaveCriteriaSet(r.Context(), 0, body, requestIDFrom(r.Context()), actor.AdminID)
		writeConductWarning(w, r, http.StatusCreated, result, err)
	})
	routes.HandleFunc("GET /conduct-warnings/criteria-sets/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, ok := warningID(w, r, writeConductWarning)
		if !ok {
			return
		}
		result, err := service.GetCriteriaSet(r.Context(), id)
		writeConductWarning(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("PUT /conduct-warnings/criteria-sets/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, ok := warningID(w, r, writeConductWarning)
		if !ok {
			return
		}
		var body academicwarning.CriteriaSetInput
		if !readAcademicWarningBody(w, r, &body) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := service.SaveCriteriaSet(r.Context(), id, body, requestIDFrom(r.Context()), actor.AdminID)
		writeConductWarning(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("DELETE /conduct-warnings/criteria-sets/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, ok := warningID(w, r, writeConductWarning)
		if !ok || !emptyAcademicWarningBody(w, r) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		if err := service.DeleteCriteriaSet(r.Context(), id, requestIDFrom(r.Context()), actor.AdminID); err != nil {
			writeConductWarning(w, r, 0, nil, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	routes.HandleFunc("POST /conduct-warnings/criteria-sets/{id}/make-default", func(w http.ResponseWriter, r *http.Request) {
		id, ok := warningID(w, r, writeConductWarning)
		if !ok || !emptyAcademicWarningBody(w, r) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := service.MakeDefault(r.Context(), id, requestIDFrom(r.Context()), actor.AdminID)
		writeConductWarning(w, r, http.StatusOK, result, err)
	})
	mux.Handle("/conduct-warnings/", requireAuth(options.Service, routes))
}

func writeConductWarning(w http.ResponseWriter, r *http.Request, status int, result any, err error) {
	writeWarning(w, r, "cảnh báo rèn luyện", status, result, err)
}
