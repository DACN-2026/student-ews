package httpapi

import (
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
	"github.com/jackc/pgx/v5"
)

func registerCourseRegistrationRoutes(routes *http.ServeMux, service *students.Service) {
	routes.HandleFunc("GET /course-registrations/term-summaries", func(w http.ResponseWriter, r *http.Request) {
		page, size, err := decisionPageQuery(r)
		if err != nil {
			writeCourseRegistrationError(w, r, err)
			return
		}
		query := r.URL.Query()
		yearID, err := optionalQueryID(query.Get("academic_year_id"))
		if err != nil {
			writeCourseRegistrationError(w, r, err)
			return
		}
		termID, err := optionalQueryID(query.Get("academic_term_id"))
		if err != nil {
			writeCourseRegistrationError(w, r, err)
			return
		}
		params := db.ListCourseRegistrationTermSummariesParams{Search: query.Get("search"), AcademicYearID: yearID, AcademicTermID: termID, ClassCode: query.Get("class_code"), StudyProgramCode: query.Get("study_program_code"), Course: query.Get("course"), PageLimit: size}
		result, err := service.ListCourseRegistrationTermSummaries(r.Context(), params, page)
		if err != nil {
			writeCourseRegistrationError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	routes.HandleFunc("GET /course-registrations/progress", func(w http.ResponseWriter, r *http.Request) {
		query := r.URL.Query()
		classID, err := optionalQueryID(query.Get("student_class_id"))
		if err != nil {
			writeCourseRegistrationError(w, r, err)
			return
		}
		termID, err := optionalQueryID(query.Get("academic_term_id"))
		if err != nil {
			writeCourseRegistrationError(w, r, err)
			return
		}
		result, err := service.RegistrationProgress(r.Context(), students.RegistrationProgressParams{StudentClassID: classID, AcademicTermID: termID})
		if err != nil {
			writeCourseRegistrationError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	routes.HandleFunc("GET /students/{id}/course-registrations/terms", func(w http.ResponseWriter, r *http.Request) {
		result, err := service.CourseRegistrationTerms(r.Context(), r.PathValue("id"))
		if err != nil {
			writeCourseRegistrationError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	routes.HandleFunc("GET /students/{id}/course-registrations/comparison", func(w http.ResponseWriter, r *http.Request) {
		termID, err := optionalQueryID(r.URL.Query().Get("academic_term_id"))
		if err != nil {
			writeCourseRegistrationError(w, r, err)
			return
		}
		result, err := service.CourseRegistrationComparison(r.Context(), r.PathValue("id"), termID)
		if err != nil {
			writeCourseRegistrationError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	routes.HandleFunc("GET /course-registrations/{registration_id}/history", func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.ParseInt(r.PathValue("registration_id"), 10, 64)
		if err != nil || id < 1 {
			writeCourseRegistrationError(w, r, students.ErrInvalid)
			return
		}
		page, size, err := decisionPageQuery(r)
		if err != nil {
			writeCourseRegistrationError(w, r, err)
			return
		}
		result, err := service.CourseRegistrationHistory(r.Context(), id, page, size)
		if err != nil {
			writeCourseRegistrationError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	for _, action := range []string{"preview", "confirm"} {
		routes.HandleFunc("POST /course-registrations/imports/"+action, func(w http.ResponseWriter, r *http.Request) {
			contents, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 10<<20))
			if err != nil {
				writeCourseRegistrationError(w, r, students.ErrInvalid)
				return
			}
			actor, _ := auth.ActorFromContext(r.Context())
			result, err := service.ImportCourseRegistrations(r.Context(), contents, action == "confirm", r.URL.Query().Get("preview_token"), requestIDFrom(r.Context()), actor.AdminID)
			if err != nil {
				writeCourseRegistrationError(w, r, err)
				return
			}
			writeJSON(w, 200, result)
		})
	}
}

func optionalQueryID(value string) (int64, error) {
	if value == "" {
		return 0, nil
	}
	id, err := strconv.ParseInt(value, 10, 64)
	if err != nil || id < 1 {
		return 0, students.ErrInvalid
	}
	return id, nil
}

func writeCourseRegistrationError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, students.ErrInvalid):
		message := "Dữ liệu đăng ký học phần không hợp lệ. File JSON theo mẫu S10 tối đa 10 MiB."
		if err.Error() != students.ErrInvalid.Error() {
			message = strings.TrimPrefix(err.Error(), students.ErrInvalid.Error()+": ")
		}
		writeError(w, r, 400, "validation_error", message, nil)
	case errors.Is(err, pgx.ErrNoRows):
		writeError(w, r, 404, "not_found", "Không tìm thấy sinh viên hoặc đăng ký học phần.", nil)
	default:
		writeError(w, r, 503, "service_unavailable", "Không thể xử lý đăng ký học phần lúc này.", nil)
	}
}
