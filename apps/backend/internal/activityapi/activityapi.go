// Package activityapi reads activity participation from the activity-management system of the
// School over its HTTP API, each time it is needed: none of it is stored here.
package activityapi

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

// ErrUnavailable wraps every failure to get the data: not configured, unreachable, or an answer
// that is not the expected list.
var ErrUnavailable = errors.New("activity API unavailable")

// Source gives the activity data; Client is the real one.
type Source interface {
	Load(ctx context.Context) (Data, error)
}

type Activity struct {
	ID        int64
	Name      string
	YearStudy string
	TermID    string
	EndedAt   time.Time
}

// Participation is one registration that was not cancelled, with the strongest status among the
// evidence files of it ("" when there is none).
type Participation struct {
	ActivityID         int64
	StudentCode        string
	RegistrationStatus string
	AttendanceStatus   string
	EvidenceStatus     string
}

// Data holds the activities that are not drafts, latest end first, and their participations.
type Data struct {
	Activities     []Activity
	Participations []Participation
}

// Recorded tells whether attendance was taken at the activity: somebody was marked present.
func (d Data) Recorded() map[int64]bool {
	recorded := map[int64]bool{}
	for _, p := range d.Participations {
		if p.AttendanceStatus == "present" {
			recorded[p.ActivityID] = true
		}
	}
	return recorded
}

// Joined means present with evidence that was not rejected.
func (p Participation) Joined() bool {
	return p.AttendanceStatus == "present" && (p.EvidenceStatus == "approved" || p.EvidenceStatus == "pending")
}

// Tally counts, for a term, the activities held by a time (ended, with attendance taken) and,
// per student code, how many of them the student joined.
func (d Data) Tally(yearStudy, termID string, by time.Time) (held int, joined map[string]int) {
	recorded, counted := d.Recorded(), map[int64]bool{}
	for _, a := range d.Activities {
		if a.YearStudy == yearStudy && a.TermID == termID && !a.EndedAt.After(by) && recorded[a.ID] {
			counted[a.ID] = true
			held++
		}
	}
	joined = map[string]int{}
	for _, p := range d.Participations {
		if counted[p.ActivityID] && p.Joined() {
			joined[p.StudentCode]++
		}
	}
	return held, joined
}

type Client struct {
	base string
	key  string
	http *http.Client
}

// New returns nil when baseURL is empty; Load of a nil client reports the API as not configured.
// The key, when set, is sent as X-API-Key.
func New(baseURL, key string) *Client {
	if baseURL == "" {
		return nil
	}
	return &Client{base: strings.TrimRight(baseURL, "/"), key: key, http: &http.Client{Timeout: 15 * time.Second}}
}

// The fields read from the lists; the others are ignored.
type activityRow struct {
	ID        int64  `json:"activity_id"`
	Name      string `json:"activity_name"`
	YearStudy string `json:"year_study"`
	TermID    string `json:"term_id"`
	EndTime   string `json:"end_time"`
	IsDraft   bool   `json:"is_draft"`
}

type participationRow struct {
	ID                 int64   `json:"participation_id"`
	ActivityID         int64   `json:"activity_id"`
	StudentCode        string  `json:"student_code"`
	RegistrationStatus string  `json:"registration_status"`
	AttendanceStatus   string  `json:"attendance_status"`
	CancelledAt        *string `json:"cancelled_at"`
}

type evidenceRow struct {
	ParticipationID int64  `json:"participation_id"`
	Status          string `json:"evidence_status"`
}

// The strongest status among the files of a participation is the one that counts.
var evidenceRank = map[string]int{"rejected": 1, "pending": 2, "approved": 3}

// Load reads the activity, participation and evidence lists, all their pages, at once. Drafts,
// cancelled registrations and rows without what is read are left out.
func (c *Client) Load(ctx context.Context) (Data, error) {
	if c == nil {
		return Data{}, fmt.Errorf("%w: ACTIVITY_API_URL is not set", ErrUnavailable)
	}
	var activities []activityRow
	var participations []participationRow
	var evidence []evidenceRow
	var wg sync.WaitGroup
	errs := make([]error, 3)
	wg.Go(func() { errs[0] = fetchAll(ctx, c, "activities", &activities) })
	wg.Go(func() { errs[1] = fetchAll(ctx, c, "participations", &participations) })
	wg.Go(func() { errs[2] = fetchAll(ctx, c, "evidence", &evidence) })
	wg.Wait()
	if err := errors.Join(errs...); err != nil {
		slog.Warn("activity API unavailable", slog.String("error", err.Error()))
		return Data{}, fmt.Errorf("%w: %w", ErrUnavailable, err)
	}

	var data Data
	kept := map[int64]bool{}
	for _, a := range activities {
		ended, err := time.Parse(time.RFC3339, a.EndTime)
		if a.IsDraft || a.ID < 1 || kept[a.ID] || strings.TrimSpace(a.Name) == "" || err != nil {
			continue
		}
		kept[a.ID] = true
		data.Activities = append(data.Activities, Activity{ID: a.ID, Name: strings.TrimSpace(a.Name), YearStudy: strings.TrimSpace(a.YearStudy), TermID: strings.TrimSpace(a.TermID), EndedAt: ended})
	}
	slices.SortFunc(data.Activities, func(a, b Activity) int {
		return cmp.Or(b.EndedAt.Compare(a.EndedAt), cmp.Compare(a.ID, b.ID))
	})
	best := map[int64]string{}
	for _, e := range evidence {
		if evidenceRank[e.Status] > evidenceRank[best[e.ParticipationID]] {
			best[e.ParticipationID] = e.Status
		}
	}
	pairs := map[string]bool{}
	for _, p := range participations {
		code := strings.TrimSpace(p.StudentCode)
		pair := strconv.FormatInt(p.ActivityID, 10) + " " + code
		if !kept[p.ActivityID] || (p.CancelledAt != nil && *p.CancelledAt != "") || code == "" || pairs[pair] {
			continue
		}
		pairs[pair] = true
		data.Participations = append(data.Participations, Participation{ActivityID: p.ActivityID, StudentCode: code,
			RegistrationStatus: strings.TrimSpace(p.RegistrationStatus), AttendanceStatus: strings.TrimSpace(p.AttendanceStatus), EvidenceStatus: best[p.ID]})
	}
	return data, nil
}

const pageSize = 500

// fetchAll reads every page of a list into out.
func fetchAll[T any](ctx context.Context, c *Client, path string, out *[]T) error {
	for page := 1; ; page++ {
		var body struct {
			Success bool   `json:"success"`
			Message string `json:"message"`
			Total   int    `json:"total"`
			Data    []T    `json:"data"`
		}
		query := url.Values{"page": {strconv.Itoa(page)}, "page_size": {strconv.Itoa(pageSize)}}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.base+"/"+path+"?"+query.Encode(), nil)
		if err != nil {
			return err
		}
		if c.key != "" {
			req.Header.Set("X-API-Key", c.key)
		}
		res, err := c.http.Do(req)
		if err != nil {
			return fmt.Errorf("%s: %w", path, err)
		}
		err = json.NewDecoder(res.Body).Decode(&body)
		_ = res.Body.Close()
		if res.StatusCode != http.StatusOK || err != nil || !body.Success {
			return fmt.Errorf("%s page %d: HTTP %d %s %v", path, page, res.StatusCode, body.Message, err)
		}
		*out = append(*out, body.Data...)
		if len(body.Data) == 0 || len(*out) >= body.Total {
			return nil
		}
	}
}
