package httpapi

import (
	"bytes"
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

func registerStudentNoteRoutes(routes *http.ServeMux, service *students.Service) {
	routes.HandleFunc("GET /students/{id}/notes", func(w http.ResponseWriter, r *http.Request) {
		page, err := queryInt32(r, "page", 1)
		size, sizeErr := queryInt32(r, "page_size", 20)
		if err != nil || sizeErr != nil {
			writeStudentNoteError(w, r, students.ErrInvalid)
			return
		}
		result, err := service.ListNotes(r.Context(), r.PathValue("id"), page, size)
		if err != nil {
			writeStudentNoteError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
	})
	routes.HandleFunc("POST /students/{id}/notes", saveStudentNoteHandler(service, true))
	routes.HandleFunc("PATCH /students/{id}/notes/{note_id}", saveStudentNoteHandler(service, false))
	routes.HandleFunc("DELETE /students/{id}/notes/{note_id}", func(w http.ResponseWriter, r *http.Request) {
		id, err := studentNoteID(r)
		if err != nil {
			writeStudentNoteError(w, r, err)
			return
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1024))
		if err != nil || len(bytes.TrimSpace(body)) != 0 {
			writeStudentNoteError(w, r, students.ErrInvalid)
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		if err = service.DeleteNote(r.Context(), r.PathValue("id"), id, requestIDFrom(r.Context()), actor.AdminID); err != nil {
			writeStudentNoteError(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
}

func saveStudentNoteHandler(service *students.Service, create bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var id int64
		var err error
		if !create {
			id, err = studentNoteID(r)
			if err != nil {
				writeStudentNoteError(w, r, err)
				return
			}
		}
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64*1024))
		decoder.DisallowUnknownFields()
		var body struct {
			Content *string `json:"content"`
		}
		if err = decoder.Decode(&body); err != nil || body.Content == nil {
			writeStudentNoteError(w, r, students.ErrInvalid)
			return
		}
		if err = decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
			writeStudentNoteError(w, r, students.ErrInvalid)
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := service.SaveNote(r.Context(), r.PathValue("id"), id, *body.Content, requestIDFrom(r.Context()), actor.AdminID)
		if err != nil {
			writeStudentNoteError(w, r, err)
			return
		}
		status := http.StatusOK
		if create {
			status = http.StatusCreated
		}
		writeJSON(w, status, result)
	}
}

func studentNoteID(r *http.Request) (int64, error) {
	id, err := strconv.ParseInt(r.PathValue("note_id"), 10, 64)
	if err != nil || id < 1 {
		return 0, students.ErrInvalid
	}
	return id, nil
}

func writeStudentNoteError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, students.ErrInvalid):
		message := "Dữ liệu ghi chú không hợp lệ. Chỉ gửi nội dung văn bản trong trường content."
		if err.Error() != students.ErrInvalid.Error() {
			message = strings.TrimPrefix(err.Error(), students.ErrInvalid.Error()+": ")
		}
		writeError(w, r, http.StatusBadRequest, "validation_error", message, nil)
	case errors.Is(err, students.ErrNoteOwner):
		writeError(w, r, http.StatusForbidden, "forbidden", "Chỉ người viết ghi chú hoặc Quản trị hệ thống được sửa, xóa ghi chú này.", nil)
	case errors.Is(err, pgx.ErrNoRows):
		writeError(w, r, http.StatusNotFound, "not_found", "Không tìm thấy sinh viên hoặc ghi chú.", nil)
	default:
		writeError(w, r, http.StatusServiceUnavailable, "service_unavailable", "Không thể xử lý ghi chú lúc này.", nil)
	}
}
