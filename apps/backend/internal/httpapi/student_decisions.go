package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

func registerStudentDecisionRoutes(routes *http.ServeMux, service *students.Service) {
	list := func(w http.ResponseWriter, r *http.Request) {
		page, size, err := decisionPageQuery(r)
		if err != nil {
			writeDecisionError(w, r, err)
			return
		}
		query := r.URL.Query()
		code := query.Get("student_id")
		if r.PathValue("id") != "" {
			code = r.PathValue("id")
		}
		params := db.ListStudentDecisionsParams{StudentCode: code, Search: query.Get("search"), YearStudy: query.Get("year_study"), TermID: query.Get("term_id"), PageLimit: size}
		if v := query.Get("decision_type_id"); v != "" {
			n, e := strconv.ParseInt(v, 10, 32)
			if e != nil {
				writeDecisionError(w, r, students.ErrInvalid)
				return
			}
			params.DecisionTypeID = pgtype.Int4{Int32: int32(n), Valid: true}
		}
		for _, bound := range []struct {
			name string
			into *pgtype.Date
		}{{"sign_from", &params.SignFrom}, {"sign_to", &params.SignTo}} {
			if !query.Has(bound.name) {
				continue
			}
			day, e := time.Parse(time.DateOnly, query.Get(bound.name))
			if e != nil {
				writeDecisionError(w, r, students.ErrInvalid)
				return
			}
			*bound.into = pgtype.Date{Time: day, Valid: true}
		}
		if values, ok := query["is_academic_warning"]; ok {
			if len(values) != 1 || (values[0] != "true" && values[0] != "false") {
				writeDecisionError(w, r, students.ErrInvalid)
				return
			}
			params.IsAcademicWarning = pgtype.Bool{Bool: values[0] == "true", Valid: true}
		}
		result, err := service.ListDecisions(r.Context(), params, page)
		if err != nil {
			writeDecisionError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	}
	routes.HandleFunc("GET /student-decisions", list)
	routes.HandleFunc("GET /students/{id}/decisions", list)
	routes.HandleFunc("GET /student-decisions/{decision_id}", func(w http.ResponseWriter, r *http.Request) {
		id, err := decisionID(r)
		if err != nil {
			writeDecisionError(w, r, err)
			return
		}
		result, err := service.GetDecision(r.Context(), id)
		if err != nil {
			writeDecisionError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	routes.HandleFunc("GET /student-decisions/{decision_id}/history", func(w http.ResponseWriter, r *http.Request) {
		id, err := decisionID(r)
		if err != nil {
			writeDecisionError(w, r, err)
			return
		}
		page, size, err := decisionPageQuery(r)
		if err != nil {
			writeDecisionError(w, r, err)
			return
		}
		result, err := service.DecisionHistory(r.Context(), id, page, size)
		if err != nil {
			writeDecisionError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	for _, action := range []string{"preview", "confirm"} {
		routes.HandleFunc("POST /student-decisions/imports/"+action, func(w http.ResponseWriter, r *http.Request) {
			decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 10<<20))
			var rows []json.RawMessage
			if err := decoder.Decode(&rows); err != nil || rows == nil {
				writeDecisionError(w, r, students.ErrInvalid)
				return
			}
			if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
				writeDecisionError(w, r, students.ErrInvalid)
				return
			}
			actor, _ := auth.ActorFromContext(r.Context())
			result, err := service.ImportDecisions(r.Context(), rows, action == "confirm", r.URL.Query().Get("preview_token"), requestIDFrom(r.Context()), actor.AdminID)
			if err != nil {
				writeDecisionError(w, r, err)
				return
			}
			writeJSON(w, 200, result)
		})
	}
}
func decisionID(r *http.Request) (int64, error) {
	id, err := strconv.ParseInt(r.PathValue("decision_id"), 10, 64)
	if err != nil || id < 1 {
		return 0, students.ErrInvalid
	}
	return id, nil
}
func decisionPageQuery(r *http.Request) (int32, int32, error) {
	page, err := queryInt32(r, "page", 1)
	size, err2 := queryInt32(r, "page_size", 20)
	if err != nil || err2 != nil || page < 1 || size < 1 || size > 100 || int64(page-1)*int64(size) > 2147483647 {
		return 0, 0, students.ErrInvalid
	}
	return page, size, nil
}
func writeDecisionError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, students.ErrInvalid):
		message := "Dữ liệu quyết định không hợp lệ. Cần mảng JSON theo S7, tối đa 10 MiB và 10.000 dòng."
		if err.Error() != students.ErrInvalid.Error() {
			message = strings.TrimPrefix(err.Error(), students.ErrInvalid.Error()+": ")
		}
		writeError(w, r, 400, "validation_error", message, nil)
	case errors.Is(err, pgx.ErrNoRows):
		writeError(w, r, 404, "not_found", "Không tìm thấy sinh viên hoặc quyết định.", nil)
	default:
		writeError(w, r, 503, "service_unavailable", "Không thể xử lý quyết định lúc này.", nil)
	}
}
