package httpapi

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
	"github.com/jackc/pgx/v5"
)

func registerCurriculumProgressRoutes(routes *http.ServeMux, service *students.Service) {
	routes.HandleFunc("GET /curriculum-progress", func(w http.ResponseWriter, r *http.Request) {
		query := r.URL.Query()
		params := students.CurriculumProgressParams{}
		var err error
		for _, field := range []struct {
			name  string
			value *int64
		}{{"academic_term_id", &params.AcademicTermID}, {"student_class_id", &params.StudentClassID}, {"cohort_id", &params.CohortID}} {
			if *field.value, err = optionalQueryID(query.Get(field.name)); err != nil {
				writeCurriculumProgressError(w, r, err)
				return
			}
		}
		result, err := service.CurriculumProgress(r.Context(), params)
		writeCurriculumProgress(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("GET /curriculum-progress/runs", func(w http.ResponseWriter, r *http.Request) {
		termID, err := optionalQueryID(r.URL.Query().Get("academic_term_id"))
		if err != nil {
			writeCurriculumProgressError(w, r, err)
			return
		}
		result, err := service.ListCurriculumProgressRuns(r.Context(), termID)
		writeCurriculumProgress(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("POST /curriculum-progress/runs", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			AcademicTermID int64 `json:"academic_term_id"`
			students.CurriculumProgressScope
		}
		if !readAcademicWarningBody(w, r, &body) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := service.CreateCurriculumProgressRun(r.Context(), body.AcademicTermID, body.CurriculumProgressScope, requestIDFrom(r.Context()), actor.AdminID)
		writeCurriculumProgress(w, r, http.StatusCreated, result, err)
	})
	routes.HandleFunc("GET /curriculum-progress/cohort-comparison", func(w http.ResponseWriter, r *http.Request) {
		result, err := service.CurriculumCohortComparison(r.Context())
		writeCurriculumProgress(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("GET /curriculum-progress/cohort-comparison/students", func(w http.ResponseWriter, r *http.Request) {
		query := r.URL.Query()
		semester, _ := strconv.Atoi(query.Get("semester"))
		var cohort *string
		if query.Has("cohort_code") {
			value := query.Get("cohort_code")
			cohort = &value
		}
		result, err := service.CurriculumCohortStudents(r.Context(), semester, cohort)
		writeCurriculumProgress(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("GET /students/{id}/curriculum-progress", func(w http.ResponseWriter, r *http.Request) {
		termID, err := optionalQueryID(r.URL.Query().Get("academic_term_id"))
		if err != nil {
			writeCurriculumProgressError(w, r, err)
			return
		}
		result, err := service.StudentCurriculumProgress(r.Context(), r.PathValue("id"), termID)
		writeCurriculumProgress(w, r, http.StatusOK, result, err)
	})
}

func writeCurriculumProgress(w http.ResponseWriter, r *http.Request, status int, result any, err error) {
	if err != nil {
		writeCurriculumProgressError(w, r, err)
		return
	}
	writeJSON(w, status, result)
}

func writeCurriculumProgressError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, students.ErrInvalid):
		message := "Tham số kiểm tra hoàn thành khung không hợp lệ."
		if err.Error() != students.ErrInvalid.Error() {
			message = strings.TrimPrefix(err.Error(), students.ErrInvalid.Error()+": ")
		}
		writeError(w, r, 400, "validation_error", message, nil)
	case errors.Is(err, pgx.ErrNoRows):
		writeError(w, r, 404, "not_found", "Không tìm thấy sinh viên.", nil)
	default:
		writeError(w, r, 503, "service_unavailable", "Không thể kiểm tra hoàn thành khung lúc này.", nil)
	}
}
