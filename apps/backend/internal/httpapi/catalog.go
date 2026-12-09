package httpapi

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/catalog"
)

func registerCatalogRoutes(mux *http.ServeMux, options AuthOptions) {
	if options.Service == nil || options.CatalogService == nil {
		return
	}
	catalogMux := http.NewServeMux()
	catalogMux.HandleFunc("GET /academic-terms/current", currentAcademicTermHandler(options.CatalogService))
	catalogMux.HandleFunc("POST /academic-terms/{id}/make-current", setCurrentAcademicTermHandler(options.CatalogService))
	catalogMux.HandleFunc("POST /{resource}/imports/preview", catalogImportHandler(options.CatalogService, false))
	catalogMux.HandleFunc("POST /{resource}/imports/confirm", catalogImportHandler(options.CatalogService, true))
	catalogMux.HandleFunc("GET /{resource}/{id}/history", catalogHistoryHandler(options.CatalogService))
	catalogMux.HandleFunc("GET /{resource}/{id}", getCatalogRecordHandler(options.CatalogService))
	catalogMux.HandleFunc("PATCH /{resource}/{id}", updateCatalogRecordHandler(options.CatalogService))
	catalogMux.HandleFunc("GET /{resource}", listCatalogRecordsHandler(options.CatalogService))
	catalogMux.HandleFunc("POST /{resource}", createCatalogRecordHandler(options.CatalogService))
	mux.Handle("/catalog/", requireAuth(options.Service, http.StripPrefix("/catalog", catalogMux)))
}

func catalogImportHandler(service *catalog.Service, confirm bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
		var rows []json.RawMessage
		if err := decoder.Decode(&rows); err != nil || rows == nil {
			writeCatalogValidationError(w, r, "body", "File phải là một mảng JSON tối đa 1 MiB.")
			return
		}
		if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
			writeCatalogValidationError(w, r, "body", "File chỉ được có một mảng JSON.")
			return
		}
		actor, ok := auth.ActorFromContext(r.Context())
		if !ok {
			writeError(w, r, http.StatusUnauthorized, "unauthenticated", "Vui lòng đăng nhập.", nil)
			return
		}
		result, err := service.Import(r.Context(), r.PathValue("resource"), rows, confirm, requestIDFrom(r.Context()), actor.AdminID)
		if err != nil {
			writeCatalogError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
	}
}

func listCatalogRecordsHandler(service *catalog.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		page, err := queryInt32(r, "page", 1)
		if err != nil || page < 1 {
			writeCatalogValidationError(w, r, "page", "Trang phải là số nguyên dương.")
			return
		}
		pageSize, err := queryInt32(r, "page_size", 20)
		if err != nil || pageSize < 1 || pageSize > 100 {
			writeCatalogValidationError(w, r, "page_size", "Kích thước trang phải từ 1 đến 100.")
			return
		}
		parentID, err := queryInt64(r, "parent_id")
		if err != nil || parentID < 0 {
			writeCatalogValidationError(w, r, "parent_id", "Mã quan hệ phải là số nguyên dương.")
			return
		}
		if len(r.URL.Query()["parent_id"]) > 0 && parentID == 0 {
			writeCatalogValidationError(w, r, "parent_id", "Mã quan hệ phải là số nguyên dương.")
			return
		}
		if len(r.URL.Query()["parent_id"]) > 0 && !catalog.ParentFilterAllowed(r.PathValue("resource")) {
			writeCatalogValidationError(w, r, "parent_id", "Danh mục này không có danh mục cha.")
			return
		}
		result, err := service.List(r.Context(), r.PathValue("resource"), catalog.ListParams{
			Page: page, PageSize: pageSize, Code: r.URL.Query().Get("code"), Name: r.URL.Query().Get("name"), ParentID: parentID,
			Assigned: r.URL.Query().Get("assigned") == "1",
		})
		writeCatalogResult(w, r, result, err)
	}
}

func getCatalogRecordHandler(service *catalog.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := pathID(r)
		if err != nil {
			writeCatalogValidationError(w, r, "id", "Mã danh mục không hợp lệ.")
			return
		}
		result, err := service.Get(r.Context(), r.PathValue("resource"), id)
		writeCatalogRawResult(w, r, result, err)
	}
}

func createCatalogRecordHandler(service *catalog.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		fields, err := readCatalogMutation(w, r)
		if err != nil {
			writeCatalogMutationError(w, r, err)
			return
		}
		actor, ok := auth.ActorFromContext(r.Context())
		if !ok {
			writeError(w, r, http.StatusUnauthorized, "unauthenticated", "Vui lòng đăng nhập.", nil)
			return
		}
		result, err := service.Create(r.Context(), r.PathValue("resource"), fields, requestIDFrom(r.Context()), actor.AdminID)
		if err != nil {
			writeCatalogError(w, r, err)
			return
		}
		writeRawJSON(w, http.StatusCreated, result)
	}
}

func updateCatalogRecordHandler(service *catalog.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := pathID(r)
		if err != nil {
			writeCatalogValidationError(w, r, "id", "Mã danh mục không hợp lệ.")
			return
		}
		fields, err := readCatalogMutation(w, r)
		if err != nil {
			writeCatalogMutationError(w, r, err)
			return
		}
		if len(fields) == 0 {
			writeCatalogValidationError(w, r, "body", "Cần cung cấp ít nhất một trường để sửa.")
			return
		}
		actor, ok := auth.ActorFromContext(r.Context())
		if !ok {
			writeError(w, r, http.StatusUnauthorized, "unauthenticated", "Vui lòng đăng nhập.", nil)
			return
		}
		result, err := service.Update(r.Context(), r.PathValue("resource"), id, fields, requestIDFrom(r.Context()), actor.AdminID)
		writeCatalogRawResult(w, r, result, err)
	}
}

func catalogHistoryHandler(service *catalog.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := pathID(r)
		if err != nil {
			writeCatalogValidationError(w, r, "id", "Mã danh mục không hợp lệ.")
			return
		}
		page, err := queryInt32(r, "page", 1)
		if err != nil || page < 1 {
			writeCatalogValidationError(w, r, "page", "Trang phải là số nguyên dương.")
			return
		}
		pageSize, err := queryInt32(r, "page_size", 20)
		if err != nil || pageSize < 1 || pageSize > 100 {
			writeCatalogValidationError(w, r, "page_size", "Kích thước trang phải từ 1 đến 100.")
			return
		}
		result, err := service.History(r.Context(), r.PathValue("resource"), id, page, pageSize)
		writeCatalogResult(w, r, result, err)
	}
}

func currentAcademicTermHandler(service *catalog.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		item, exists, err := service.CurrentTerm(r.Context())
		if err != nil {
			writeCatalogError(w, r, err)
			return
		}
		if !exists {
			item = json.RawMessage("null")
		}
		writeJSON(w, http.StatusOK, map[string]json.RawMessage{"item": item})
	}
}

func setCurrentAcademicTermHandler(service *catalog.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, err := pathID(r)
		if err != nil {
			writeCatalogValidationError(w, r, "id", "Mã học kỳ không hợp lệ.")
			return
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 16*1024))
		if err != nil || len(bytes.TrimSpace(body)) != 0 {
			writeCatalogValidationError(w, r, "body", "Thao tác này không nhận nội dung JSON.")
			return
		}
		actor, ok := auth.ActorFromContext(r.Context())
		if !ok {
			writeError(w, r, http.StatusUnauthorized, "unauthenticated", "Vui lòng đăng nhập.", nil)
			return
		}
		result, err := service.SetCurrentTerm(r.Context(), id, requestIDFrom(r.Context()), actor.AdminID)
		writeCatalogRawResult(w, r, result, err)
	}
}

func readCatalogMutation(w http.ResponseWriter, r *http.Request) (map[string]json.RawMessage, error) {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16*1024))
	var body map[string]json.RawMessage
	if err := decoder.Decode(&body); err != nil {
		return nil, validationBodyError("body", "Nội dung JSON không hợp lệ.")
	}
	if body == nil {
		return nil, validationBodyError("body", "Nội dung phải là một object JSON.")
	}
	if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
		return nil, validationBodyError("body", "Nội dung JSON chỉ được có một object.")
	}
	return body, nil
}

type requestValidationError struct{ field, message string }

func (e *requestValidationError) Error() string { return e.message }

func validationBodyError(field, message string) error {
	return &requestValidationError{field: field, message: message}
}

func writeCatalogMutationError(w http.ResponseWriter, r *http.Request, err error) {
	var validation *requestValidationError
	if errors.As(err, &validation) {
		writeCatalogValidationError(w, r, validation.field, validation.message)
		return
	}
	writeCatalogError(w, r, err)
}

func writeCatalogResult(w http.ResponseWriter, r *http.Request, result any, err error) {
	if err != nil {
		writeCatalogError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}

func writeCatalogRawResult(w http.ResponseWriter, r *http.Request, result json.RawMessage, err error) {
	if err != nil {
		writeCatalogError(w, r, err)
		return
	}
	writeRawJSON(w, http.StatusOK, result)
}

func writeCatalogError(w http.ResponseWriter, r *http.Request, err error) {
	var validation *catalog.ValidationError
	if errors.As(err, &validation) {
		details := make([]fieldError, 0, len(validation.Fields))
		for _, item := range validation.Fields {
			details = append(details, fieldError{Field: item.Field, Message: item.Message})
		}
		writeError(w, r, http.StatusBadRequest, "validation_error", "Dữ liệu danh mục không hợp lệ.", details)
		return
	}
	switch {
	case errors.Is(err, catalog.ErrBadResource), errors.Is(err, catalog.ErrNotFound):
		writeError(w, r, http.StatusNotFound, "not_found", "Không tìm thấy danh mục.", nil)
	case errors.Is(err, catalog.ErrConflict):
		writeError(w, r, http.StatusConflict, "catalog_conflict", "Mã hoặc quan hệ danh mục đã tồn tại hoặc không hợp lệ.", nil)
	default:
		writeError(w, r, http.StatusServiceUnavailable, "service_unavailable", "Dịch vụ chưa sẵn sàng.", nil)
	}
}

func writeCatalogValidationError(w http.ResponseWriter, r *http.Request, field, message string) {
	writeError(w, r, http.StatusBadRequest, "validation_error", "Dữ liệu danh mục không hợp lệ.", []fieldError{{Field: field, Message: message}})
}

func pathID(r *http.Request) (int64, error) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id < 1 {
		return 0, errors.New("invalid id")
	}
	return id, nil
}

func queryInt32(r *http.Request, name string, fallback int32) (int32, error) {
	raw := r.URL.Query().Get(name)
	if raw == "" {
		return fallback, nil
	}
	value, err := strconv.ParseInt(raw, 10, 32)
	return int32(value), err
}

func queryInt64(r *http.Request, name string) (int64, error) {
	raw := r.URL.Query().Get(name)
	if raw == "" {
		return 0, nil
	}
	value, err := strconv.ParseInt(raw, 10, 64)
	return value, err
}

func writeRawJSON(w http.ResponseWriter, status int, data json.RawMessage) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_, _ = w.Write(data)
}
