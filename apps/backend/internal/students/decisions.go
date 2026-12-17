package students

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

type DecisionSource struct {
	YearStudy      string  `json:"YearStudy"`
	TermID         string  `json:"TermID"`
	StudentID      string  `json:"StudentID"`
	DecisionNumber string  `json:"DecisionNumber"`
	DecisionAlias  string  `json:"DecisionAlias"`
	SignStaff      string  `json:"SignStaff"`
	SignDate       string  `json:"SignDate"`
	DecisionTypeID int32   `json:"DecisionTypeID"`
	DecisionName   string  `json:"DecisionName"`
	Reason         string  `json:"Reason"`
	FullText       string  `json:"FullText"`
	UpdateStaff    *string `json:"UpdateStaff"`
	UpdateDate     string  `json:"UpdateDate"`
}

type Decision struct {
	db.StudentDecision
	StudentID  string          `json:"student_id"`
	Name       string          `json:"name"`
	SourceData json.RawMessage `json:"source_data"`
}

func decisionView(row db.StudentDecision, studentID, name string) Decision {
	return Decision{StudentDecision: row, StudentID: studentID, Name: name, SourceData: json.RawMessage(row.SourceData)}
}

type decisionPagination struct {
	Page       int32 `json:"page"`
	PageSize   int32 `json:"page_size"`
	TotalCount int64 `json:"total_count"`
}
type DecisionSummary struct {
	AcademicWarningCount        int64 `json:"academic_warning_count"`
	AcademicWarningStudentCount int64 `json:"academic_warning_student_count"`
}

type DecisionPage struct {
	Summary    DecisionSummary    `json:"summary"`
	Items      []Decision         `json:"items"`
	Pagination decisionPagination `json:"pagination"`
}

func decisionOffset(page, size int32) (int32, error) {
	offset := (int64(page) - 1) * int64(size)
	if page < 1 || size < 1 || size > 100 || offset > 2147483647 {
		return 0, invalid("Phân trang quyết định không hợp lệ.")
	}
	return int32(offset), nil
}

func (s *Service) ListDecisions(ctx context.Context, params db.ListStudentDecisionsParams, page int32) (DecisionPage, error) {
	params.ScopeAccountID = auth.ScopeAccountID(ctx)
	result := DecisionPage{Items: []Decision{}}
	offset, err := decisionOffset(page, params.PageLimit)
	if err != nil {
		return result, err
	}
	if params.TermID != "" && params.YearStudy == "" {
		return result, invalid("Cần chọn năm học khi lọc học kỳ.")
	}
	params.PageOffset = offset
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	if params.StudentCode != "" {
		if _, err = q.GetStudent(ctx, params.StudentCode); err != nil {
			return result, err
		}
	}
	rows, err := q.ListStudentDecisions(ctx, params)
	if err != nil {
		return result, err
	}
	count, err := q.CountStudentDecisions(ctx, db.CountStudentDecisionsParams{ScopeAccountID: params.ScopeAccountID, StudentCode: params.StudentCode, Search: params.Search, YearStudy: params.YearStudy, TermID: params.TermID, DecisionTypeID: params.DecisionTypeID, SignFrom: params.SignFrom, SignTo: params.SignTo, IsAcademicWarning: params.IsAcademicWarning})
	if err != nil {
		return result, err
	}
	for _, r := range rows {
		p := profile(r.Student, false)
		result.Items = append(result.Items, decisionView(r.StudentDecision, p.StudentID, p.Name))
	}
	result.Pagination = decisionPagination{page, params.PageLimit, count.TotalCount}
	result.Summary = DecisionSummary{count.AcademicWarningCount, count.AcademicWarningStudentCount}
	return result, tx.Commit(ctx)
}

func (s *Service) GetDecision(ctx context.Context, id int64) (Decision, error) {
	row, err := s.q.GetStudentDecision(ctx, db.GetStudentDecisionParams{ID: id, ScopeAccountID: auth.ScopeAccountID(ctx)})
	if err != nil {
		return Decision{}, err
	}
	p := profile(row.Student, false)
	return decisionView(row.StudentDecision, p.StudentID, p.Name), nil
}

type DecisionHistoryItem struct {
	ID         int64              `json:"id"`
	Action     string             `json:"action"`
	BeforeData json.RawMessage    `json:"before_data"`
	AfterData  json.RawMessage    `json:"after_data"`
	AdminID    int16              `json:"admin_id"`
	RequestID  pgtype.Text        `json:"request_id"`
	OccurredAt pgtype.Timestamptz `json:"occurred_at"`
}
type DecisionHistoryPage struct {
	Items      []DecisionHistoryItem `json:"items"`
	Pagination decisionPagination    `json:"pagination"`
}

func (s *Service) DecisionHistory(ctx context.Context, id int64, page, size int32) (DecisionHistoryPage, error) {
	result := DecisionHistoryPage{Items: []DecisionHistoryItem{}}
	offset, err := decisionOffset(page, size)
	if err != nil {
		return result, err
	}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	if _, err = q.GetStudentDecision(ctx, db.GetStudentDecisionParams{ID: id, ScopeAccountID: auth.ScopeAccountID(ctx)}); err != nil {
		return result, err
	}
	rows, err := q.StudentDecisionHistory(ctx, db.StudentDecisionHistoryParams{EntityID: id, Limit: size, Offset: offset})
	if err != nil {
		return result, err
	}
	count, err := q.CountStudentDecisionHistory(ctx, id)
	if err != nil {
		return result, err
	}
	for _, r := range rows {
		result.Items = append(result.Items, DecisionHistoryItem{r.ID, r.Action, r.BeforeData, r.AfterData, r.AdminID, r.RequestID, r.OccurredAt})
	}
	result.Pagination = decisionPagination{page, size, count}
	return result, tx.Commit(ctx)
}

var decisionYearPattern = regexp.MustCompile(`^[0-9]{4}-[0-9]{4}$`)

func parseDecision(raw json.RawMessage) (DecisionSource, error) {
	var fields map[string]json.RawMessage
	if !utf8.Valid(raw) || json.Unmarshal(raw, &fields) != nil || fields == nil || len(fields) != 13 {
		return DecisionSource{}, invalid("Mỗi quyết định cần đủ đúng 13 trường theo mẫu S7.")
	}
	limits := map[string]int{"YearStudy": 9, "TermID": 100, "StudentID": 100, "DecisionNumber": 500, "DecisionAlias": 500, "SignStaff": 500, "SignDate": 10, "DecisionName": 500, "Reason": 10000, "FullText": 20000, "UpdateStaff": 500, "UpdateDate": 10}
	required := map[string]bool{"YearStudy": true, "TermID": true, "StudentID": true, "DecisionNumber": true, "DecisionName": true, "SignDate": true, "UpdateDate": true}
	for key, limit := range limits {
		v, ok := fields[key]
		if !ok {
			return DecisionSource{}, invalid("Thiếu trường " + key + ".")
		}
		if key == "UpdateStaff" && bytes.Equal(bytes.TrimSpace(v), []byte("null")) {
			continue
		}
		var value string
		if len(v) == 0 || v[0] != '"' || json.Unmarshal(v, &value) != nil || strings.ContainsRune(value, 0) || utf8.RuneCountInString(value) > limit || (required[key] && strings.TrimSpace(value) == "") {
			return DecisionSource{}, invalid(fmt.Sprintf("Trường %s phải là chuỗi hợp lệ, tối đa %d ký tự.", key, limit))
		}
	}
	var source DecisionSource
	if v, ok := fields["DecisionTypeID"]; !ok || bytes.Equal(bytes.TrimSpace(v), []byte("null")) {
		return source, invalid("DecisionTypeID phải là số nguyên 32 bit.")
	}
	if json.Unmarshal(raw, &source) != nil {
		return source, invalid("DecisionTypeID phải là số nguyên 32 bit.")
	}
	if !decisionYearPattern.MatchString(source.YearStudy) {
		return source, invalid("YearStudy cần dạng YYYY-YYYY liên tiếp.")
	}
	start, _ := strconv.Atoi(source.YearStudy[:4])
	end, _ := strconv.Atoi(source.YearStudy[5:])
	if start < 1 || start+1 != end {
		return source, invalid("YearStudy cần dạng YYYY-YYYY liên tiếp.")
	}
	for _, date := range []string{source.SignDate, source.UpdateDate} {
		t, err := time.Parse("02/01/2006", date)
		if err != nil || t.Year() < 1 || t.Format("02/01/2006") != date {
			return source, invalid("SignDate và UpdateDate cần là ngày hợp lệ dạng dd/mm/yyyy.")
		}
	}
	return source, nil
}

type DecisionImportResult struct {
	Total             int     `json:"total"`
	Create            int     `json:"create"`
	Update            int     `json:"update"`
	Unchanged         int     `json:"unchanged"`
	Errors            []Issue `json:"errors"`
	Confirmed         bool    `json:"confirmed"`
	PreviewToken      string  `json:"preview_token"`
	NeedsConfirmation bool    `json:"needs_confirmation"`
}

func (s *Service) ImportDecisions(ctx context.Context, rows []json.RawMessage, confirm bool, token, request string, actor int16) (DecisionImportResult, error) {
	result := DecisionImportResult{Total: len(rows), Errors: []Issue{}}
	if rows == nil || len(rows) > 10000 {
		return result, invalid("Cần mảng JSON tối đa 10.000 quyết định.")
	}
	sources := make([]DecisionSource, len(rows))
	seen := map[[2]string]bool{}
	for i, raw := range rows {
		source, err := parseDecision(raw)
		if err != nil {
			result.Errors = append(result.Errors, Issue{Row: i + 1, Message: strings.TrimPrefix(err.Error(), ErrInvalid.Error()+": ")})
			continue
		}
		key := [2]string{strings.TrimSpace(source.StudentID), strings.TrimSpace(source.DecisionNumber)}
		if seen[key] {
			result.Errors = append(result.Errors, Issue{Row: i + 1, Message: "Trùng MSSV và số quyết định trong file."})
		}
		seen[key] = true
		sources[i] = source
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
	// Both preview and confirm take this transaction lock before reading decisions.
	if err = q.SerializeStudentDecisionImports(ctx); err != nil {
		return result, err
	}
	type academicPeriod struct{ yearID, termID int64 }
	periods := map[[2]string]academicPeriod{}
	type pending struct {
		period  academicPeriod
		source  DecisionSource
		student db.Student
		before  *db.StudentDecision
		data    []byte
		changed bool
	}
	items := make([]pending, 0, len(sources))
	digest := sha256.New()
	for i, source := range sources {
		key := [2]string{source.YearStudy, strings.TrimSpace(source.TermID)}
		period, found := periods[key]
		if !found {
			yearID, err := q.DecisionAcademicYearByCode(ctx, key[0])
			if errors.Is(err, pgx.ErrNoRows) {
				result.Errors = append(result.Errors, Issue{Row: i + 1, Message: "Năm học " + key[0] + " chưa có trong danh mục; cần bổ sung trước khi nhập."})
				continue
			}
			if err != nil {
				return result, err
			}
			termID, err := q.DecisionAcademicTermByCode(ctx, db.DecisionAcademicTermByCodeParams{AcademicYearID: yearID, Code: key[1]})
			if errors.Is(err, pgx.ErrNoRows) {
				result.Errors = append(result.Errors, Issue{Row: i + 1, Message: "Học kỳ " + key[1] + " chưa có trong năm học " + key[0] + "; cần bổ sung đúng danh mục trước khi nhập."})
				continue
			}
			if err != nil {
				return result, err
			}
			period = academicPeriod{yearID, termID}
			periods[key] = period
		}
		student, err := q.GetStudent(ctx, strings.TrimSpace(source.StudentID))
		if errors.Is(err, pgx.ErrNoRows) {
			result.Errors = append(result.Errors, Issue{Row: i + 1, Message: "MSSV chưa có hồ sơ; cần nhập hồ sơ sinh viên trước."})
			continue
		}
		if err != nil {
			return result, err
		}
		old, err := q.StudentDecisionByKey(ctx, db.StudentDecisionByKeyParams{StudentID: student.ID, DecisionNumber: strings.TrimSpace(source.DecisionNumber)})
		exists := err == nil
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return result, err
		}
		data, _ := json.Marshal(source)
		item := pending{period: period, source: source, student: student, data: data, changed: true}
		if exists {
			item.before = &old
			var oldSource DecisionSource
			if err = json.Unmarshal(old.SourceData, &oldSource); err != nil {
				return result, err
			}
			canonical, _ := json.Marshal(oldSource)
			item.changed = !bytes.Equal(canonical, data) || old.AcademicYearID != period.yearID || old.AcademicTermID != period.termID
			incoming, _ := time.Parse("02/01/2006", source.UpdateDate)
			if incoming.Before(old.SourceUpdateDate.Time) {
				result.Errors = append(result.Errors, Issue{Row: i + 1, Message: "UpdateDate cũ hơn dữ liệu đang lưu; không cập nhật lùi."})
			}
			if item.changed {
				result.Update++
			} else {
				result.Unchanged++
			}
		} else {
			result.Create++
		}
		// Encode full prior version as well as input: same counts are insufficient to detect stale previews.
		encoded, _ := json.Marshal(struct {
			Source         DecisionSource
			StudentID      int64
			AcademicYearID int64
			AcademicTermID int64
			Before         *db.StudentDecision
		}{source, student.ID, period.yearID, period.termID, item.before})
		_, _ = digest.Write(encoded)
		items = append(items, item)
	}
	if len(result.Errors) > 0 {
		return result, nil
	}
	result.PreviewToken = hex.EncodeToString(digest.Sum(nil))
	if !confirm {
		return result, nil
	}
	if token == "" || token != result.PreviewToken {
		result.NeedsConfirmation = true
		return result, nil
	}
	for _, item := range items {
		if !item.changed {
			continue
		}
		source := item.source
		sign, _ := time.Parse("02/01/2006", source.SignDate)
		updated, _ := time.Parse("02/01/2006", source.UpdateDate)
		next, err := q.SaveStudentDecision(ctx, db.SaveStudentDecisionParams{AcademicYearID: item.period.yearID, AcademicTermID: item.period.termID, StudentID: item.student.ID, DecisionNumber: strings.TrimSpace(source.DecisionNumber), YearStudy: source.YearStudy, TermID: strings.TrimSpace(source.TermID), DecisionTypeID: source.DecisionTypeID, SignDate: pgtype.Date{Time: sign, Valid: true}, SourceUpdateDate: pgtype.Date{Time: updated, Valid: true}, SourceData: item.data, ImportedBy: actor})
		if err != nil {
			return result, err
		}
		var before []byte
		action := "import_create"
		if item.before != nil {
			before, _ = json.Marshal(decisionView(*item.before, item.student.StudentID, ""))
			action = "import_update"
		}
		after, _ := json.Marshal(decisionView(next, item.student.StudentID, ""))
		if err = q.RecordStudentDecisionAudit(ctx, db.RecordStudentDecisionAuditParams{EntityID: next.ID, Action: action, BeforeData: before, AfterData: after, AdminID: actor, RequestID: pgtype.Text{String: request, Valid: request != ""}}); err != nil {
			return result, err
		}
	}
	// Unchanged decisions count too: the status may not have been taken from them yet.
	synced := map[string]bool{}
	for _, item := range items {
		if synced[item.student.StudentID] {
			continue
		}
		synced[item.student.StudentID] = true
		if err = syncStudyStatus(ctx, q, item.student.StudentID, request, actor); err != nil {
			return result, err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return result, err
	}
	result.Confirmed = true
	return result, nil
}
