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

func registerCourseScoreRoutes(routes *http.ServeMux, service *students.Service) {
	routes.HandleFunc("GET /course-scores/term-results", func(w http.ResponseWriter, r *http.Request) {
		page, size, err := decisionPageQuery(r)
		if err != nil {
			writeCourseScoreError(w, r, err)
			return
		}
		query := r.URL.Query()
		yearID, err := optionalQueryID(query.Get("academic_year_id"))
		if err != nil {
			writeCourseScoreError(w, r, err)
			return
		}
		termID, err := optionalQueryID(query.Get("academic_term_id"))
		if err != nil {
			writeCourseScoreError(w, r, err)
			return
		}
		result, err := service.ListTermResults(r.Context(), db.ListTermResultsParams{Search: query.Get("search"), AcademicYearID: yearID, AcademicTermID: termID, ClassCode: query.Get("class_code"), PageLimit: size}, page)
		if err != nil {
			writeCourseScoreError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	routes.HandleFunc("GET /students/{id}/course-scores", func(w http.ResponseWriter, r *http.Request) {
		result, err := service.StudentCourseScores(r.Context(), r.PathValue("id"))
		if err != nil {
			writeCourseScoreError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	// Score finalization of a term (SPEC 08 §6).
	termScores := func(w http.ResponseWriter, r *http.Request, result students.TermScoreStatus, err error) {
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			writeError(w, r, 404, "not_found", "Không tìm thấy học kỳ.", nil)
		case err != nil:
			writeCourseScoreError(w, r, err)
		default:
			writeJSON(w, 200, result)
		}
	}
	termID := func(w http.ResponseWriter, r *http.Request) (int64, bool) {
		id, err := strconv.ParseInt(r.PathValue("term_id"), 10, 64)
		if err != nil || id < 1 {
			writeError(w, r, 400, "validation_error", "Học kỳ không hợp lệ.", nil)
			return 0, false
		}
		return id, true
	}
	routes.HandleFunc("GET /course-scores/terms/{term_id}/finalization", func(w http.ResponseWriter, r *http.Request) {
		if id, ok := termID(w, r); ok {
			result, err := service.TermScoreStatus(r.Context(), id)
			termScores(w, r, result, err)
		}
	})
	for _, action := range []string{"finalize", "reopen"} {
		routes.HandleFunc("POST /course-scores/terms/{term_id}/"+action, func(w http.ResponseWriter, r *http.Request) {
			id, ok := termID(w, r)
			if !ok {
				return
			}
			actor, _ := auth.ActorFromContext(r.Context())
			result, err := service.SetTermScoresFinalized(r.Context(), id, action == "finalize", requestIDFrom(r.Context()), actor.AdminID)
			termScores(w, r, result, err)
		})
	}
	for _, action := range []string{"preview", "confirm"} {
		routes.HandleFunc("POST /course-scores/imports/"+action, func(w http.ResponseWriter, r *http.Request) {
			contents, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 10<<20))
			if err != nil {
				writeCourseScoreError(w, r, students.ErrInvalid)
				return
			}
			actor, _ := auth.ActorFromContext(r.Context())
			result, err := service.ImportCourseScores(r.Context(), contents, action == "confirm", r.URL.Query().Get("preview_token"), requestIDFrom(r.Context()), actor.AdminID)
			if err != nil {
				writeCourseScoreError(w, r, err)
				return
			}
			writeJSON(w, 200, result)
		})
	}
}

func writeCourseScoreError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, students.ErrInvalid):
		message := "Dữ liệu điểm học phần không hợp lệ. File JSON theo mẫu S10 tối đa 10 MiB."
		if err.Error() != students.ErrInvalid.Error() {
			message = strings.TrimPrefix(err.Error(), students.ErrInvalid.Error()+": ")
		}
		writeError(w, r, 400, "validation_error", message, nil)
	case errors.Is(err, pgx.ErrNoRows):
		writeError(w, r, 404, "not_found", "Không tìm thấy sinh viên.", nil)
	default:
		writeError(w, r, 503, "service_unavailable", "Không thể xử lý điểm học phần lúc này.", nil)
	}
}
