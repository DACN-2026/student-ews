package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/academicwarning"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
	"github.com/jackc/pgx/v5"
)

func registerStudentRoutes(mux *http.ServeMux, options AuthOptions) {
	if options.Service == nil || options.StudentService == nil {
		return
	}
	service := options.StudentService
	routes := http.NewServeMux()
	registerStudentNoteRoutes(routes, service)
	registerStudentDecisionRoutes(routes, service)
	registerTuitionExemptionRoutes(routes, service)
	registerConductScoreRoutes(routes, service)
	registerCourseRegistrationRoutes(routes, service)
	registerCurriculumProgressRoutes(routes, service)
	registerCourseScoreRoutes(routes, service)
	registerReportRoutes(routes, service)
	registerDashboardRoutes(routes, service)
	respond := func(w http.ResponseWriter, r *http.Request, result any, err error) {
		switch {
		case errors.Is(err, students.ErrInvalid):
			writeError(w, r, 400, "validation_error", strings.TrimPrefix(err.Error(), students.ErrInvalid.Error()+": "), nil)
		case errors.Is(err, pgx.ErrNoRows):
			writeError(w, r, 404, "not_found", "Không tìm thấy sinh viên.", nil)
		case err != nil:
			writeError(w, r, 503, "service_unavailable", "Dịch vụ chưa sẵn sàng.", nil)
		default:
			writeJSON(w, 200, result)
		}
	}
	routes.HandleFunc("GET /students", func(w http.ResponseWriter, r *http.Request) {
		page, e := queryInt32(r, "page", 1)
		size, e2 := queryInt32(r, "page_size", 20)
		if e != nil || e2 != nil || page < 1 || size < 1 || size > 100 || int64(page-1)*int64(size) > 2147483647 {
			writeError(w, r, 400, "validation_error", "Phân trang không hợp lệ.", nil)
			return
		}
		result, err := service.List(r.Context(), db.ListStudentsParams{Search: r.URL.Query().Get("search"), ClassCode: r.URL.Query().Get("class_code"), CourseCode: r.URL.Query().Get("course_code"), StatusCode: r.URL.Query().Get("status_code"), PageLimit: size, PageOffset: (page - 1) * size})
		respond(w, r, result, err)
	})
	routes.HandleFunc("GET /students/statuses", func(w http.ResponseWriter, r *http.Request) {
		items, err := service.Statuses(r.Context())
		respond(w, r, map[string]any{"items": items}, err)
	})
	routes.HandleFunc("GET /students/{id}", func(w http.ResponseWriter, r *http.Request) {
		result, err := service.Get(r.Context(), r.PathValue("id"))
		respond(w, r, result, err)
	})
	routes.HandleFunc("GET /students/{id}/dashboard", func(w http.ResponseWriter, r *http.Request) {
		termID, err := optionalQueryID(r.URL.Query().Get("academic_term_id"))
		if err != nil {
			writeError(w, r, 400, "validation_error", "Học kỳ không hợp lệ.", nil)
			return
		}
		result, err := service.StudentDashboard(r.Context(), r.PathValue("id"), termID)
		respond(w, r, result, err)
	})
	if warnings := options.AcademicWarningService; warnings != nil {
		// Read like the other tabs of the profile; the advisor scope applies per term (SPEC 21 §8).
		routes.HandleFunc("GET /students/{id}/academic-warnings", func(w http.ResponseWriter, r *http.Request) {
			result, err := warnings.StudentHistory(r.Context(), r.PathValue("id"))
			respond(w, r, result, err)
		})
	}
	if conduct := options.ConductWarningService; conduct != nil {
		// The advisor scope applies per term, as on the academic warnings.
		routes.HandleFunc("GET /students/{id}/conduct-warnings", func(w http.ResponseWriter, r *http.Request) {
			result, err := conduct.StudentHistory(r.Context(), r.PathValue("id"))
			respond(w, r, result, err)
		})
	}
	// The profile as a Word document, logged like the Excel exports (SPEC 22).
	routes.HandleFunc("GET /students/{id}/report", func(w http.ResponseWriter, r *http.Request) {
		termID, err := optionalQueryID(r.URL.Query().Get("academic_term_id"))
		if err != nil {
			writeError(w, r, 400, "validation_error", "Học kỳ không hợp lệ.", nil)
			return
		}
		var history *academicwarning.StudentHistory
		if warnings := options.AcademicWarningService; warnings != nil {
			result, err := warnings.StudentHistory(r.Context(), r.PathValue("id"))
			if err != nil {
				respond(w, r, nil, err)
				return
			}
			history = &result
		}
		export, err := service.StudentReport(r.Context(), r.PathValue("id"), termID, history)
		if err != nil {
			respond(w, r, nil, err)
			return
		}
		writeExport(w, r, service, export, nil)
	})
	routes.HandleFunc("GET /students/{id}/history", func(w http.ResponseWriter, r *http.Request) {
		result, err := service.History(r.Context(), r.PathValue("id"))
		respond(w, r, result, err)
	})
	routes.HandleFunc("PATCH /students/{id}/contacts", func(w http.ResponseWriter, r *http.Request) {
		fields, err := readCatalogMutation(w, r)
		if err != nil {
			writeError(w, r, 400, "validation_error", "Nội dung phải là một object JSON hợp lệ, tối đa 16 KiB.", nil)
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := service.Update(r.Context(), r.PathValue("id"), fields, requestIDFrom(r.Context()), actor.AdminID)
		respond(w, r, result, err)
	})
	for _, action := range []string{"preview", "confirm"} {
		routes.HandleFunc("POST /students/imports/{kind}/"+action, func(w http.ResponseWriter, r *http.Request) {
			decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 10<<20))
			var rows []json.RawMessage
			if err := decoder.Decode(&rows); err != nil || rows == nil {
				writeError(w, r, 400, "validation_error", "Cần mảng JSON tối đa 10 MiB.", nil)
				return
			}
			if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
				writeError(w, r, 400, "validation_error", "Chỉ được gửi một mảng JSON.", nil)
				return
			}
			confirmMissing := false
			if raw := r.URL.Query().Get("confirm_missing"); raw != "" {
				value, err := strconv.ParseBool(raw)
				if err != nil {
					writeError(w, r, 400, "validation_error", "confirm_missing phải là boolean.", nil)
					return
				}
				confirmMissing = value
			}
			actor, _ := auth.ActorFromContext(r.Context())
			result, err := service.Import(r.Context(), r.PathValue("kind"), rows, action == "confirm", requestIDFrom(r.Context()), actor.AdminID, students.ImportOptions{ClassCodes: r.URL.Query()["class_code"], ConfirmMissing: confirmMissing, MissingToken: r.URL.Query().Get("missing_token")})
			respond(w, r, result, err)
		})
	}
	mux.Handle("/conduct-scores", requireAuth(options.Service, routes))
	mux.Handle("/conduct-scores/", requireAuth(options.Service, routes))
	mux.Handle("/course-registrations", requireAuth(options.Service, routes))
	mux.Handle("/course-registrations/", requireAuth(options.Service, routes))
	mux.Handle("/curriculum-progress", requireAuth(options.Service, routes))
	mux.Handle("/curriculum-progress/", requireAuth(options.Service, routes))
	mux.Handle("/course-scores", requireAuth(options.Service, routes))
	mux.Handle("/reports/", requireAuth(options.Service, routes))
	mux.Handle("/dashboard", requireAuth(options.Service, routes))
	mux.Handle("/dashboard/", requireAuth(options.Service, routes))
	mux.Handle("/course-scores/", requireAuth(options.Service, routes))
	mux.Handle("/tuition-exemptions", requireAuth(options.Service, routes))
	mux.Handle("/tuition-exemptions/", requireAuth(options.Service, routes))
	mux.Handle("/student-decisions", requireAuth(options.Service, routes))
	mux.Handle("/student-decisions/", requireAuth(options.Service, routes))
	mux.Handle("/students", requireAuth(options.Service, routes))
	mux.Handle("/students/", requireAuth(options.Service, studentScope(service, routes)))
}

// studentScope answers 404 for /students/{id}/... routes of a student outside the advisor
// scope, before any per-term rule applies (SPEC 13 §4.5).
func studentScope(service *students.Service, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		parts := strings.SplitN(strings.TrimPrefix(r.URL.Path, "/students/"), "/", 2)
		if parts[0] != "" && parts[0] != "imports" && parts[0] != "statuses" {
			err := service.StudentVisible(r.Context(), parts[0])
			if errors.Is(err, pgx.ErrNoRows) {
				writeError(w, r, http.StatusNotFound, "not_found", "Không tìm thấy sinh viên.", nil)
				return
			}
			if err != nil {
				writeError(w, r, http.StatusServiceUnavailable, "service_unavailable", "Dịch vụ chưa sẵn sàng.", nil)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}
