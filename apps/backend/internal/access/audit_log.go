package access

import (
	"context"
	"encoding/json"
	"slices"
	"strings"
	"time"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5/pgtype"
)

// AuthEventTypes are the event types of admin_auth_events.
var AuthEventTypes = []string{"login_success", "login_failure", "logout", "credentials_changed", "password_changed", "password_reset", "google_login_success", "google_login_failure"}

// LogFilter selects a page of the system log (SPEC 13 §5.3); From is inclusive, To exclusive.
type LogFilter struct {
	AccountID  int16
	EventType  string
	EntityType string
	Action     string
	RequestID  string
	From, To   time.Time
	Page       int32
	PageSize   int32
}

type Pagination struct {
	Page       int32 `json:"page"`
	PageSize   int32 `json:"page_size"`
	TotalCount int64 `json:"total_count"`
}

type AuditEventPage struct {
	Items      []db.ListAuditEventsRow `json:"items"`
	Pagination Pagination              `json:"pagination"`
}

type AuthEventPage struct {
	Items      []db.ListAuthEventsRow `json:"items"`
	Pagination Pagination             `json:"pagination"`
}

type AuditEvent struct {
	ID            int64              `json:"id"`
	EntityType    string             `json:"entity_type"`
	EntityID      int64              `json:"entity_id"`
	Action        string             `json:"action"`
	BeforeData    json.RawMessage    `json:"before_data"`
	AfterData     json.RawMessage    `json:"after_data"`
	AdminID       int16              `json:"admin_id"`
	ActorUsername string             `json:"actor_username"`
	ActorFullName string             `json:"actor_full_name"`
	RequestID     pgtype.Text        `json:"request_id"`
	OccurredAt    pgtype.Timestamptz `json:"occurred_at"`
}

func (f LogFilter) validate() (offset int32, err error) {
	value := (int64(f.Page) - 1) * int64(f.PageSize)
	switch {
	case f.Page < 1 || f.PageSize < 1 || f.PageSize > 100 || value > 2147483647:
		return 0, invalid("Phân trang không hợp lệ.")
	case !f.From.IsZero() && !f.To.IsZero() && !f.From.Before(f.To):
		return 0, invalid("Khoảng thời gian không hợp lệ.")
	case f.EventType != "" && !slices.Contains(AuthEventTypes, f.EventType):
		return 0, invalid("Loại sự kiện không hợp lệ.")
	}
	return int32(value), nil
}

func timestamp(t time.Time) pgtype.Timestamptz {
	return pgtype.Timestamptz{Time: t, Valid: !t.IsZero()}
}

func (s *Service) ListAuditEvents(ctx context.Context, f LogFilter) (AuditEventPage, error) {
	page := AuditEventPage{Items: []db.ListAuditEventsRow{}, Pagination: Pagination{Page: f.Page, PageSize: f.PageSize}}
	offset, err := f.validate()
	if err != nil {
		return page, err
	}
	params := db.ListAuditEventsParams{AccountID: f.AccountID, EntityType: strings.TrimSpace(f.EntityType), Action: strings.TrimSpace(f.Action), RequestID: strings.TrimSpace(f.RequestID), OccurredFrom: timestamp(f.From), OccurredTo: timestamp(f.To), PageLimit: f.PageSize, PageOffset: offset}
	rows, err := s.q.ListAuditEvents(ctx, params)
	if err != nil {
		return page, err
	}
	total, err := s.q.CountAuditEvents(ctx, db.CountAuditEventsParams{AccountID: params.AccountID, EntityType: params.EntityType, Action: params.Action, RequestID: params.RequestID, OccurredFrom: params.OccurredFrom, OccurredTo: params.OccurredTo})
	if rows != nil {
		page.Items = rows
	}
	page.Pagination.TotalCount = total
	return page, err
}

func (s *Service) GetAuditEvent(ctx context.Context, id int64) (AuditEvent, error) {
	r, err := s.q.GetAuditEvent(ctx, id)
	if err != nil {
		return AuditEvent{}, err
	}
	return AuditEvent{r.ID, r.EntityType, r.EntityID, r.Action, r.BeforeData, r.AfterData, r.AdminID, r.ActorUsername, r.ActorFullName, r.RequestID, r.OccurredAt}, nil
}

// AuditEventKinds lists the entity types and actions present in the log, for the filters.
func (s *Service) AuditEventKinds(ctx context.Context) ([]db.AuditEventKindsRow, error) {
	rows, err := s.q.AuditEventKinds(ctx)
	if rows == nil {
		rows = []db.AuditEventKindsRow{}
	}
	return rows, err
}

func (s *Service) ListAuthEvents(ctx context.Context, f LogFilter) (AuthEventPage, error) {
	page := AuthEventPage{Items: []db.ListAuthEventsRow{}, Pagination: Pagination{Page: f.Page, PageSize: f.PageSize}}
	offset, err := f.validate()
	if err != nil {
		return page, err
	}
	params := db.ListAuthEventsParams{AccountID: f.AccountID, EventType: f.EventType, OccurredFrom: timestamp(f.From), OccurredTo: timestamp(f.To), PageLimit: f.PageSize, PageOffset: offset}
	rows, err := s.q.ListAuthEvents(ctx, params)
	if err != nil {
		return page, err
	}
	total, err := s.q.CountAuthEvents(ctx, db.CountAuthEventsParams{AccountID: params.AccountID, EventType: params.EventType, OccurredFrom: params.OccurredFrom, OccurredTo: params.OccurredTo})
	if rows != nil {
		page.Items = rows
	}
	page.Pagination.TotalCount = total
	return page, err
}
