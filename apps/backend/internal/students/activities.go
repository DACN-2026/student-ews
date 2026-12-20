package students

import (
	"context"
	"fmt"
	"time"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/activityapi"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
)

type ActivityTerm struct {
	ID       int64  `json:"academic_term_id"`
	TermCode string `json:"term_code"`
	YearCode string `json:"year_code"`
}

type StudentActivity struct {
	ActivityID int64     `json:"activity_id"`
	Name       string    `json:"name"`
	EndedAt    time.Time `json:"ended_at"`
	// The three statuses are null when the student did not register.
	RegistrationStatus *string `json:"registration_status"`
	AttendanceStatus   *string `json:"attendance_status"`
	EvidenceStatus     *string `json:"evidence_status"`
	// AttendanceRecorded is false while nobody has been marked present at the activity.
	AttendanceRecorded bool `json:"attendance_recorded"`
	Joined             bool `json:"joined"`
}

type StudentActivityList struct {
	// Term is null when the chosen term, or any term, has no activity data.
	Term  *ActivityTerm     `json:"term"`
	Terms []ActivityTerm    `json:"terms"`
	Items []StudentActivity `json:"items"`
}

// activityData is the data of the activity-management system with the catalog term of each
// activity. Activities of a term missing from the catalog are left out.
type activityData struct {
	activityapi.Data
	termOf   map[int64]db.ActivityCatalogTermsRow
	terms    []db.ActivityCatalogTermsRow // the terms with activities, latest first
	recorded map[int64]bool
}

func (s *Service) loadActivities(ctx context.Context) (activityData, error) {
	if s.activities == nil {
		return activityData{}, fmt.Errorf("%w: no source", activityapi.ErrUnavailable)
	}
	data, err := s.activities.Load(ctx)
	if err != nil {
		return activityData{}, err
	}
	catalog, err := s.q.ActivityCatalogTerms(ctx)
	if err != nil {
		return activityData{}, err
	}
	byCode := map[[2]string]db.ActivityCatalogTermsRow{}
	for _, t := range catalog {
		byCode[[2]string{t.YearCode, t.TermCode}] = t
	}
	out := activityData{Data: data, termOf: map[int64]db.ActivityCatalogTermsRow{}, recorded: data.Recorded()}
	used := map[int64]bool{}
	for _, a := range data.Activities {
		if t, found := byCode[[2]string{a.YearStudy, a.TermID}]; found {
			out.termOf[a.ID] = t
			used[t.ID] = true
		}
	}
	for _, t := range catalog {
		if used[t.ID] {
			out.terms = append(out.terms, t)
		}
	}
	return out, nil
}

// termActivities lists the activities of a catalog term, latest end first.
func (d activityData) termActivities(termID int64) []activityapi.Activity {
	list := []activityapi.Activity{}
	for _, a := range d.Activities {
		if t, found := d.termOf[a.ID]; found && t.ID == termID {
			list = append(list, a)
		}
	}
	return list
}

// pick returns the term asked for among the terms offered, or nil.
func pick(terms []db.ActivityCatalogTermsRow, choose func(db.ActivityCatalogTermsRow) bool) (*ActivityTerm, []ActivityTerm) {
	var chosen *ActivityTerm
	offered := []ActivityTerm{}
	for _, t := range terms {
		term := ActivityTerm{ID: t.ID, TermCode: t.TermCode, YearCode: t.YearCode}
		offered = append(offered, term)
		if chosen == nil && choose(t) {
			chosen = &term
		}
	}
	return chosen, offered
}

func optional(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// StudentActivities lists the activities of a term as one student took part in them. A termID of 0
// means the latest term with activity data.
func (s *Service) StudentActivities(ctx context.Context, studentCode string, termID int64) (StudentActivityList, error) {
	list := StudentActivityList{Terms: []ActivityTerm{}, Items: []StudentActivity{}}
	if err := s.StudentVisible(ctx, studentCode); err != nil {
		return list, err
	}
	data, err := s.loadActivities(ctx)
	if err != nil {
		return list, err
	}
	list.Term, list.Terms = pick(data.terms, func(t db.ActivityCatalogTermsRow) bool { return termID == 0 || t.ID == termID })
	if list.Term == nil {
		return list, nil
	}
	own := map[int64]activityapi.Participation{}
	for _, p := range data.Participations {
		if p.StudentCode == studentCode {
			own[p.ActivityID] = p
		}
	}
	for _, a := range data.termActivities(list.Term.ID) {
		item := StudentActivity{ActivityID: a.ID, Name: a.Name, EndedAt: a.EndedAt, AttendanceRecorded: data.recorded[a.ID]}
		if p, found := own[a.ID]; found {
			item.RegistrationStatus, item.AttendanceStatus, item.EvidenceStatus = &p.RegistrationStatus, &p.AttendanceStatus, optional(p.EvidenceStatus)
			item.Joined = p.Joined()
		}
		list.Items = append(list.Items, item)
	}
	return list, nil
}

type ActivitySummary struct {
	ActivityID int64     `json:"activity_id"`
	Name       string    `json:"name"`
	EndedAt    time.Time `json:"ended_at"`
	// Registered and Present count only the students the account may see.
	Registered         int32 `json:"registered"`
	Present            int32 `json:"present"`
	AttendanceRecorded bool  `json:"attendance_recorded"`
}

type ActivityList struct {
	// Term is null when the chosen term, or any term, has no activity data.
	Term  *ActivityTerm     `json:"term"`
	Terms []ActivityTerm    `json:"terms"`
	Items []ActivitySummary `json:"items"`
}

type ActivityParticipant struct {
	StudentID          string  `json:"student_id"`
	Name               string  `json:"name"`
	ClassCode          string  `json:"class_code"`
	RegistrationStatus string  `json:"registration_status"`
	AttendanceStatus   string  `json:"attendance_status"`
	EvidenceStatus     *string `json:"evidence_status"`
}

type ActivityDetail struct {
	ActivityID         int64                 `json:"activity_id"`
	Name               string                `json:"name"`
	EndedAt            time.Time             `json:"ended_at"`
	Term               ActivityTerm          `json:"term"`
	AttendanceRecorded bool                  `json:"attendance_recorded"`
	Items              []ActivityParticipant `json:"items"`
}

// Activities lists the activities of a term. A termID of 0 means the current term, or the latest
// term with activity data when the current one has none.
func (s *Service) Activities(ctx context.Context, termID int64) (ActivityList, error) {
	list := ActivityList{Terms: []ActivityTerm{}, Items: []ActivitySummary{}}
	data, err := s.loadActivities(ctx)
	if err != nil {
		return list, err
	}
	list.Term, list.Terms = pick(data.terms, func(t db.ActivityCatalogTermsRow) bool { return t.ID == termID || termID == 0 && t.IsCurrent })
	if list.Term == nil && termID == 0 && len(list.Terms) > 0 {
		list.Term = &list.Terms[0]
	}
	if list.Term == nil {
		return list, nil
	}
	codes, err := s.q.VisibleStudentCodes(ctx, auth.ScopeAccountID(ctx))
	if err != nil {
		return list, err
	}
	visible := map[string]bool{}
	for _, code := range codes {
		visible[code] = true
	}
	counts := map[int64][2]int32{} // registered and present
	for _, p := range data.Participations {
		if visible[p.StudentCode] {
			n := counts[p.ActivityID]
			n[0]++
			if p.AttendanceStatus == "present" {
				n[1]++
			}
			counts[p.ActivityID] = n
		}
	}
	for _, a := range data.termActivities(list.Term.ID) {
		list.Items = append(list.Items, ActivitySummary{ActivityID: a.ID, Name: a.Name, EndedAt: a.EndedAt,
			Registered: counts[a.ID][0], Present: counts[a.ID][1], AttendanceRecorded: data.recorded[a.ID]})
	}
	return list, nil
}

// Activity returns one activity and the students registered for it; pgx.ErrNoRows when the
// activity is unknown or its term is not in the catalog.
func (s *Service) Activity(ctx context.Context, id int64) (ActivityDetail, error) {
	detail := ActivityDetail{Items: []ActivityParticipant{}}
	data, err := s.loadActivities(ctx)
	if err != nil {
		return detail, err
	}
	term, found := data.termOf[id]
	if !found {
		return detail, pgx.ErrNoRows
	}
	for _, a := range data.Activities {
		if a.ID == id {
			detail.ActivityID, detail.Name, detail.EndedAt = a.ID, a.Name, a.EndedAt
		}
	}
	detail.Term = ActivityTerm{ID: term.ID, TermCode: term.TermCode, YearCode: term.YearCode}
	detail.AttendanceRecorded = data.recorded[id]
	byCode := map[string]activityapi.Participation{}
	codes := []string{}
	for _, p := range data.Participations {
		if p.ActivityID == id {
			byCode[p.StudentCode] = p
			codes = append(codes, p.StudentCode)
		}
	}
	rows, err := s.q.ActivityStudents(ctx, db.ActivityStudentsParams{StudentCodes: codes, ScopeAccountID: auth.ScopeAccountID(ctx)})
	if err != nil {
		return detail, err
	}
	for _, r := range rows {
		p := profile(r.Student, false)
		joined := byCode[p.StudentID]
		detail.Items = append(detail.Items, ActivityParticipant{StudentID: p.StudentID, Name: p.Name, ClassCode: r.ClassCode,
			RegistrationStatus: joined.RegistrationStatus, AttendanceStatus: joined.AttendanceStatus, EvidenceStatus: optional(joined.EvidenceStatus)})
	}
	return detail, nil
}
