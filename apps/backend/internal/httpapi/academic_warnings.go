package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/academicwarning"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/jackc/pgx/v5"
)

func registerAcademicWarningRoutes(mux *http.ServeMux, options AuthOptions) {
	if options.Service == nil || options.AcademicWarningService == nil {
		return
	}
	service := options.AcademicWarningService
	routes := http.NewServeMux()
	routes.HandleFunc("GET /academic-warnings/criteria-types", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, academicwarning.CriterionTypes)
	})
	routes.HandleFunc("GET /academic-warnings/criteria-sets", func(w http.ResponseWriter, r *http.Request) {
		result, err := service.ListCriteriaSets(r.Context())
		writeAcademicWarning(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("POST /academic-warnings/criteria-sets", func(w http.ResponseWriter, r *http.Request) {
		var body academicwarning.CriteriaSetInput
		if !readAcademicWarningBody(w, r, &body) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := service.SaveCriteriaSet(r.Context(), 0, body, requestIDFrom(r.Context()), actor.AdminID)
		writeAcademicWarning(w, r, http.StatusCreated, result, err)
	})
	routes.HandleFunc("GET /academic-warnings/criteria-sets/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, ok := academicWarningID(w, r)
		if !ok {
			return
		}
		result, err := service.GetCriteriaSet(r.Context(), id)
		writeAcademicWarning(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("PUT /academic-warnings/criteria-sets/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, ok := academicWarningID(w, r)
		if !ok {
			return
		}
		var body academicwarning.CriteriaSetInput
		if !readAcademicWarningBody(w, r, &body) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := service.SaveCriteriaSet(r.Context(), id, body, requestIDFrom(r.Context()), actor.AdminID)
		writeAcademicWarning(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("DELETE /academic-warnings/criteria-sets/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, ok := academicWarningID(w, r)
		if !ok || !emptyAcademicWarningBody(w, r) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		if err := service.DeleteCriteriaSet(r.Context(), id, requestIDFrom(r.Context()), actor.AdminID); err != nil {
			writeAcademicWarning(w, r, 0, nil, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	routes.HandleFunc("POST /academic-warnings/criteria-sets/{id}/make-default", func(w http.ResponseWriter, r *http.Request) {
		id, ok := academicWarningID(w, r)
		if !ok || !emptyAcademicWarningBody(w, r) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := service.MakeDefault(r.Context(), id, requestIDFrom(r.Context()), actor.AdminID)
		writeAcademicWarning(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("GET /academic-warnings/runs", func(w http.ResponseWriter, r *http.Request) {
		termID, err := queryInt64(r, "academic_term_id")
		if err != nil {
			writeAcademicWarning(w, r, 0, nil, academicwarning.ErrInvalid)
			return
		}
		result, err := service.ListRuns(r.Context(), termID)
		writeAcademicWarning(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("GET /academic-warnings/run-preview", func(w http.ResponseWriter, r *http.Request) {
		termID, err := queryInt64(r, "academic_term_id")
		cohorts, cohortErr := academicWarningIDs(r, "cohort_ids")
		classes, classErr := academicWarningIDs(r, "student_class_ids")
		sourceID, sourceErr := queryInt64(r, "copy_source_term_id")
		if err != nil || cohortErr != nil || classErr != nil || sourceErr != nil {
			writeAcademicWarning(w, r, 0, nil, academicwarning.ErrInvalid)
			return
		}
		result, err := service.PreviewRun(r.Context(), termID, academicwarning.RunScope{CohortIDs: cohorts, StudentClassIDs: classes}, sourceID)
		writeAcademicWarning(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("POST /academic-warnings/runs", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			AcademicTermID int64 `json:"academic_term_id"`
			CriteriaSetID  int64 `json:"criteria_set_id"`
			academicwarning.RunScope
			academicwarning.CopyRequest
		}
		if !readAcademicWarningBody(w, r, &body) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := service.CreateRun(r.Context(), body.AcademicTermID, body.CriteriaSetID, body.RunScope, body.CopyRequest, requestIDFrom(r.Context()), actor.AdminID)
		writeAcademicWarning(w, r, http.StatusCreated, result, err)
	})
	routes.HandleFunc("GET /academic-warnings/assessments", func(w http.ResponseWriter, r *http.Request) {
		termID, err := queryInt64(r, "academic_term_id")
		page, pageErr := queryInt32(r, "page", 1)
		size, sizeErr := queryInt32(r, "page_size", 20)
		if err != nil || pageErr != nil || sizeErr != nil {
			writeAcademicWarning(w, r, 0, nil, academicwarning.ErrInvalid)
			return
		}
		query := r.URL.Query()
		result, err := service.ListResults(r.Context(), termID, academicwarning.ResultFilter{Level: query.Get("level"), ReviewStatus: query.Get("review_status"), Criterion: query.Get("criterion"), ClassCode: query.Get("class_code"), Search: query.Get("search"), Page: page, PageSize: size})
		writeAcademicWarning(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("PATCH /academic-warnings/assessments/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, ok := academicWarningID(w, r)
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
		writeAcademicWarning(w, r, http.StatusOK, result, err)
	})
	mux.Handle("/academic-warnings/", requireAuth(options.Service, routes))
}

func academicWarningID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	return warningID(w, r, writeAcademicWarning)
}

// warningID reads the record ID of either kind of warning and refuses a bad one through write.
func warningID(w http.ResponseWriter, r *http.Request, write func(http.ResponseWriter, *http.Request, int, any, error)) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id < 1 {
		write(w, r, 0, nil, academicwarning.ErrInvalid)
		return 0, false
	}
	return id, true
}

// academicWarningIDs reads a comma-separated list of IDs; a missing parameter is an empty list.
func academicWarningIDs(r *http.Request, name string) ([]int64, error) {
	ids := []int64{}
	for _, part := range strings.Split(r.URL.Query().Get(name), ",") {
		if part = strings.TrimSpace(part); part == "" {
			continue
		}
		id, err := strconv.ParseInt(part, 10, 64)
		if err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, nil
}

func readAcademicWarningBody(w http.ResponseWriter, r *http.Request, v any) bool {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64*1024))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(v); err != nil {
		writeError(w, r, http.StatusBadRequest, "invalid_payload", "JSON không hợp lệ hoặc có trường không được hỗ trợ.", nil)
		return false
	}
	if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
		writeError(w, r, http.StatusBadRequest, "invalid_payload", "Chỉ chấp nhận một đối tượng JSON.", nil)
		return false
	}
	return true
}

func emptyAcademicWarningBody(w http.ResponseWriter, r *http.Request) bool {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1024))
	if err != nil || len(bytes.TrimSpace(body)) != 0 {
		writeError(w, r, http.StatusBadRequest, "invalid_payload", "Yêu cầu này không nhận nội dung.", nil)
		return false
	}
	return true
}

func writeAcademicWarning(w http.ResponseWriter, r *http.Request, status int, result any, err error) {
	writeWarning(w, r, "cảnh báo học tập", status, result, err)
}

// writeWarning answers for either kind of warning; subject names it in the Vietnamese messages.
func writeWarning(w http.ResponseWriter, r *http.Request, subject string, status int, result any, err error) {
	message := func(base error) string {
		if err.Error() == base.Error() {
			return "Dữ liệu " + subject + " không hợp lệ."
		}
		return strings.TrimPrefix(err.Error(), base.Error()+": ")
	}
	switch {
	case err == nil:
		writeJSON(w, status, result)
	case errors.Is(err, academicwarning.ErrInvalid):
		writeError(w, r, http.StatusBadRequest, "validation_error", message(academicwarning.ErrInvalid), nil)
	case errors.Is(err, academicwarning.ErrConflict):
		writeError(w, r, http.StatusConflict, "conflict", message(academicwarning.ErrConflict), nil)
	case errors.Is(err, pgx.ErrNoRows):
		writeError(w, r, http.StatusNotFound, "not_found", "Không tìm thấy dữ liệu "+subject+".", nil)
	default:
		writeError(w, r, http.StatusServiceUnavailable, "service_unavailable", "Không thể xử lý "+subject+" lúc này.", nil)
	}
}
