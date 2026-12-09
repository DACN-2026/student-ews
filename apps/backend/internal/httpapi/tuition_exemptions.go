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

func registerTuitionExemptionRoutes(routes *http.ServeMux, service *students.Service) {
	list := func(w http.ResponseWriter, r *http.Request) {
		page, size, err := decisionPageQuery(r)
		if err != nil {
			writeTuitionExemptionError(w, r, err)
			return
		}
		query := r.URL.Query()
		code := query.Get("student_id")
		if r.PathValue("id") != "" {
			code = r.PathValue("id")
		}
		params := db.ListTuitionExemptionsParams{StudentCode: code, Search: query.Get("search"), YearStudy: query.Get("year_study"), TermID: query.Get("term_id"), PageLimit: size}
		params.FeeObjectDicID = query.Get("fee_object_dic_id")
		result, err := service.ListTuitionExemptions(r.Context(), params, page)
		if err != nil {
			writeTuitionExemptionError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	}
	routes.HandleFunc("GET /tuition-exemptions/categories", func(w http.ResponseWriter, r *http.Request) {
		result, err := service.TuitionExemptionCategories(r.Context())
		if err != nil {
			writeTuitionExemptionError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	routes.HandleFunc("GET /tuition-exemptions", list)
	routes.HandleFunc("GET /students/{id}/tuition-exemptions", list)
	routes.HandleFunc("GET /tuition-exemptions/{exemption_id}", func(w http.ResponseWriter, r *http.Request) {
		id, err := exemptionID(r)
		if err != nil {
			writeTuitionExemptionError(w, r, err)
			return
		}
		result, err := service.GetTuitionExemption(r.Context(), id)
		if err != nil {
			writeTuitionExemptionError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	routes.HandleFunc("GET /tuition-exemptions/{exemption_id}/history", func(w http.ResponseWriter, r *http.Request) {
		id, err := exemptionID(r)
		if err != nil {
			writeTuitionExemptionError(w, r, err)
			return
		}
		page, size, err := decisionPageQuery(r)
		if err != nil {
			writeTuitionExemptionError(w, r, err)
			return
		}
		result, err := service.TuitionExemptionHistory(r.Context(), id, page, size)
		if err != nil {
			writeTuitionExemptionError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	for _, action := range []string{"preview", "confirm"} {
		routes.HandleFunc("POST /tuition-exemptions/imports/"+action, func(w http.ResponseWriter, r *http.Request) {
			decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 10<<20))
			var rows []json.RawMessage
			if err := decoder.Decode(&rows); err != nil || rows == nil {
				writeTuitionExemptionError(w, r, students.ErrInvalid)
				return
			}
			if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
				writeTuitionExemptionError(w, r, students.ErrInvalid)
				return
			}
			actor, _ := auth.ActorFromContext(r.Context())
			result, err := service.ImportTuitionExemptions(r.Context(), rows, action == "confirm", r.URL.Query().Get("preview_token"), requestIDFrom(r.Context()), actor.AdminID)
			if err != nil {
				writeTuitionExemptionError(w, r, err)
				return
			}
			writeJSON(w, 200, result)
		})
	}
}
func exemptionID(r *http.Request) (int64, error) {
	id, err := strconv.ParseInt(r.PathValue("exemption_id"), 10, 64)
	if err != nil || id < 1 {
		return 0, students.ErrInvalid
	}
	return id, nil
}
func writeTuitionExemptionError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, students.ErrInvalid):
		message := "Dữ liệu miễn giảm học phí không hợp lệ. Cần mảng JSON theo S8, tối đa 10 MiB và 10.000 dòng."
		if err.Error() != students.ErrInvalid.Error() {
			message = strings.TrimPrefix(err.Error(), students.ErrInvalid.Error()+": ")
		}
		writeError(w, r, 400, "validation_error", message, nil)
	case errors.Is(err, pgx.ErrNoRows):
		writeError(w, r, 404, "not_found", "Không tìm thấy sinh viên hoặc miễn giảm học phí.", nil)
	default:
		writeError(w, r, 503, "service_unavailable", "Không thể xử lý miễn giảm học phí lúc này.", nil)
	}
}
