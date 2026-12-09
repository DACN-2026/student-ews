package access

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
)

func TestSystemLog(t *testing.T) {
	ctx := context.Background()
	pool := accessTestPool(t)
	s := NewService(pool)
	authService, err := auth.NewService(pool)
	if err != nil {
		t.Fatal(err)
	}
	created, err := s.CreateAccount(ctx, AccountInput{Username: "bcn01", FullName: "Trần Thị B", Roles: []string{"FACULTY_BOARD"}, Password: "temporary-pass-1"}, "log-1", 1)
	if err != nil {
		t.Fatal(err)
	}
	name := "Trần Thị Bích"
	if _, err = s.UpdateAccount(ctx, created.ID, AccountUpdate{FullName: &name}, "log-2", 1); err != nil {
		t.Fatal(err)
	}
	if _, _, err = authService.Login(ctx, "log-3", "bcn01", "temporary-pass-1", "127.0.0.1:1"); err != nil {
		t.Fatal(err)
	}
	if _, _, err = authService.Login(ctx, "log-4", "bcn01", "wrong-password-1", "127.0.0.1:1"); err == nil {
		t.Fatal("wrong password logged in")
	}
	if _, _, err = authService.Login(ctx, "log-5", "ghost", "wrong-password-1", "127.0.0.1:2"); err == nil {
		t.Fatal("unknown account logged in")
	}

	changes, err := s.ListAuditEvents(ctx, LogFilter{Page: 1, PageSize: 1})
	if err != nil || changes.Pagination.TotalCount != 2 || len(changes.Items) != 1 || changes.Items[0].Action != "update" || changes.Items[0].ActorUsername != "admin" {
		t.Fatalf("audit page = %+v, %v", changes, err)
	}
	created2, err := s.ListAuditEvents(ctx, LogFilter{Action: "create", RequestID: "log-1", Page: 1, PageSize: 20})
	if err != nil || created2.Pagination.TotalCount != 1 || created2.Items[0].EntityID != int64(created.ID) {
		t.Fatalf("filtered audit page = %+v, %v", created2, err)
	}
	detail, err := s.GetAuditEvent(ctx, changes.Items[0].ID)
	if err != nil || detail.BeforeData == nil || !json.Valid(detail.AfterData) {
		t.Fatalf("detail = %+v, %v", detail, err)
	}
	encoded, _ := json.Marshal(detail)
	var decoded struct {
		AfterData map[string]any `json:"after_data"`
	}
	if err = json.Unmarshal(encoded, &decoded); err != nil || decoded.AfterData == nil {
		t.Fatalf("after_data must be JSON, got %s", encoded)
	}
	kinds, err := s.AuditEventKinds(ctx)
	if err != nil || len(kinds) != 2 {
		t.Fatalf("kinds = %+v, %v", kinds, err)
	}

	logins, err := s.ListAuthEvents(ctx, LogFilter{AccountID: created.ID, Page: 1, PageSize: 20})
	if err != nil || logins.Pagination.TotalCount != 2 || logins.Items[0].EventType != "login_failure" || logins.Items[1].EventType != "login_success" || logins.Items[1].Username != "bcn01" {
		t.Fatalf("account auth events = %+v, %v", logins, err)
	}
	failures, err := s.ListAuthEvents(ctx, LogFilter{EventType: "login_failure", Page: 1, PageSize: 20})
	if err != nil || failures.Pagination.TotalCount != 2 || failures.Items[0].Username != "" || failures.Items[1].Username != "bcn01" {
		t.Fatalf("failures = %+v, %v", failures, err)
	}
	future, err := s.ListAuthEvents(ctx, LogFilter{From: time.Now().Add(time.Hour), Page: 1, PageSize: 20})
	if err != nil || future.Pagination.TotalCount != 0 || future.Items == nil {
		t.Fatalf("future = %+v, %v", future, err)
	}

	for _, bad := range []LogFilter{{Page: 0, PageSize: 20}, {Page: 1, PageSize: 101}, {EventType: "x", Page: 1, PageSize: 20}, {From: time.Now(), To: time.Now().Add(-time.Hour), Page: 1, PageSize: 20}} {
		if _, err = s.ListAuthEvents(ctx, bad); !errors.Is(err, ErrInvalid) {
			t.Fatalf("filter %+v: %v", bad, err)
		}
	}
}
