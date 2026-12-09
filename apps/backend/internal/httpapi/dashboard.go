package httpapi

import (
	"net/http"
	"strconv"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
)

func registerDashboardRoutes(routes *http.ServeMux, service *students.Service) {
	// The faculty dashboard and its progress take the same term and filters (SPEC 14 §4.2).
	params := func(r *http.Request) (students.DashboardParams, error) {
		query := r.URL.Query()
		params := students.DashboardParams{ProgramCode: query.Get("program_code")}
		var err error
		if params.AcademicTermID, err = optionalQueryID(query.Get("academic_term_id")); err != nil {
			return params, err
		}
		if params.StudentClassID, err = optionalQueryID(query.Get("student_class_id")); err != nil {
			return params, err
		}
		if value := query.Get("terms"); value != "" {
			if params.Terms, err = strconv.Atoi(value); err != nil || params.Terms < 1 {
				return params, students.ErrInvalid
			}
		}
		return params, nil
	}
	routes.HandleFunc("GET /dashboard", func(w http.ResponseWriter, r *http.Request) {
		params, err := params(r)
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		result, err := service.Dashboard(r.Context(), params)
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	routes.HandleFunc("GET /dashboard/curriculum", func(w http.ResponseWriter, r *http.Request) {
		params, err := params(r)
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		result, err := service.DashboardFrameworkProgress(r.Context(), params)
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	routes.HandleFunc("GET /dashboard/progress", func(w http.ResponseWriter, r *http.Request) {
		params, err := params(r)
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		result, err := service.DashboardProgress(r.Context(), params)
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	routes.HandleFunc("GET /dashboard/class", func(w http.ResponseWriter, r *http.Request) {
		query := r.URL.Query()
		params := students.ClassDashboardParams{Terms: students.DashboardDefaultTerms}
		var err error
		if value := query.Get("terms"); value != "" {
			if params.Terms, err = strconv.Atoi(value); err != nil || params.Terms < 1 {
				writeReportError(w, r, students.ErrInvalid)
				return
			}
		}
		if params.StudentClassID, err = optionalQueryID(query.Get("student_class_id")); err != nil {
			writeReportError(w, r, err)
			return
		}
		if params.AcademicTermID, err = optionalQueryID(query.Get("academic_term_id")); err != nil {
			writeReportError(w, r, err)
			return
		}
		result, err := service.ClassDashboard(r.Context(), params)
		if err != nil {
			writeReportError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
}
