package students

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// The School's activity lists. Only the fields named here are read; the rest are ignored.
type ActivitySource struct {
	ID        int64  `json:"activity_id"`
	Name      string `json:"activity_name"`
	YearStudy string `json:"year_study"`
	TermID    string `json:"term_id"`
	EndTime   string `json:"end_time"`
	IsDraft   bool   `json:"is_draft"`
}

type ParticipationSource struct {
	ID                 int64   `json:"participation_id"`
	ActivityID         int64   `json:"activity_id"`
	StudentCode        string  `json:"student_code"`
	RegistrationStatus string  `json:"registration_status"`
	AttendanceStatus   string  `json:"attendance_status"`
	CancelledAt        *string `json:"cancelled_at"`
}

type EvidenceSource struct {
	ParticipationID int64  `json:"participation_id"`
	Status          string `json:"evidence_status"`
}

type ActivityImportInput struct {
	Activities     []ActivitySource      `json:"activities"`
	Participations []ParticipationSource `json:"participations"`
	Evidence       []EvidenceSource      `json:"evidence"`
}

type ActivityImportResult struct {
	// Activities, Participations and Evidence count the rows the import keeps.
	Activities     int `json:"activities"`
	Participations int `json:"participations"`
	Evidence       int `json:"evidence"`
	// Replaced counts the participations now stored for the terms of the file.
	Replaced  int     `json:"replaced"`
	Errors    []Issue `json:"errors"`
	Confirmed bool    `json:"confirmed"`
}

const activityImportLimit = 50000

// The strongest status among the files of a participation is the one that counts.
var evidenceRank = map[string]int{"rejected": 1, "pending": 2, "approved": 3}

type activityRow struct {
	source ActivitySource
	ended  time.Time
}

// ImportActivities replaces the activity data of every term named in the activity list. A single
// bad row keeps the stored data as it is.
func (s *Service) ImportActivities(ctx context.Context, in ActivityImportInput, confirm bool, request string, actor int16) (ActivityImportResult, error) {
	result := ActivityImportResult{Errors: []Issue{}}
	if len(in.Activities) == 0 || len(in.Activities) > activityImportLimit || len(in.Participations) > activityImportLimit || len(in.Evidence) > activityImportLimit {
		return result, invalid("Cần danh sách Hoạt động; mỗi danh sách tối đa 50.000 dòng.")
	}
	fail := func(list string, row int, message string) {
		result.Errors = append(result.Errors, Issue{Row: row, Message: list + ": " + message})
	}

	activities := map[int64]activityRow{}
	for i, a := range in.Activities {
		if _, seen := activities[a.ID]; seen {
			fail("Hoạt động", i+1, "Mã hoạt động bị lặp.")
			continue
		}
		row := activityRow{source: a}
		if !a.IsDraft {
			ended, err := time.Parse(time.RFC3339, a.EndTime)
			if a.ID < 1 || strings.TrimSpace(a.Name) == "" || strings.TrimSpace(a.YearStudy) == "" || strings.TrimSpace(a.TermID) == "" || err != nil {
				fail("Hoạt động", i+1, "Thiếu hoặc sai mã, tên, năm học, học kỳ hay giờ kết thúc.")
			}
			row.ended = ended
		}
		activities[a.ID] = row
	}

	// Cancelled registrations and those of a draft activity are left out, with their evidence.
	kept := map[int64]bool{}
	evidence := map[int64]string{}
	pairs := map[string]bool{}
	seen := map[int64]bool{}
	var participations []int
	for i, p := range in.Participations {
		if seen[p.ID] {
			fail("Tham gia", i+1, "Mã lượt tham gia bị lặp.")
			continue
		}
		seen[p.ID] = true
		activity, found := activities[p.ActivityID]
		if !found {
			fail("Tham gia", i+1, "Hoạt động của lượt này không có trong danh sách Hoạt động.")
			continue
		}
		if activity.source.IsDraft || (p.CancelledAt != nil && *p.CancelledAt != "") {
			continue
		}
		code := strings.TrimSpace(p.StudentCode)
		if p.ID < 1 || code == "" || strings.TrimSpace(p.RegistrationStatus) == "" || strings.TrimSpace(p.AttendanceStatus) == "" {
			fail("Tham gia", i+1, "Thiếu mã lượt, MSSV, trạng thái đăng ký hoặc trạng thái điểm danh.")
			continue
		}
		pair := strconv.FormatInt(p.ActivityID, 10) + " " + code
		if pairs[pair] {
			fail("Tham gia", i+1, "Sinh viên bị ghi hai lượt cho cùng một hoạt động.")
			continue
		}
		pairs[pair] = true
		kept[p.ID] = true
		participations = append(participations, i)
	}
	for i, e := range in.Evidence {
		if !seen[e.ParticipationID] {
			fail("Minh chứng", i+1, "Lượt tham gia này không có trong danh sách Tham gia.")
			continue
		}
		if evidenceRank[e.Status] == 0 {
			fail("Minh chứng", i+1, "Trạng thái minh chứng phải là approved, pending hoặc rejected.")
			continue
		}
		if !kept[e.ParticipationID] {
			continue
		}
		result.Evidence++
		if evidenceRank[e.Status] > evidenceRank[evidence[e.ParticipationID]] {
			evidence[e.ParticipationID] = e.Status
		}
	}
	if len(result.Errors) > 0 {
		return result, nil
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	if err = q.SerializeActivityImports(ctx); err != nil {
		return result, err
	}

	termOf := map[int64]int64{}
	var terms []int64
	for i, a := range in.Activities {
		if a.IsDraft {
			continue
		}
		term, err := q.ActivityImportTerm(ctx, db.ActivityImportTermParams{YearCode: strings.TrimSpace(a.YearStudy), TermCode: strings.TrimSpace(a.TermID)})
		if errors.Is(err, pgx.ErrNoRows) {
			fail("Hoạt động", i+1, "Học kỳ chưa có trong danh mục. Cần tạo danh mục trước khi nhập.")
			continue
		}
		if err != nil {
			return result, err
		}
		termOf[a.ID] = term
		if !slices.Contains(terms, term) {
			terms = append(terms, term)
		}
	}
	students := map[string]int64{}
	for _, i := range participations {
		code := strings.TrimSpace(in.Participations[i].StudentCode)
		if _, found := students[code]; found {
			continue
		}
		student, err := q.GetStudent(ctx, code)
		if errors.Is(err, pgx.ErrNoRows) {
			fail("Tham gia", i+1, "MSSV chưa có hồ sơ; cần nhập hồ sơ sinh viên trước.")
			continue
		}
		if err != nil {
			return result, err
		}
		students[code] = student.ID
	}
	if len(result.Errors) > 0 {
		return result, nil
	}

	result.Activities, result.Participations = len(termOf), len(participations)
	previous := map[int64]int64{}
	for _, term := range terms {
		count, err := q.CountTermParticipations(ctx, term)
		if err != nil {
			return result, err
		}
		previous[term] = count
		result.Replaced += int(count)
	}
	if !confirm {
		return result, nil
	}

	ids := slices.Collect(maps.Keys(termOf))
	for _, term := range terms {
		if err = q.DeleteTermActivities(ctx, db.DeleteTermActivitiesParams{AcademicTermID: term, Ids: ids}); err != nil {
			return result, err
		}
	}
	added := map[int64][2]int{} // activities and participations per term
	for _, a := range in.Activities {
		if a.IsDraft {
			continue
		}
		term := termOf[a.ID]
		if err = q.InsertSchoolActivity(ctx, db.InsertSchoolActivityParams{ID: a.ID, AcademicTermID: term, Name: strings.TrimSpace(a.Name), EndedAt: pgtype.Timestamptz{Time: activities[a.ID].ended, Valid: true}}); err != nil {
			return result, fmt.Errorf("insert activity %d: %w", a.ID, err)
		}
		n := added[term]
		n[0]++
		added[term] = n
	}
	for _, i := range participations {
		p := in.Participations[i]
		status := evidence[p.ID]
		if err = q.InsertActivityParticipation(ctx, db.InsertActivityParticipationParams{ID: p.ID, ActivityID: p.ActivityID, StudentID: students[strings.TrimSpace(p.StudentCode)],
			RegistrationStatus: strings.TrimSpace(p.RegistrationStatus), AttendanceStatus: strings.TrimSpace(p.AttendanceStatus), EvidenceStatus: pgtype.Text{String: status, Valid: status != ""}}); err != nil {
			return result, fmt.Errorf("insert participation %d: %w", p.ID, err)
		}
		n := added[termOf[p.ActivityID]]
		n[1]++
		added[termOf[p.ActivityID]] = n
	}
	for _, term := range terms {
		before, _ := json.Marshal(map[string]int64{"participations": previous[term]})
		after, _ := json.Marshal(map[string]int{"activities": added[term][0], "participations": added[term][1]})
		if err = q.RecordActivityImportAudit(ctx, db.RecordActivityImportAuditParams{EntityID: term, BeforeData: before, AfterData: after, AdminID: actor, RequestID: pgtype.Text{String: request, Valid: request != ""}}); err != nil {
			return result, err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return result, err
	}
	result.Confirmed = true
	return result, nil
}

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

// StudentActivities lists the activities of a term as one student took part in them. A termID of 0
// means the latest term with activity data.
func (s *Service) StudentActivities(ctx context.Context, studentCode string, termID int64) (StudentActivityList, error) {
	list := StudentActivityList{Terms: []ActivityTerm{}, Items: []StudentActivity{}}
	if err := s.StudentVisible(ctx, studentCode); err != nil {
		return list, err
	}
	student, err := s.q.GetStudent(ctx, studentCode)
	if err != nil {
		return list, err
	}
	terms, err := s.q.ActivityTerms(ctx)
	if err != nil {
		return list, err
	}
	for _, t := range terms {
		term := ActivityTerm{ID: t.ID, TermCode: t.TermCode, YearCode: t.YearCode}
		list.Terms = append(list.Terms, term)
		if term.ID == termID || termID == 0 && list.Term == nil {
			list.Term = &term
		}
	}
	if list.Term == nil {
		return list, nil
	}
	rows, err := s.q.StudentTermActivities(ctx, db.StudentTermActivitiesParams{StudentID: student.ID, AcademicTermID: list.Term.ID})
	if err != nil {
		return list, err
	}
	optional := func(t pgtype.Text) *string {
		if !t.Valid {
			return nil
		}
		return &t.String
	}
	for _, r := range rows {
		list.Items = append(list.Items, StudentActivity{ActivityID: r.ID, Name: r.Name, EndedAt: r.EndedAt.Time,
			RegistrationStatus: optional(r.RegistrationStatus), AttendanceStatus: optional(r.AttendanceStatus), EvidenceStatus: optional(r.EvidenceStatus),
			AttendanceRecorded: r.AttendanceRecorded, Joined: r.Joined})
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
	terms, err := s.q.ActivityTerms(ctx)
	if err != nil {
		return list, err
	}
	for _, t := range terms {
		term := ActivityTerm{ID: t.ID, TermCode: t.TermCode, YearCode: t.YearCode}
		list.Terms = append(list.Terms, term)
		if term.ID == termID || termID == 0 && t.IsCurrent {
			list.Term = &term
		}
	}
	if list.Term == nil && termID == 0 && len(list.Terms) > 0 {
		list.Term = &list.Terms[0]
	}
	if list.Term == nil {
		return list, nil
	}
	rows, err := s.q.TermActivities(ctx, db.TermActivitiesParams{ScopeAccountID: auth.ScopeAccountID(ctx), AcademicTermID: list.Term.ID})
	if err != nil {
		return list, err
	}
	for _, r := range rows {
		list.Items = append(list.Items, ActivitySummary{ActivityID: r.ID, Name: r.Name, EndedAt: r.EndedAt.Time,
			Registered: r.Registered, Present: r.Present, AttendanceRecorded: r.AttendanceRecorded})
	}
	return list, nil
}

// Activity returns one activity and the students registered for it.
func (s *Service) Activity(ctx context.Context, id int64) (ActivityDetail, error) {
	detail := ActivityDetail{Items: []ActivityParticipant{}}
	a, err := s.q.GetActivity(ctx, id)
	if err != nil {
		return detail, err
	}
	detail.ActivityID, detail.Name, detail.EndedAt, detail.AttendanceRecorded = a.ID, a.Name, a.EndedAt.Time, a.AttendanceRecorded
	detail.Term = ActivityTerm{ID: a.AcademicTermID, TermCode: a.TermCode, YearCode: a.YearCode}
	rows, err := s.q.ActivityParticipants(ctx, db.ActivityParticipantsParams{ActivityID: id, ScopeAccountID: auth.ScopeAccountID(ctx)})
	if err != nil {
		return detail, err
	}
	for _, r := range rows {
		p := profile(r.Student, false)
		participant := ActivityParticipant{StudentID: p.StudentID, Name: p.Name, ClassCode: r.ClassCode,
			RegistrationStatus: r.RegistrationStatus, AttendanceStatus: r.AttendanceStatus}
		if r.EvidenceStatus.Valid {
			participant.EvidenceStatus = &r.EvidenceStatus.String
		}
		detail.Items = append(detail.Items, participant)
	}
	return detail, nil
}
