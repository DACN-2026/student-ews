package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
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
	for _, action := range []string{"preview", "confirm"} {
		routes.HandleFunc("POST /activities/imports/"+action, func(w http.ResponseWriter, r *http.Request) {
			// The School's lists carry more fields than are read, so unknown ones are allowed.
			decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 10<<20))
			var input students.ActivityImportInput
			// A list left out is refused: the import would wipe what is stored of it.
			if err := decoder.Decode(&input); err != nil || input.Activities == nil || input.Participations == nil || input.Evidence == nil {
				writeActivityError(w, r, students.ErrInvalid)
				return
			}
			if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
				writeActivityError(w, r, students.ErrInvalid)
				return
			}
			actor, _ := auth.ActorFromContext(r.Context())
			result, err := service.ImportActivities(r.Context(), input, action == "confirm", requestIDFrom(r.Context()), actor.AdminID)
			if err != nil {
				writeActivityError(w, r, err)
				return
			}
			writeJSON(w, 200, result)
		})
	}
}

func writeActivityError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, students.ErrInvalid):
		message := "Dữ liệu hoạt động không hợp lệ. Cần đủ ba danh sách activities, participations và evidence, tối đa 10 MiB."
		if err.Error() != students.ErrInvalid.Error() {
			message = strings.TrimPrefix(err.Error(), students.ErrInvalid.Error()+": ")
		}
		writeError(w, r, 400, "validation_error", message, nil)
	case errors.Is(err, pgx.ErrNoRows):
		writeError(w, r, 404, "not_found", "Không tìm thấy sinh viên.", nil)
	default:
		writeError(w, r, 503, "service_unavailable", "Không thể xử lý dữ liệu hoạt động lúc này.", nil)
	}
}
