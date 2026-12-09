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
	"unicode/utf8"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

type TuitionExemptionSource struct {
	StudentID        string `json:"StudentID"`
	FeeObjectID      int64  `json:"FeeObjectID"`
	YearStudy        string `json:"YearStudy"`
	TermID           string `json:"TermID"`
	FeeObjectDicID   string `json:"FeeObjectDicID"`
	FeeObjectDicName string `json:"FeeObjectDicName"`
	Coefficient      string `json:"Coefficient"`
	DecisionNumber   string `json:"DecisionNumber"`
}

type TuitionExemption struct {
	db.StudentTuitionExemption
	StudentID  string          `json:"student_id"`
	Name       string          `json:"name"`
	SourceData json.RawMessage `json:"source_data"`
}

func tuitionExemptionView(row db.StudentTuitionExemption, studentID, name string) TuitionExemption {
	return TuitionExemption{StudentTuitionExemption: row, StudentID: studentID, Name: name, SourceData: json.RawMessage(row.SourceData)}
}

type TuitionExemptionPage struct {
	Items      []TuitionExemption `json:"items"`
	Pagination decisionPagination `json:"pagination"`
}

func (s *Service) ListTuitionExemptions(ctx context.Context, params db.ListTuitionExemptionsParams, page int32) (TuitionExemptionPage, error) {
	params.ScopeAccountID = auth.ScopeAccountID(ctx)
	result := TuitionExemptionPage{Items: []TuitionExemption{}}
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
	rows, err := q.ListTuitionExemptions(ctx, params)
	if err != nil {
		return result, err
	}
	count, err := q.CountTuitionExemptions(ctx, db.CountTuitionExemptionsParams{ScopeAccountID: params.ScopeAccountID, StudentCode: params.StudentCode, Search: params.Search, YearStudy: params.YearStudy, TermID: params.TermID, FeeObjectDicID: params.FeeObjectDicID})
	if err != nil {
		return result, err
	}
	for _, r := range rows {
		p := profile(r.Student, false)
		result.Items = append(result.Items, tuitionExemptionView(r.StudentTuitionExemption, p.StudentID, p.Name))
	}
	result.Pagination = decisionPagination{page, params.PageLimit, count}
	return result, tx.Commit(ctx)
}

func (s *Service) GetTuitionExemption(ctx context.Context, id int64) (TuitionExemption, error) {
	row, err := s.q.GetTuitionExemption(ctx, db.GetTuitionExemptionParams{ID: id, ScopeAccountID: auth.ScopeAccountID(ctx)})
	if err != nil {
		return TuitionExemption{}, err
	}
	p := profile(row.Student, false)
	return tuitionExemptionView(row.StudentTuitionExemption, p.StudentID, p.Name), nil
}

type TuitionExemptionHistoryItem struct {
	ID         int64              `json:"id"`
	Action     string             `json:"action"`
	BeforeData json.RawMessage    `json:"before_data"`
	AfterData  json.RawMessage    `json:"after_data"`
	AdminID    int16              `json:"admin_id"`
	RequestID  pgtype.Text        `json:"request_id"`
	OccurredAt pgtype.Timestamptz `json:"occurred_at"`
}
type TuitionExemptionHistoryPage struct {
	Items      []TuitionExemptionHistoryItem `json:"items"`
	Pagination decisionPagination            `json:"pagination"`
}

func (s *Service) TuitionExemptionHistory(ctx context.Context, id int64, page, size int32) (TuitionExemptionHistoryPage, error) {
	result := TuitionExemptionHistoryPage{Items: []TuitionExemptionHistoryItem{}}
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
	if _, err = q.GetTuitionExemption(ctx, db.GetTuitionExemptionParams{ID: id, ScopeAccountID: auth.ScopeAccountID(ctx)}); err != nil {
		return result, err
	}
	rows, err := q.TuitionExemptionHistory(ctx, db.TuitionExemptionHistoryParams{EntityID: id, Limit: size, Offset: offset})
	if err != nil {
		return result, err
	}
	count, err := q.CountTuitionExemptionHistory(ctx, id)
	if err != nil {
		return result, err
	}
	for _, r := range rows {
		result.Items = append(result.Items, TuitionExemptionHistoryItem{r.ID, r.Action, r.BeforeData, r.AfterData, r.AdminID, r.RequestID, r.OccurredAt})
	}
	result.Pagination = decisionPagination{page, size, count}
	return result, tx.Commit(ctx)
}

var tuitionPercentagePattern = regexp.MustCompile(`^([0-9]+)(?:\.([0-9]{1,2}))?\s*%$`)

func tuitionBasisPoints(value string) (int32, error) {
	parts := tuitionPercentagePattern.FindStringSubmatch(strings.TrimSpace(value))
	if parts == nil {
		return 0, invalid("Coefficient cần tỷ lệ 0–100 có dấu %, tối đa hai chữ số thập phân dùng dấu chấm.")
	}
	whole, err := strconv.ParseInt(parts[1], 10, 32)
	if err != nil || whole > 100 {
		return 0, invalid("Coefficient phải trong khoảng 0–100 %.")
	}
	fraction, _ := strconv.Atoi((parts[2] + "00")[:2])
	points := whole*100 + int64(fraction)
	if points > 10000 {
		return 0, invalid("Coefficient phải trong khoảng 0–100 %.")
	}
	return int32(points), nil
}

func parseTuitionExemption(raw json.RawMessage) (TuitionExemptionSource, error) {
	var source TuitionExemptionSource
	var fields map[string]json.RawMessage
	if !utf8.Valid(raw) || json.Unmarshal(raw, &fields) != nil || fields == nil || len(fields) != 8 {
		return source, invalid("Mỗi bản ghi cần đủ đúng tám trường theo mẫu S8.")
	}
	limits := map[string]int{"YearStudy": 9, "TermID": 100, "StudentID": 100, "FeeObjectDicID": 100, "FeeObjectDicName": 500, "Coefficient": 100, "DecisionNumber": 500}
	for key, limit := range limits {
		v, ok := fields[key]
		var value string
		if !ok || len(v) == 0 || v[0] != '"' || json.Unmarshal(v, &value) != nil || strings.TrimSpace(value) == "" || strings.ContainsRune(value, 0) || utf8.RuneCountInString(value) > limit {
			return source, invalid(fmt.Sprintf("Trường %s phải là chuỗi có nội dung, tối đa %d ký tự.", key, limit))
		}
	}
	v, ok := fields["FeeObjectID"]
	if !ok || bytes.Equal(bytes.TrimSpace(v), []byte("null")) || json.Unmarshal(raw, &source) != nil || source.FeeObjectID < 1 || source.FeeObjectID > 9007199254740991 {
		return source, invalid("FeeObjectID phải là số nguyên từ 1 đến 9007199254740991.")
	}
	if !decisionYearPattern.MatchString(source.YearStudy) {
		return source, invalid("YearStudy cần dạng YYYY-YYYY liên tiếp.")
	}
	start, _ := strconv.Atoi(source.YearStudy[:4])
	end, _ := strconv.Atoi(source.YearStudy[5:])
	if start < 1 || start+1 != end {
		return source, invalid("YearStudy cần dạng YYYY-YYYY liên tiếp.")
	}
	if _, err := tuitionBasisPoints(source.Coefficient); err != nil {
		return source, err
	}
	return source, nil
}

type TuitionExemptionImportResult struct {
	Total             int     `json:"total"`
	Create            int     `json:"create"`
	Update            int     `json:"update"`
	Unchanged         int     `json:"unchanged"`
	Errors            []Issue `json:"errors"`
	Confirmed         bool    `json:"confirmed"`
	PreviewToken      string  `json:"preview_token"`
	NeedsConfirmation bool    `json:"needs_confirmation"`
}

func (s *Service) ImportTuitionExemptions(ctx context.Context, rows []json.RawMessage, confirm bool, token, request string, actor int16) (TuitionExemptionImportResult, error) {
	result := TuitionExemptionImportResult{Total: len(rows), Errors: []Issue{}}
	if rows == nil || len(rows) > 10000 {
		return result, invalid("Cần mảng JSON tối đa 10.000 miễn giảm học phí.")
	}
	sources := make([]TuitionExemptionSource, len(rows))
	seen := map[[2]string]bool{}
	for i, raw := range rows {
		source, err := parseTuitionExemption(raw)
		if err != nil {
			result.Errors = append(result.Errors, Issue{Row: i + 1, Message: strings.TrimPrefix(err.Error(), ErrInvalid.Error()+": ")})
			continue
		}
		key := [2]string{strings.TrimSpace(source.StudentID), strconv.FormatInt(source.FeeObjectID, 10)}
		if seen[key] {
			result.Errors = append(result.Errors, Issue{Row: i + 1, Message: "Trùng MSSV và FeeObjectID trong file."})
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
	// Both preview and confirm take this transaction lock before reading exemptions.
	if err = q.SerializeTuitionExemptionImports(ctx); err != nil {
		return result, err
	}
	type pending struct {
		source  TuitionExemptionSource
		student db.Student
		before  *db.StudentTuitionExemption
		data    []byte
		changed bool
	}
	items := make([]pending, 0, len(sources))
	digest := sha256.New()
	for i, source := range sources {
		student, err := q.GetStudent(ctx, strings.TrimSpace(source.StudentID))
		if errors.Is(err, pgx.ErrNoRows) {
			result.Errors = append(result.Errors, Issue{Row: i + 1, Message: "MSSV chưa có hồ sơ; cần nhập hồ sơ sinh viên trước."})
			continue
		}
		if err != nil {
			return result, err
		}
		old, err := q.TuitionExemptionByKey(ctx, db.TuitionExemptionByKeyParams{StudentID: student.ID, FeeObjectID: source.FeeObjectID})
		exists := err == nil
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return result, err
		}
		data, _ := json.Marshal(source)
		item := pending{source: source, student: student, data: data, changed: true}
		if exists {
			item.before = &old
			var oldSource TuitionExemptionSource
			if err = json.Unmarshal(old.SourceData, &oldSource); err != nil {
				return result, err
			}
			canonical, _ := json.Marshal(oldSource)
			item.changed = !bytes.Equal(canonical, data)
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
			Source    TuitionExemptionSource
			StudentID int64
			Before    *db.StudentTuitionExemption
		}{source, student.ID, item.before})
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
		points, _ := tuitionBasisPoints(source.Coefficient)
		next, err := q.SaveTuitionExemption(ctx, db.SaveTuitionExemptionParams{StudentID: item.student.ID, FeeObjectID: source.FeeObjectID, YearStudy: source.YearStudy, TermID: strings.TrimSpace(source.TermID), FeeObjectDicID: strings.TrimSpace(source.FeeObjectDicID), CoefficientBasisPoints: points, DecisionNumber: source.DecisionNumber, SourceData: item.data, ImportedBy: actor})
		if err != nil {
			return result, err
		}
		var before []byte
		action := "import_create"
		if item.before != nil {
			before, _ = json.Marshal(tuitionExemptionView(*item.before, item.student.StudentID, ""))
			action = "import_update"
		}
		after, _ := json.Marshal(tuitionExemptionView(next, item.student.StudentID, ""))
		if err = q.RecordTuitionExemptionAudit(ctx, db.RecordTuitionExemptionAuditParams{EntityID: next.ID, Action: action, BeforeData: before, AfterData: after, AdminID: actor, RequestID: pgtype.Text{String: request, Valid: request != ""}}); err != nil {
			return result, err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return result, err
	}
	result.Confirmed = true
	return result, nil
}

func (s *Service) TuitionExemptionCategories(ctx context.Context) ([]db.TuitionExemptionCategoriesRow, error) {
	rows, err := s.q.TuitionExemptionCategories(ctx)
	if rows == nil {
		rows = []db.TuitionExemptionCategoriesRow{}
	}
	return rows, err
}
