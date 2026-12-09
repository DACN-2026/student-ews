package httpapi

import (
	"encoding/json"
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

func registerConductScoreRoutes(routes *http.ServeMux, service *students.Service) {
	list := func(w http.ResponseWriter, r *http.Request) {
		page, size, err := decisionPageQuery(r)
		if err != nil {
			writeConductScoreError(w, r, err)
			return
		}
		query := r.URL.Query()
		code := query.Get("student_id")
		if r.PathValue("id") != "" {
			code = r.PathValue("id")
		}
		yearID, err := optionalQueryID(query.Get("academic_year_id"))
		if err != nil {
			writeConductScoreError(w, r, err)
			return
		}
		termID, err := optionalQueryID(query.Get("academic_term_id"))
		if err != nil {
			writeConductScoreError(w, r, err)
			return
		}
		params := db.ListConductScoresParams{StudentCode: code, Search: query.Get("search"), AcademicYearID: yearID, AcademicTermID: termID, PageLimit: size}
		params.ClassCode = query.Get("class_code")
		result, err := service.ListConductScores(r.Context(), params, page)
		if err != nil {
			writeConductScoreError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	}
	routes.HandleFunc("GET /conduct-scores", list)
	routes.HandleFunc("GET /students/{id}/conduct-scores", list)
	routes.HandleFunc("GET /conduct-scores/{score_id}", func(w http.ResponseWriter, r *http.Request) {
		id, err := conductScoreID(r)
		if err != nil {
			writeConductScoreError(w, r, err)
			return
		}
		result, err := service.GetConductScore(r.Context(), id)
		if err != nil {
			writeConductScoreError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	routes.HandleFunc("GET /conduct-scores/{score_id}/history", func(w http.ResponseWriter, r *http.Request) {
		id, err := conductScoreID(r)
		if err != nil {
			writeConductScoreError(w, r, err)
			return
		}
		page, size, err := decisionPageQuery(r)
		if err != nil {
			writeConductScoreError(w, r, err)
			return
		}
		result, err := service.ConductScoreHistory(r.Context(), id, page, size)
		if err != nil {
			writeConductScoreError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	for _, action := range []string{"preview", "confirm"} {
		routes.HandleFunc("POST /conduct-scores/imports/"+action, func(w http.ResponseWriter, r *http.Request) {
			decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 10<<20))
			decoder.DisallowUnknownFields()
			var input students.ConductScoreImportInput
			if err := decoder.Decode(&input); err != nil || input.Rows == nil {
				writeConductScoreError(w, r, students.ErrInvalid)
				return
			}
			if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
				writeConductScoreError(w, r, students.ErrInvalid)
				return
			}
			actor, _ := auth.ActorFromContext(r.Context())
			result, err := service.ImportConductScores(r.Context(), input, action == "confirm", r.URL.Query().Get("preview_token"), requestIDFrom(r.Context()), actor.AdminID)
			if err != nil {
				writeConductScoreError(w, r, err)
				return
			}
			writeJSON(w, 200, result)
		})
	}
}
func conductScoreID(r *http.Request) (int64, error) {
	id, err := strconv.ParseInt(r.PathValue("score_id"), 10, 64)
	if err != nil || id < 1 {
		return 0, students.ErrInvalid
	}
	return id, nil
}
func writeConductScoreError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, students.ErrInvalid):
		message := "Dữ liệu điểm rèn luyện không hợp lệ. Cần metadata và mảng rows theo S9, tối đa 10 MiB và 10.000 dòng."
		if err.Error() != students.ErrInvalid.Error() {
			message = strings.TrimPrefix(err.Error(), students.ErrInvalid.Error()+": ")
		}
		writeError(w, r, 400, "validation_error", message, nil)
	case errors.Is(err, pgx.ErrNoRows):
		writeError(w, r, 404, "not_found", "Không tìm thấy sinh viên hoặc điểm rèn luyện.", nil)
	default:
		writeError(w, r, 503, "service_unavailable", "Không thể xử lý điểm rèn luyện lúc này.", nil)
	}
}
