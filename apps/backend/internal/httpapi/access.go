package httpapi

import (
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/access"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

func registerAccessRoutes(mux *http.ServeMux, options AuthOptions) {
	if options.Service == nil || options.AccessService == nil {
		return
	}
	service := options.AccessService
	mux.Handle("GET /auth/me/assignments", requireAuth(options.Service, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := service.ListAssignments(r.Context(), access.AssignmentFilter{AccountID: actor.AdminID})
		writeAccess(w, r, http.StatusOK, result, err)
	})))

	routes := http.NewServeMux()
	routes.HandleFunc("GET /access/roles", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, access.Roles())
	})
	routes.HandleFunc("GET /access/accounts", func(w http.ResponseWriter, r *http.Request) {
		query := r.URL.Query()
		filter := access.AccountFilter{Search: query.Get("q"), Role: query.Get("role")}
		if raw := query.Get("active"); raw != "" {
			value, err := strconv.ParseBool(raw)
			if err != nil {
				writeAccess(w, r, 0, nil, access.ErrInvalid)
				return
			}
			filter.IsActive = pgtype.Bool{Bool: value, Valid: true}
		}
		result, err := service.ListAccounts(r.Context(), filter)
		writeAccess(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("POST /access/accounts", func(w http.ResponseWriter, r *http.Request) {
		var body access.AccountInput
		if !readAcademicWarningBody(w, r, &body) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := service.CreateAccount(r.Context(), body, requestIDFrom(r.Context()), actor.AdminID)
		writeAccess(w, r, http.StatusCreated, result, err)
	})
	routes.HandleFunc("GET /access/accounts/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, ok := accountID(w, r)
		if !ok {
			return
		}
		result, err := service.GetAccount(r.Context(), id)
		writeAccess(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("PATCH /access/accounts/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, ok := accountID(w, r)
		if !ok {
			return
		}
		var body access.AccountUpdate
		if !readAcademicWarningBody(w, r, &body) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := service.UpdateAccount(r.Context(), id, body, requestIDFrom(r.Context()), actor.AdminID)
		writeAccess(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("POST /access/accounts/{id}/reset-password", func(w http.ResponseWriter, r *http.Request) {
		id, ok := accountID(w, r)
		if !ok {
			return
		}
		var body struct {
			Password string `json:"password"`
		}
		if !readAcademicWarningBody(w, r, &body) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		if err := service.ResetPassword(r.Context(), id, body.Password, requestIDFrom(r.Context()), actor.AdminID); err != nil {
			writeAccess(w, r, 0, nil, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	routes.HandleFunc("GET /access/accounts/{id}/history", func(w http.ResponseWriter, r *http.Request) {
		id, ok := accountID(w, r)
		if !ok {
			return
		}
		result, err := service.AccountHistory(r.Context(), id)
		writeAccess(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("GET /access/advisor-assignments", func(w http.ResponseWriter, r *http.Request) {
		query := r.URL.Query()
		yearID, yearErr := optionalInt64(query.Get("academic_year_id"))
		classID, classErr := optionalInt64(query.Get("student_class_id"))
		accountValue, accountErr := optionalInt64(query.Get("account_id"))
		if yearErr != nil || classErr != nil || accountErr != nil || accountValue > 32767 {
			writeAccess(w, r, 0, nil, access.ErrInvalid)
			return
		}
		result, err := service.ListAssignments(r.Context(), access.AssignmentFilter{AcademicYearID: yearID, StudentClassID: classID, AccountID: int16(accountValue)})
		writeAccess(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("POST /access/advisor-assignments", func(w http.ResponseWriter, r *http.Request) {
		var body access.AssignmentInput
		if !readAcademicWarningBody(w, r, &body) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := service.CreateAssignments(r.Context(), body, requestIDFrom(r.Context()), actor.AdminID)
		writeAccess(w, r, http.StatusCreated, result, err)
	})
	routes.HandleFunc("POST /access/advisor-assignments/copy", func(w http.ResponseWriter, r *http.Request) {
		var body access.CopyInput
		if !readAcademicWarningBody(w, r, &body) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		result, err := service.CopyAssignments(r.Context(), body, requestIDFrom(r.Context()), actor.AdminID)
		writeAccess(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("DELETE /access/advisor-assignments/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
		if err != nil || id < 1 {
			writeAccess(w, r, 0, nil, access.ErrInvalid)
			return
		}
		if !emptyAcademicWarningBody(w, r) {
			return
		}
		actor, _ := auth.ActorFromContext(r.Context())
		if err := service.DeleteAssignment(r.Context(), id, requestIDFrom(r.Context()), actor.AdminID); err != nil {
			writeAccess(w, r, 0, nil, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	routes.HandleFunc("GET /access/audit-events", func(w http.ResponseWriter, r *http.Request) {
		filter, ok := logFilter(w, r)
		if !ok {
			return
		}
		query := r.URL.Query()
		filter.EntityType, filter.Action, filter.RequestID = query.Get("entity_type"), query.Get("action"), query.Get("request_id")
		result, err := service.ListAuditEvents(r.Context(), filter)
		writeAccess(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("GET /access/audit-events/kinds", func(w http.ResponseWriter, r *http.Request) {
		result, err := service.AuditEventKinds(r.Context())
		writeAccess(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("GET /access/audit-events/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
		if err != nil || id < 1 {
			writeAccess(w, r, 0, nil, access.ErrInvalid)
			return
		}
		result, err := service.GetAuditEvent(r.Context(), id)
		writeAccess(w, r, http.StatusOK, result, err)
	})
	routes.HandleFunc("GET /access/auth-events", func(w http.ResponseWriter, r *http.Request) {
		filter, ok := logFilter(w, r)
		if !ok {
			return
		}
		filter.EventType = r.URL.Query().Get("event_type")
		result, err := service.ListAuthEvents(r.Context(), filter)
		writeAccess(w, r, http.StatusOK, result, err)
	})
	mux.Handle("/access/", requireAuth(options.Service, routes))
}

// logFilter reads the paging, account and RFC 3339 time range shared by both system logs.
func logFilter(w http.ResponseWriter, r *http.Request) (access.LogFilter, bool) {
	query := r.URL.Query()
	page, pageErr := queryInt32(r, "page", 1)
	size, sizeErr := queryInt32(r, "page_size", 20)
	accountValue, accountErr := optionalInt64(query.Get("account_id"))
	filter := access.LogFilter{AccountID: int16(accountValue), Page: page, PageSize: size}
	var fromErr, toErr error
	if raw := query.Get("from"); raw != "" {
		filter.From, fromErr = time.Parse(time.RFC3339, raw)
	}
	if raw := query.Get("to"); raw != "" {
		filter.To, toErr = time.Parse(time.RFC3339, raw)
	}
	if pageErr != nil || sizeErr != nil || accountErr != nil || accountValue > 32767 || fromErr != nil || toErr != nil {
		writeAccess(w, r, 0, nil, access.ErrInvalid)
		return filter, false
	}
	return filter, true
}

func accountID(w http.ResponseWriter, r *http.Request) (int16, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 16)
	if err != nil || id < 1 {
		writeAccess(w, r, 0, nil, access.ErrInvalid)
		return 0, false
	}
	return int16(id), true
}

func optionalInt64(raw string) (int64, error) {
	if raw == "" {
		return 0, nil
	}
	value, err := strconv.ParseInt(raw, 10, 64)
	if err == nil && value < 1 {
		err = access.ErrInvalid
	}
	return value, err
}

func writeAccess(w http.ResponseWriter, r *http.Request, status int, result any, err error) {
	message := func(base error) string {
		if err.Error() == base.Error() {
			return "Dữ liệu tài khoản không hợp lệ."
		}
		return strings.TrimPrefix(err.Error(), base.Error()+": ")
	}
	switch {
	case err == nil:
		writeJSON(w, status, result)
	case errors.Is(err, access.ErrInvalid):
		writeError(w, r, http.StatusBadRequest, "validation_error", message(access.ErrInvalid), nil)
	case errors.Is(err, access.ErrConflict):
		writeError(w, r, http.StatusConflict, "conflict", message(access.ErrConflict), nil)
	case errors.Is(err, pgx.ErrNoRows):
		writeError(w, r, http.StatusNotFound, "not_found", "Không tìm thấy tài khoản hoặc phân công.", nil)
	default:
		writeError(w, r, http.StatusServiceUnavailable, "service_unavailable", "Không thể xử lý tài khoản lúc này.", nil)
	}
}
