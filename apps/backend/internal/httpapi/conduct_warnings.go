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
	routes.HandleFunc("GET /conduct-warnings/runs", func(w http.ResponseWriter, r *http.Request) {
		termID, err := queryInt64(r, "academic_term_id")
		if err != nil {
			writeConductWarning(w, r, 0, nil, academicwarning.ErrInvalid)
			return
		}
		result, err := service.ListRuns(r.Context(), termID)
		writeConductWarning(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("GET /conduct-warnings/run-preview", func(w http.ResponseWriter, r *http.Request) {
		termID, err := queryInt64(r, "academic_term_id")
		cohorts, cohortErr := academicWarningIDs(r, "cohort_ids")
		classes, classErr := academicWarningIDs(r, "student_class_ids")
		if err != nil || cohortErr != nil || classErr != nil {
			writeConductWarning(w, r, 0, nil, academicwarning.ErrInvalid)
			return
		}
		result, err := service.PreviewRun(r.Context(), termID, academicwarning.RunScope{CohortIDs: cohorts, StudentClassIDs: classes})
		writeConductWarning(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("POST /conduct-warnings/runs", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			AcademicTermID int64 `json:"academic_term_id"`
			CriteriaSetID  int64 `json:"criteria_set_id"`
			academicwarning.RunScope
		}
		if !readAcademicWarningBody(w, r, &body) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := service.CreateRun(r.Context(), body.AcademicTermID, body.CriteriaSetID, body.RunScope, requestIDFrom(r.Context()), actor.AdminID)
		writeConductWarning(w, r, http.StatusCreated, result, err)
	})
	routes.HandleFunc("GET /conduct-warnings/assessments", func(w http.ResponseWriter, r *http.Request) {
		termID, err := queryInt64(r, "academic_term_id")
		page, pageErr := queryInt32(r, "page", 1)
		size, sizeErr := queryInt32(r, "page_size", 20)
		if err != nil || pageErr != nil || sizeErr != nil {
			writeConductWarning(w, r, 0, nil, academicwarning.ErrInvalid)
			return
		}
		query := r.URL.Query()
		result, err := service.ListResults(r.Context(), termID, academicwarning.ResultFilter{Level: query.Get("level"), ReviewStatus: query.Get("review_status"), Criterion: query.Get("criterion"), ClassCode: query.Get("class_code"), Search: query.Get("search"), Page: page, PageSize: size})
		writeConductWarning(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("PATCH /conduct-warnings/assessments/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, ok := warningID(w, r, writeConductWarning)
		if !ok {
			return
		}
		var body struct {
			ReviewStatus string `json:"review_status"`
			ReviewNote   string `json:"review_note"`
		}
		if !readAcademicWarningBody(w, r, &body) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := service.ReviewResult(r.Context(), id, body.ReviewStatus, body.ReviewNote, requestIDFrom(r.Context()), actor.AdminID)
		writeConductWarning(w, r, http.StatusOK, result, err)
	})
	mux.Handle("/conduct-warnings/", requireAuth(options.Service, routes))
}

func writeConductWarning(w http.ResponseWriter, r *http.Request, status int, result any, err error) {
	writeWarning(w, r, "cảnh báo rèn luyện", status, result, err)
}
