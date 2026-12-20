package httpapi

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/activityapi"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/students"
	"github.com/jackc/pgx/v5"
)

func registerActivityRoutes(routes *http.ServeMux, service *students.Service) {
	routes.HandleFunc("GET /students/{id}/activities", func(w http.ResponseWriter, r *http.Request) {
		termID, err := optionalQueryID(r.URL.Query().Get("academic_term_id"))
		if err != nil {
			writeActivityError(w, r, err)
			return
		}
		result, err := service.StudentActivities(r.Context(), r.PathValue("id"), termID)
		if err != nil {
			writeActivityError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	routes.HandleFunc("GET /activities", func(w http.ResponseWriter, r *http.Request) {
		termID, err := optionalQueryID(r.URL.Query().Get("academic_term_id"))
		if err != nil {
			writeActivityError(w, r, err)
			return
		}
		result, err := service.Activities(r.Context(), termID)
		if err != nil {
			writeActivityError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
	routes.HandleFunc("GET /activities/{activity_id}", func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.ParseInt(r.PathValue("activity_id"), 10, 64)
		var result students.ActivityDetail
		if err == nil {
			result, err = service.Activity(r.Context(), id)
		} else {
			err = pgx.ErrNoRows
		}
		if errors.Is(err, pgx.ErrNoRows) {
			writeError(w, r, 404, "not_found", "Không tìm thấy hoạt động.", nil)
			return
		}
		if err != nil {
			writeActivityError(w, r, err)
			return
		}
		writeJSON(w, 200, result)
	})
}

const activityUnavailable = "Không lấy được dữ liệu từ hệ thống quản lý hoạt động. Thử lại sau."

func writeActivityError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, students.ErrInvalid):
		writeError(w, r, 400, "validation_error", "Học kỳ không hợp lệ.", nil)
	case errors.Is(err, pgx.ErrNoRows):
		writeError(w, r, 404, "not_found", "Không tìm thấy sinh viên.", nil)
	case errors.Is(err, activityapi.ErrUnavailable):
		writeError(w, r, 503, "activity_api_unavailable", activityUnavailable, nil)
	default:
		writeError(w, r, 503, "service_unavailable", "Không thể xử lý dữ liệu hoạt động lúc này.", nil)
	}
}
