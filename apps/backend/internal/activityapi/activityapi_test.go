package activityapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"sync"
	"testing"
	"time"
)

// The three lists as the activity-management system sends them: more fields than are read, a draft
// activity, a cancelled registration and two evidence files for one participation.
var lists = map[string][]map[string]any{
	"activities": {
		{"activity_id": 901, "activity_name": "Hội thao", "year_study": "2025-2026", "term_id": "HK01", "end_time": "2025-10-25T18:00:00+07:00", "is_draft": false, "activity_category": "Kỹ năng"},
		{"activity_id": 902, "activity_name": "Bản nháp", "year_study": "2025-2026", "term_id": "HK01", "end_time": "2025-10-26T18:00:00+07:00", "is_draft": true},
		{"activity_id": 903, "activity_name": "Sau", "year_study": "2025-2026", "term_id": "HK01", "end_time": "2025-11-01T18:00:00+07:00", "is_draft": false},
	},
	"participations": {
		{"participation_id": 1, "activity_id": 901, "student_code": "9990002", "registration_status": "approved", "attendance_status": "present", "cancelled_at": nil, "class_code": "CTK48C"},
		{"participation_id": 2, "activity_id": 901, "student_code": "9990003", "registration_status": "approved", "attendance_status": "not_checked", "cancelled_at": nil},
		{"participation_id": 3, "activity_id": 902, "student_code": "9990002", "registration_status": "approved", "attendance_status": "present", "cancelled_at": nil},
		{"participation_id": 4, "activity_id": 901, "student_code": "9990004", "registration_status": "approved", "attendance_status": "present", "cancelled_at": "2025-10-20T00:00:00Z"},
		{"participation_id": 5, "activity_id": 903, "student_code": "9990003", "registration_status": "approved", "attendance_status": "present", "cancelled_at": nil},
	},
	"evidence": {
		{"evidence_id": 1, "participation_id": 1, "evidence_status": "pending", "file_name": "a"},
		{"evidence_id": 2, "participation_id": 1, "evidence_status": "approved", "file_name": "b"},
		{"evidence_id": 3, "participation_id": 5, "evidence_status": "rejected"},
	},
}

// server serves the lists two rows a page, as the real API pages them, and records the calls.
func server(t *testing.T, key string) (*httptest.Server, *[]string) {
	t.Helper()
	calls := []string{}
	var mu sync.Mutex
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		calls = append(calls, r.URL.Path[1:]+" "+r.URL.Query().Get("page"))
		mu.Unlock()
		if r.Header.Get("X-API-Key") != key {
			w.WriteHeader(401)
			_ = json.NewEncoder(w).Encode(map[string]any{"success": false, "message": "key"})
			return
		}
		list, found := lists[r.URL.Path[1:]]
		if !found {
			w.WriteHeader(404)
			return
		}
		page, _ := strconv.Atoi(r.URL.Query().Get("page"))
		start := min((page-1)*2, len(list))
		_ = json.NewEncoder(w).Encode(map[string]any{"success": true, "message": "ok", "total": len(list), "data": list[start:min(start+2, len(list))]})
	}))
	t.Cleanup(srv.Close)
	return srv, &calls
}

func TestLoadReadsEveryPageAndKeepsWhatCounts(t *testing.T) {
	srv, calls := server(t, "secret")
	data, err := New(srv.URL+"/", "secret").Load(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	slices.Sort(*calls)
	if want := []string{"activities 1", "activities 2", "evidence 1", "evidence 2", "participations 1", "participations 2", "participations 3"}; !slices.Equal(*calls, want) {
		t.Fatalf("calls %q", *calls)
	}
	got := []string{}
	for _, a := range data.Activities {
		got = append(got, fmt.Sprintf("%d %s %s %s", a.ID, a.Name, a.YearStudy, a.TermID))
	}
	// Latest end first; the draft is left out.
	if want := []string{"903 Sau 2025-2026 HK01", "901 Hội thao 2025-2026 HK01"}; !slices.Equal(got, want) {
		t.Fatalf("activities %q", got)
	}
	got = []string{}
	for _, p := range data.Participations {
		got = append(got, fmt.Sprintf("%d %s %s %q joined=%v", p.ActivityID, p.StudentCode, p.AttendanceStatus, p.EvidenceStatus, p.Joined()))
	}
	// The draft's and the cancelled registrations are left out; the strongest evidence counts.
	if want := []string{`901 9990002 present "approved" joined=true`, `901 9990003 not_checked "" joined=false`, `903 9990003 present "rejected" joined=false`}; !slices.Equal(got, want) {
		t.Fatalf("participations %q", got)
	}

	held, joined := data.Tally("2025-2026", "HK01", time.Date(2025, 10, 30, 0, 0, 0, 0, time.UTC))
	if held != 1 || len(joined) != 1 || joined["9990002"] != 1 {
		t.Fatalf("before 903 ended: %d %v", held, joined)
	}
	if held, _ = data.Tally("2025-2026", "HK01", time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)); held != 2 {
		t.Fatalf("after 903 ended: %d", held)
	}
	if held, _ = data.Tally("2025-2026", "HK02", time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)); held != 0 {
		t.Fatalf("other term: %d", held)
	}
}

func TestLoadFailsAsUnavailable(t *testing.T) {
	srv, _ := server(t, "secret")
	for name, client := range map[string]*Client{"not configured": New("", ""), "wrong key": New(srv.URL, "other"), "unreachable": New("http://127.0.0.1:1", "")} {
		if _, err := client.Load(context.Background()); !errors.Is(err, ErrUnavailable) {
			t.Fatalf("%s: %v", name, err)
		}
	}
}
