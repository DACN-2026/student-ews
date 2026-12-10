package students

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// ConductScoreMetadata is supplied alongside the unmodified S9 array.
type ConductScoreMetadata struct {
	YearStudy string `json:"YearStudy"`
	TermID    string `json:"TermId"`
	ClassID   string `json:"Id"`
}
type ConductScoreSource struct {
	ConductScoreMetadata
	Orders          int64        `json:"Orders"`
	StudentID       string       `json:"StudentID"`
	LastName        string       `json:"LastName"`
	FirstName       string       `json:"FirstName"`
	BirthDay        *string      `json:"BirthDay"`
	ClassStudentID  string       `json:"ClassStudentID"`
	StudentScore    *json.Number `json:"StudentScore"`
	ClassScore      *json.Number `json:"ClassScore"`
	DepartmentScore *json.Number `json:"DepartmentScore"`
	StatusID        *int64       `json:"StatusID"`
	LastScore       *json.Number `json:"LastScore"`
	UpdateDay       *string      `json:"UpdateDay"`
	UpdateStaff     *string      `json:"UpdateStaff"`
}
type ConductScoreImportInput struct {
	Metadata ConductScoreMetadata `json:"metadata"`
	Rows     []json.RawMessage    `json:"rows"`
}
type ConductScoreChange struct {
	Row        int             `json:"row"`
	StudentID  string          `json:"student_id"`
	BeforeData json.RawMessage `json:"before_data"`
	AfterData  json.RawMessage `json:"after_data"`
	Warnings   []string        `json:"warnings"`
}

type ConductScore struct {
	db.StudentConductScore
	StudentID  string          `json:"student_id"`
	Name       string          `json:"name"`
	SourceData json.RawMessage `json:"source_data"`
}

func conductScoreView(row db.StudentConductScore, studentID, name string) ConductScore {
	return ConductScore{StudentConductScore: row, StudentID: studentID, Name: name, SourceData: json.RawMessage(row.SourceData)}
}

type ConductScorePage struct {
	Items      []ConductScore     `json:"items"`
	Pagination decisionPagination `json:"pagination"`
	// Set only when the chosen term holds no score at all: where the latest ones are.
	LatestTerm *TermRef `json:"latest_term"`
}

func (s *Service) ListConductScores(ctx context.Context, params db.ListConductScoresParams, page int32) (ConductScorePage, error) {
	params.ScopeAccountID = auth.ScopeAccountID(ctx)
	result := ConductScorePage{Items: []ConductScore{}}
	offset, err := decisionOffset(page, params.PageLimit)
	if err != nil {
		return result, err
	}
	if params.AcademicTermID != 0 && params.AcademicYearID == 0 {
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
	rows, err := q.ListConductScores(ctx, params)
	if err != nil {
		return result, err
	}
	count, err := q.CountConductScores(ctx, db.CountConductScoresParams{ScopeAccountID: params.ScopeAccountID, StudentCode: params.StudentCode, Search: params.Search, AcademicYearID: params.AcademicYearID, AcademicTermID: params.AcademicTermID, ClassCode: params.ClassCode})
	if err != nil {
		return result, err
	}
	for _, r := range rows {
		p := profile(r.Student, false)
		result.Items = append(result.Items, conductScoreView(r.StudentConductScore, p.StudentID, p.Name))
	}
	if count == 0 && params.AcademicTermID != 0 && params.StudentCode == "" {
		if result.LatestTerm, err = latestConductTerm(ctx, q, params); err != nil {
			return result, err
		}
	}
	result.Pagination = decisionPagination{page, params.PageLimit, count}
	return result, tx.Commit(ctx)
}

// latestConductTerm tells an empty term from a search without a match, then finds where the scores are.
func latestConductTerm(ctx context.Context, q *db.Queries, params db.ListConductScoresParams) (*TermRef, error) {
	if params.Search != "" {
		count, err := q.CountConductScores(ctx, db.CountConductScoresParams{ScopeAccountID: params.ScopeAccountID, AcademicYearID: params.AcademicYearID, AcademicTermID: params.AcademicTermID, ClassCode: params.ClassCode})
		if err != nil || count > 0 {
			return nil, err
		}
	}
	term, err := q.LatestConductScoreTerm(ctx, db.LatestConductScoreTermParams{ClassCode: params.ClassCode, ScopeAccountID: params.ScopeAccountID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &TermRef{AcademicYearID: term.AcademicYearID, AcademicTermID: term.AcademicTermID, YearStudy: term.YearCode, TermCode: term.TermCode}, nil
}

func (s *Service) GetConductScore(ctx context.Context, id int64) (ConductScore, error) {
	row, err := s.q.GetConductScore(ctx, db.GetConductScoreParams{ID: id, ScopeAccountID: auth.ScopeAccountID(ctx)})
	if err != nil {
		return ConductScore{}, err
	}
	p := profile(row.Student, false)
	return conductScoreView(row.StudentConductScore, p.StudentID, p.Name), nil
}

type ConductScoreHistoryItem struct {
	ID         int64              `json:"id"`
	Action     string             `json:"action"`
	BeforeData json.RawMessage    `json:"before_data"`
	AfterData  json.RawMessage    `json:"after_data"`
	AdminID    int16              `json:"admin_id"`
	RequestID  pgtype.Text        `json:"request_id"`
	OccurredAt pgtype.Timestamptz `json:"occurred_at"`
}
type ConductScoreHistoryPage struct {
	Items      []ConductScoreHistoryItem `json:"items"`
	Pagination decisionPagination        `json:"pagination"`
}

func (s *Service) ConductScoreHistory(ctx context.Context, id int64, page, size int32) (ConductScoreHistoryPage, error) {
	result := ConductScoreHistoryPage{Items: []ConductScoreHistoryItem{}}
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
	if _, err = q.GetConductScore(ctx, db.GetConductScoreParams{ID: id, ScopeAccountID: auth.ScopeAccountID(ctx)}); err != nil {
		return result, err
	}
	rows, err := q.ConductScoreHistory(ctx, db.ConductScoreHistoryParams{EntityID: id, Limit: size, Offset: offset})
	if err != nil {
		return result, err
	}
	count, err := q.CountConductScoreHistory(ctx, id)
	if err != nil {
		return result, err
	}
	for _, r := range rows {
		result.Items = append(result.Items, ConductScoreHistoryItem{r.ID, r.Action, r.BeforeData, r.AfterData, r.AdminID, r.RequestID, r.OccurredAt})
	}
	result.Pagination = decisionPagination{page, size, count}
	return result, tx.Commit(ctx)
}

func validateConductMetadata(meta ConductScoreMetadata) error {
	if !decisionYearPattern.MatchString(meta.YearStudy) {
		return invalid("YearStudy cần dạng YYYY-YYYY liên tiếp.")
	}
	start, _ := strconv.Atoi(meta.YearStudy[:4])
	end, _ := strconv.Atoi(meta.YearStudy[5:])
	if start < 1 || end != start+1 {
		return invalid("YearStudy cần dạng YYYY-YYYY liên tiếp.")
	}
	for _, value := range []string{meta.TermID, meta.ClassID} {
		if strings.TrimSpace(value) == "" || strings.ContainsRune(value, 0) || utf8.RuneCountInString(value) > 100 {
			return invalid("Mã học kỳ và lớp cần nội dung, tối đa 100 ký tự.")
		}
	}
	return nil
}

func parseConductScore(raw json.RawMessage, meta ConductScoreMetadata) (ConductScoreSource, error) {
	source := ConductScoreSource{ConductScoreMetadata: meta}
	var fields map[string]json.RawMessage
	if !utf8.Valid(raw) || json.Unmarshal(raw, &fields) != nil || fields == nil || len(fields) != 13 {
		return source, invalid("Mỗi dòng cần đủ đúng 13 trường S9.")
	}
	for _, key := range []string{"StudentScore", "ClassScore", "DepartmentScore", "LastScore"} {
		v, ok := fields[key]
		if !ok {
			return source, invalid("Thiếu trường điểm " + key)
		}
		v = bytes.TrimSpace(v)
		if bytes.Equal(v, []byte("null")) {
			continue
		}
		if len(v) == 0 || (v[0] != '-' && (v[0] < '0' || v[0] > '9')) {
			return source, invalid(key + " phải là số hoặc null.")
		}
		var n json.Number
		if json.Unmarshal(v, &n) != nil {
			return source, invalid(key + " phải là số hoặc null.")
		}
		if _, err := strconv.ParseFloat(n.String(), 64); err != nil {
			return source, invalid(key + " nằm ngoài khả năng biểu diễn số của ứng dụng.")
		}
	}
	for key, limit := range map[string]int{"StudentID": 100, "ClassStudentID": 100, "LastName": 500, "FirstName": 500, "BirthDay": 100, "UpdateDay": 100, "UpdateStaff": 500} {
		v, ok := fields[key]
		if !ok {
			return source, invalid("Thiếu trường " + key)
		}
		if (key == "BirthDay" || key == "UpdateDay" || key == "UpdateStaff") && bytes.Equal(bytes.TrimSpace(v), []byte("null")) {
			continue
		}
		var text string
		if len(v) == 0 || v[0] != '"' || json.Unmarshal(v, &text) != nil || strings.ContainsRune(text, 0) || utf8.RuneCountInString(text) > limit {
			return source, invalid("Trường " + key + " không đúng kiểu chuỗi hoặc quá dài.")
		}
		if (key == "StudentID" || key == "ClassStudentID") && strings.TrimSpace(text) == "" {
			return source, invalid("MSSV và lớp phải có nội dung.")
		}
	}
	if _, ok := fields["Orders"]; !ok || bytes.Equal(bytes.TrimSpace(fields["Orders"]), []byte("null")) {
		return source, invalid("Orders phải là số nguyên.")
	}
	if _, ok := fields["StatusID"]; !ok {
		return source, invalid("Thiếu StatusID.")
	}
	if json.Unmarshal(raw, &source) != nil || source.Orders < 0 || source.Orders > 9007199254740991 || (source.StatusID != nil && (*source.StatusID < -9007199254740991 || *source.StatusID > 9007199254740991)) {
		return source, invalid("Orders/StatusID phải là số nguyên trong giới hạn JSON chính xác.")
	}
	if strings.TrimSpace(source.ClassStudentID) != strings.TrimSpace(meta.ClassID) {
		return source, invalid("ClassStudentID không khớp lớp Id trong metadata.")
	}
	if source.BirthDay != nil && *source.BirthDay != "" {
		parsed, err := time.Parse("02/01/2006", *source.BirthDay)
		if err != nil || parsed.Format("02/01/2006") != *source.BirthDay {
			return source, invalid("BirthDay cần ngày hợp lệ dd/mm/yyyy hoặc rỗng/null.")
		}
	}
	return source, nil
}

type ConductScoreImportResult struct {
	Changes           []ConductScoreChange `json:"changes"`
	Total             int                  `json:"total"`
	Create            int                  `json:"create"`
	Update            int                  `json:"update"`
	Unchanged         int                  `json:"unchanged"`
	Errors            []Issue              `json:"errors"`
	Confirmed         bool                 `json:"confirmed"`
	PreviewToken      string               `json:"preview_token"`
	NeedsConfirmation bool                 `json:"needs_confirmation"`
}

func (s *Service) ImportConductScores(ctx context.Context, input ConductScoreImportInput, confirm bool, token, request string, actor int16) (ConductScoreImportResult, error) {
	rows := input.Rows
	result := ConductScoreImportResult{Total: len(rows), Errors: []Issue{}, Changes: []ConductScoreChange{}}
	if err := validateConductMetadata(input.Metadata); err != nil {
		return result, err
	}
	if rows == nil || len(rows) > 10000 {
		return result, invalid("Cần mảng JSON S9 tối đa 10.000 điểm rèn luyện.")
	}
	sources := make([]ConductScoreSource, len(rows))
	seen := map[string]bool{}
	for i, raw := range rows {
		source, err := parseConductScore(raw, input.Metadata)
		if err != nil {
			result.Errors = append(result.Errors, Issue{Row: i + 1, Message: strings.TrimPrefix(err.Error(), ErrInvalid.Error()+": ")})
			continue
		}
		key := strings.TrimSpace(source.StudentID)
		if seen[key] {
			result.Errors = append(result.Errors, Issue{Row: i + 1, Message: "Trùng MSSV trong cùng năm học/học kỳ."})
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
	// Both preview and confirm take this transaction lock before reading conduct scores.
	if err = q.SerializeConductScoreImports(ctx); err != nil {
		return result, err
	}
	yearID, err := q.ConductAcademicYearByCode(ctx, input.Metadata.YearStudy)
	if errors.Is(err, pgx.ErrNoRows) {
		return result, invalid("Năm học chưa có trong danh mục. Cần tạo danh mục trước khi nhập.")
	}
	if err != nil {
		return result, err
	}
	termID, err := q.ConductAcademicTermByCode(ctx, db.ConductAcademicTermByCodeParams{AcademicYearID: yearID, Code: strings.TrimSpace(input.Metadata.TermID)})
	if errors.Is(err, pgx.ErrNoRows) {
		return result, invalid("Học kỳ không thuộc năm học đã chọn hoặc chưa có trong danh mục.")
	}
	if err != nil {
		return result, err
	}
	class, err := q.StudentClassByCode(ctx, strings.TrimSpace(input.Metadata.ClassID))
	if errors.Is(err, pgx.ErrNoRows) {
		return result, invalid("Lớp chưa có trong danh mục. Cần tạo danh mục trước khi nhập.")
	}
	if err != nil {
		return result, err
	}
	type pending struct {
		source  ConductScoreSource
		student db.Student
		before  *db.StudentConductScore
		data    []byte
		changed bool
	}
	items := make([]pending, 0, len(sources))
	digest := sha256.New()
	metadataJSON, _ := json.Marshal(input.Metadata)
	_, _ = digest.Write(metadataJSON)
	relationJSON, _ := json.Marshal([3]int64{yearID, termID, class.ID})
	_, _ = digest.Write(relationJSON)
	for i, source := range sources {
		student, err := q.GetStudent(ctx, strings.TrimSpace(source.StudentID))
		if errors.Is(err, pgx.ErrNoRows) {
			result.Errors = append(result.Errors, Issue{Row: i + 1, Message: "MSSV chưa có hồ sơ; cần nhập hồ sơ sinh viên trước."})
			continue
		}
		if err != nil {
			return result, err
		}
		old, err := q.ConductScoreByKey(ctx, db.ConductScoreByKeyParams{StudentID: student.ID, AcademicTermID: termID})
		exists := err == nil
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return result, err
		}
		data, _ := json.Marshal(source)
		item := pending{source: source, student: student, data: data, changed: true}
		if exists {
			item.before = &old
			var oldSource ConductScoreSource
			if err = json.Unmarshal(old.SourceData, &oldSource); err != nil {
				return result, err
			}
			canonical, _ := json.Marshal(oldSource)
			item.changed = !bytes.Equal(canonical, data) || old.AcademicYearID != yearID || old.AcademicTermID != termID || old.StudentClassID != class.ID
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
			Source    ConductScoreSource
			StudentID int64
			Profile   Profile
			Before    *db.StudentConductScore
		}{source, student.ID, profile(student, false), item.before})
		_, _ = digest.Write(encoded)
		warnings := []string{}
		p := profile(student, false)
		sourceName := strings.Join(strings.Fields(source.LastName+" "+source.FirstName), " ")
		if p.Name != "" && p.Name != sourceName {
			warnings = append(warnings, "Họ tên trong file khác hồ sơ hiện tại: "+p.Name)
		}
		if source.BirthDay != nil && p.Birthday != "" && p.Birthday != *source.BirthDay {
			warnings = append(warnings, "Ngày sinh trong file khác hồ sơ hiện tại: "+p.Birthday)
		}
		if item.changed || len(warnings) > 0 {
			var beforeData json.RawMessage
			if item.before != nil {
				beforeData = item.before.SourceData
			}
			result.Changes = append(result.Changes, ConductScoreChange{i + 1, student.StudentID, beforeData, item.data, warnings})
		}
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
		next, err := q.SaveConductScore(ctx, db.SaveConductScoreParams{AcademicYearID: yearID, AcademicTermID: termID, StudentClassID: class.ID, StudentID: item.student.ID, YearStudy: source.YearStudy, TermID: strings.TrimSpace(source.TermID), ClassCode: strings.TrimSpace(source.ClassID), SourceData: item.data, ImportedBy: actor})
		if err != nil {
			return result, err
		}
		var before []byte
		action := "import_create"
		if item.before != nil {
			before, _ = json.Marshal(conductScoreView(*item.before, item.student.StudentID, ""))
			action = "import_update"
		}
		after, _ := json.Marshal(conductScoreView(next, item.student.StudentID, ""))
		if err = q.RecordConductScoreAudit(ctx, db.RecordConductScoreAuditParams{EntityID: next.ID, Action: action, BeforeData: before, AfterData: after, AdminID: actor, RequestID: pgtype.Text{String: request, Valid: request != ""}}); err != nil {
			return result, err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return result, err
	}
	result.Confirmed = true
	return result, nil
}
