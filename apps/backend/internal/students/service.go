package students

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/activityapi"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrInvalid = errors.New("invalid student data")

func invalid(message string) error { return fmt.Errorf("%w: %s", ErrInvalid, message) }

type Service struct {
	pool       *pgxpool.Pool
	q          *db.Queries
	activities activityapi.Source
}

func NewService(pool *pgxpool.Pool) *Service { return &Service{pool: pool, q: db.New(pool)} }

// WithActivities sets where activity data is read from; without it, it is unavailable.
func (s *Service) WithActivities(source activityapi.Source) *Service {
	s.activities = source
	return s
}

type Profile struct {
	StudentID              string             `json:"student_id"`
	StudentClassID         pgtype.Int8        `json:"student_class_id"`
	CohortID               pgtype.Int8        `json:"cohort_id"`
	Name                   string             `json:"name"`
	ClassCode              string             `json:"class_code"`
	CourseCode             string             `json:"course_code"`
	Status                 string             `json:"status"`
	StatusCode             string             `json:"status_code"`
	IsInClass              bool               `json:"is_in_class"`
	ProgramCode            string             `json:"program_code"`
	Birthday               string             `json:"birthday"`
	Gender                 string             `json:"gender"`
	CustomStudentPhone     string             `json:"custom_student_phone"`
	CustomTemporaryAddress string             `json:"custom_temporary_address"`
	CustomParentPhone      string             `json:"custom_parent_phone"`
	ImportedAt             pgtype.Timestamptz `json:"imported_at"`
	CustomUpdatedAt        pgtype.Timestamptz `json:"custom_updated_at"`
	Overview               map[string]any     `json:"overview,omitempty"`
	Detail                 map[string]any     `json:"detail,omitempty"`
}

func profile(s db.Student, full bool) Profile {
	var overview, detail map[string]any
	_ = json.Unmarshal(s.OverviewData, &overview)
	_ = json.Unmarshal(s.DetailData, &detail)
	get := func(keys ...string) string {
		for _, source := range []map[string]any{detail, overview} {
			for _, key := range keys {
				if v, ok := source[key].(string); ok && strings.TrimSpace(v) != "" {
					return strings.TrimSpace(v)
				}
			}
		}
		return ""
	}
	name := get("StudentNameWithoutID", "StudentName", "FirstName")
	name = strings.TrimSpace(strings.TrimPrefix(name, "["+s.StudentID+"]"))
	p := Profile{StudentID: s.StudentID, StudentClassID: s.StudentClassID, CohortID: s.CohortID, Name: name, ClassCode: get("ClassStudentID"), CourseCode: get("CourseID"), Status: get("StudyStatusName"), ProgramCode: get("StudyProgramID"), Birthday: get("Birthday", "BirthDay"), Gender: get("Genders", "Gender"), CustomStudentPhone: s.CustomStudentPhone, CustomTemporaryAddress: s.CustomTemporaryAddress, CustomParentPhone: s.CustomParentPhone, ImportedAt: s.ImportedAt, CustomUpdatedAt: s.CustomUpdatedAt}
	p.IsInClass = s.IsInClass
	p.StatusCode = get("StudyStatusID")
	if p.StatusCode == "" {
		p.StatusCode = "1"
	}
	if p.Status == "" {
		p.Status = "Còn học"
	}
	if !s.IsInClass {
		p.Status = "Không còn trong lớp"
		p.StatusCode = "not_in_class"
	}
	if full {
		p.Overview = overview
		p.Detail = detail
	}
	return p
}
func linkedProfile(student db.Student, classCode, cohortCode string, full bool) Profile {
	result := profile(student, full)
	if classCode != "" {
		result.ClassCode = classCode
	}
	if cohortCode != "" {
		result.CourseCode = cohortCode
	}
	return result
}

func getProfile(ctx context.Context, q *db.Queries, id string) (Profile, error) {
	row, err := q.GetStudentProfile(ctx, id)
	return linkedProfile(row.Student, row.LinkedClassCode, row.LinkedCohortCode, true), err
}

type StudentListItem struct {
	Profile
	NoteCount int64 `json:"note_count"`
}

func (s *Service) List(ctx context.Context, p db.ListStudentsParams) (any, error) {
	p.ScopeAccountID = auth.ScopeAccountID(ctx)
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	rows, err := q.ListStudents(ctx, p)
	if err != nil {
		return nil, err
	}
	total, err := q.CountStudents(ctx, db.CountStudentsParams{ScopeAccountID: p.ScopeAccountID, Search: p.Search, ClassCode: p.ClassCode, CourseCode: p.CourseCode, StatusCode: p.StatusCode})
	if err != nil {
		return nil, err
	}
	items := make([]StudentListItem, 0, len(rows))
	for _, r := range rows {
		items = append(items, StudentListItem{Profile: linkedProfile(r.Student, r.LinkedClassCode, r.LinkedCohortCode, false), NoteCount: r.NoteCount})
	}
	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	return map[string]any{"items": items, "pagination": map[string]any{"page": p.PageOffset/p.PageLimit + 1, "page_size": p.PageLimit, "total_count": total}}, nil
}

// StatusOption is one status of the student list filter (SPEC 21 §5.1).
type StatusOption struct {
	Code  string `json:"code"`
	Name  string `json:"name"`
	Count int64  `json:"count"`
}

func (s *Service) Statuses(ctx context.Context) ([]StatusOption, error) {
	rows, err := s.q.ListStudentStatuses(ctx, auth.ScopeAccountID(ctx))
	items := make([]StatusOption, 0, len(rows))
	for _, row := range rows {
		items = append(items, StatusOption{row.Code, row.Name, row.StudentCount})
	}
	return items, err
}
func (s *Service) Get(ctx context.Context, id string) (Profile, error) {
	return getProfile(ctx, s.q, id)
}
func (s *Service) History(ctx context.Context, id string) (any, error) {
	r, e := s.q.GetStudent(ctx, id)
	if e != nil {
		return nil, e
	}
	rows, e := s.q.StudentHistory(ctx, r.ID)
	items := make([]map[string]any, 0, len(rows))
	for _, row := range rows {
		items = append(items, map[string]any{
			"id": row.ID, "action": row.Action, "admin_id": row.AdminID,
			"request_id": row.RequestID, "occurred_at": row.OccurredAt,
			"before_data": json.RawMessage(row.BeforeData), "after_data": json.RawMessage(row.AfterData),
		})
	}
	return map[string]any{"items": items}, e
}
func audit(ctx context.Context, q *db.Queries, before *db.Student, after db.Student, action, request string, actor int16) error {
	snapshot := func(student db.Student) ([]byte, error) {
		value := profile(student, true)
		if student.StudentClassID.Valid || student.CohortID.Valid {
			codes, err := q.StudentRelationCodes(ctx, db.StudentRelationCodesParams{StudentClassID: student.StudentClassID, CohortID: student.CohortID})
			if err != nil {
				return nil, err
			}
			value = linkedProfile(student, codes.ClassCode, codes.CohortCode, true)
		}
		return json.Marshal(value)
	}
	var b []byte
	var err error
	if before != nil {
		b, err = snapshot(*before)
		if err != nil {
			return err
		}
	}
	a, err := snapshot(after)
	if err != nil {
		return err
	}
	return q.RecordStudentAudit(ctx, db.RecordStudentAuditParams{EntityID: after.ID, Action: action, BeforeData: b, AfterData: a, AdminID: actor, RequestID: pgtype.Text{String: request, Valid: request != ""}})
}

var phonePattern = regexp.MustCompile(`^\+?[0-9 () .-]+$`)

func ValidateContacts(fields map[string]json.RawMessage) (map[string]string, error) {
	if len(fields) == 0 {
		return nil, invalid("Cần cung cấp ít nhất một trường liên hệ.")
	}
	result := map[string]string{}
	for key, raw := range fields {
		max := 32
		switch key {
		case "custom_student_phone", "custom_parent_phone":
		case "custom_temporary_address":
			max = 1000
		default:
			return nil, invalid("Chỉ được sửa ba trường liên hệ riêng.")
		}
		var value string
		if strings.TrimSpace(string(raw)) == "null" || json.Unmarshal(raw, &value) != nil {
			return nil, invalid("Trường liên hệ phải là chuỗi; dùng chuỗi rỗng để xóa.")
		}
		value = strings.TrimSpace(value)
		if utf8.RuneCountInString(value) > max {
			return nil, invalid("Trường liên hệ vượt quá độ dài cho phép.")
		}
		if max == 32 && value != "" {
			digits := 0
			for _, c := range value {
				if c >= '0' && c <= '9' {
					digits++
				}
			}
			if !phonePattern.MatchString(value) || digits < 7 || digits > 15 {
				return nil, invalid("Số điện thoại cần 7–15 chữ số, có thể chứa +, khoảng trắng, dấu chấm, gạch nối hoặc ngoặc.")
			}
		}
		result[key] = value
	}
	return result, nil
}
func (s *Service) Update(ctx context.Context, id string, fields map[string]json.RawMessage, request string, actor int16) (Profile, error) {
	values, err := ValidateContacts(fields)
	if err != nil {
		return Profile{}, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Profile{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	old, err := q.LockStudent(ctx, id)
	if err != nil {
		return Profile{}, err
	}
	p := db.UpdateStudentContactsParams{StudentID: id, CustomStudentPhone: old.CustomStudentPhone, CustomTemporaryAddress: old.CustomTemporaryAddress, CustomParentPhone: old.CustomParentPhone}
	for k, v := range values {
		switch k {
		case "custom_student_phone":
			p.CustomStudentPhone = v
		case "custom_parent_phone":
			p.CustomParentPhone = v
		case "custom_temporary_address":
			p.CustomTemporaryAddress = v
		}
	}
	if p.CustomStudentPhone == old.CustomStudentPhone && p.CustomParentPhone == old.CustomParentPhone && p.CustomTemporaryAddress == old.CustomTemporaryAddress {
		return getProfile(ctx, q, id)
	}
	next, err := q.UpdateStudentContacts(ctx, p)
	if err != nil {
		return Profile{}, err
	}
	if err = audit(ctx, q, &old, next, "update_contacts", request, actor); err != nil {
		return Profile{}, err
	}
	result, err := getProfile(ctx, q, id)
	if err != nil {
		return Profile{}, err
	}
	err = tx.Commit(ctx)
	return result, err
}

type Issue struct {
	Row     int    `json:"row"`
	Message string `json:"message"`
}
type ImportOptions struct {
	ClassCodes     []string
	ConfirmMissing bool
	MissingToken   string
}

type MissingStudent struct {
	StudentID string `json:"student_id"`
	Name      string `json:"name"`
	ClassCode string `json:"class_code"`
}

type ImportResult struct {
	Total             int              `json:"total"`
	Create            int              `json:"create"`
	Update            int              `json:"update"`
	Unchanged         int              `json:"unchanged"`
	Errors            []Issue          `json:"errors"`
	Confirmed         bool             `json:"confirmed"`
	ClassCodes        []string         `json:"class_codes"`
	MissingStudents   []MissingStudent `json:"missing_students"`
	MissingToken      string           `json:"missing_token"`
	NeedsConfirmation bool             `json:"needs_confirmation"`
	MarkedAbsent      int              `json:"marked_absent"`
}
type sourceRow struct {
	id   string
	data map[string]any
}

func parseRow(raw json.RawMessage, detail bool) (sourceRow, error) {
	var data map[string]any
	if json.Unmarshal(raw, &data) != nil || data == nil {
		return sourceRow{}, invalid("Mỗi mục phải là object.")
	}
	delete(data, "PW")
	for k, v := range data {
		kind, ok := sourceFields[k]
		if !ok {
			return sourceRow{}, invalid("Trường không hỗ trợ: " + k)
		}
		if v == nil {
			continue
		}
		if k == "Gender" {
			if detail {
				if _, ok := v.(bool); !ok {
					return sourceRow{}, invalid("Gender chi tiết phải là boolean.")
				}
			} else {
				if _, ok := v.(string); !ok {
					return sourceRow{}, invalid("Gender tổng quan phải là chuỗi.")
				}
			}
			continue
		}
		valid := false
		switch kind {
		case "string":
			_, valid = v.(string)
		case "number":
			_, valid = v.(float64)
		case "boolean":
			_, valid = v.(bool)
		}
		if !valid {
			return sourceRow{}, invalid("Sai kiểu dữ liệu tại " + k)
		}
	}
	id, ok := data["StudentID"].(string)
	id = strings.TrimSpace(id)
	if !ok || id == "" || utf8.RuneCountInString(id) > 100 {
		return sourceRow{}, invalid("StudentID phải là chuỗi có 1–100 ký tự.")
	}
	data["StudentID"] = id
	for _, k := range []string{"BirthDay", "Birthday", "IssueDateIDCard"} {
		if v, ok := data[k].(string); ok && v != "" {
			if _, err := time.Parse("02/01/2006", v); err != nil {
				return sourceRow{}, invalid("Ngày không hợp lệ tại " + k + "; dùng dd/mm/yyyy.")
			}
		}
	}
	return sourceRow{id, data}, nil
}
func (s *Service) Import(ctx context.Context, kind string, rows []json.RawMessage, confirm bool, request string, actor int16, options ...ImportOptions) (ImportResult, error) {
	result := ImportResult{Total: len(rows), Errors: []Issue{}, ClassCodes: []string{}, MissingStudents: []MissingStudent{}}
	var option ImportOptions
	if len(options) > 0 {
		option = options[0]
	}
	selectedClasses := map[string]bool{}
	for _, code := range option.ClassCodes {
		code = strings.TrimSpace(code)
		if code == "" {
			return result, invalid("Mã lớp đối chiếu không được để trống.")
		}
		if !selectedClasses[code] {
			result.ClassCodes = append(result.ClassCodes, code)
			selectedClasses[code] = true
		}
	}
	sort.Strings(result.ClassCodes)
	if kind != "overview" && kind != "detail" {
		return result, invalid("Loại file phải là overview hoặc detail.")
	}
	if (len(rows) == 0 && len(result.ClassCodes) == 0) || len(rows) > 5000 {
		return result, invalid("Mỗi lần nhập cần 1–5000 hồ sơ.")
	}
	parsed := make([]sourceRow, 0, len(rows))
	seen := map[string]bool{}
	for i, raw := range rows {
		r, e := parseRow(raw, kind == "detail")
		if e != nil {
			result.Errors = append(result.Errors, Issue{i + 1, e.Error()})
			continue
		}
		if seen[r.id] {
			result.Errors = append(result.Errors, Issue{i + 1, "Trùng StudentID trong file."})
		}
		seen[r.id] = true
		parsed = append(parsed, r)
	}
	if len(result.Errors) > 0 {
		return result, nil
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	// Serialize imports and contact updates while comparing and writing the batch.
	if _, err = tx.Exec(ctx, "LOCK TABLE students IN SHARE ROW EXCLUSIVE MODE"); err != nil {
		return result, err
	}
	q := s.q.WithTx(tx)
	for _, code := range result.ClassCodes {
		if _, err := q.StudentClassByCode(ctx, code); errors.Is(err, pgx.ErrNoRows) {
			return result, invalid("Không tìm thấy lớp đối chiếu có code " + code)
		} else if err != nil {
			return result, err
		}
	}
	type pendingImport struct {
		before *db.Student
		params db.ImportStudentParams
	}
	pending := make([]pendingImport, 0, len(parsed))
	for index, r := range parsed {
		old, e := q.GetStudent(ctx, r.id)
		exists := e == nil
		if e != nil && !errors.Is(e, pgx.ErrNoRows) {
			return result, e
		}
		previous := old.OverviewData
		if kind == "detail" {
			previous = old.DetailData
		}
		merged := map[string]any{}
		if exists {
			_ = json.Unmarshal(previous, &merged)
		}
		for k, v := range r.data {
			merged[k] = v
		}
		data, _ := json.Marshal(merged)
		candidate := old
		candidate.StudentID = r.id
		if kind == "detail" {
			candidate.DetailData = data
		} else {
			candidate.OverviewData = data
		}
		var classID, cohortID pgtype.Int8
		classCode := profile(candidate, false).ClassCode
		if len(selectedClasses) > 0 && !selectedClasses[classCode] {
			result.Errors = append(result.Errors, Issue{index + 1, "Sinh viên phải thuộc một trong các lớp đã chọn để đối chiếu."})
			continue
		}
		isInClass := true
		if value, ok := r.data["IsInClass"].(bool); ok {
			isInClass = value
		}
		if classCode != "" {
			class, lookupErr := q.StudentClassByCode(ctx, classCode)
			if errors.Is(lookupErr, pgx.ErrNoRows) {
				result.Errors = append(result.Errors, Issue{index + 1, "ClassStudentID: không tìm thấy lớp có code " + classCode + ". Hãy nhập danh mục lớp trước."})
				continue
			}
			if lookupErr != nil {
				return result, lookupErr
			}
			classID = pgtype.Int8{Int64: class.ID, Valid: true}
			cohortID = pgtype.Int8{Int64: class.CohortID, Valid: true}
		}
		if exists {
			var prior map[string]any
			_ = json.Unmarshal(previous, &prior)
			canonical, _ := json.Marshal(prior)
			if string(canonical) == string(data) && old.StudentClassID == classID && old.CohortID == cohortID && old.IsInClass == isInClass {
				result.Unchanged++
				continue
			}
			result.Update++
		} else {
			result.Create++
		}
		if !confirm {
			continue
		}
		p := db.ImportStudentParams{StudentID: r.id, OverviewData: []byte(`{}`), DetailData: []byte(`{}`), IsDetail: kind == "detail", StudentClassID: classID, CohortID: cohortID, IsInClass: isInClass}
		if p.IsDetail {
			p.DetailData = data
		} else {
			p.OverviewData = data
		}
		var before *db.Student
		if exists {
			before = &old
		}
		pending = append(pending, pendingImport{before: before, params: p})
	}
	if len(result.Errors) > 0 {
		return result, nil
	}
	var absent []db.MissingStudentsInClassesRow
	if len(result.ClassCodes) > 0 {
		studentIDs := make([]string, 0, len(parsed))
		for _, row := range parsed {
			studentIDs = append(studentIDs, row.id)
		}
		var err error
		absent, err = q.MissingStudentsInClasses(ctx, db.MissingStudentsInClassesParams{ClassCodes: result.ClassCodes, StudentIds: studentIDs})
		if err != nil {
			return result, err
		}
		for _, row := range absent {
			p := linkedProfile(row.Student, row.LinkedClassCode, row.LinkedCohortCode, false)
			result.MissingStudents = append(result.MissingStudents, MissingStudent{StudentID: p.StudentID, Name: p.Name, ClassCode: p.ClassCode})
		}
		if len(absent) > 0 {
			encoded, err := json.Marshal(struct {
				Kind    string
				Classes []string
				Rows    []json.RawMessage
				Missing []MissingStudent
			}{kind, result.ClassCodes, rows, result.MissingStudents})
			if err != nil {
				return result, err
			}
			digest := sha256.Sum256(encoded)
			result.MissingToken = hex.EncodeToString(digest[:])
			result.NeedsConfirmation = true
			if confirm && (!option.ConfirmMissing || option.MissingToken != result.MissingToken) {
				return result, nil
			}
		}
	}
	for _, item := range pending {
		next, err := q.ImportStudent(ctx, item.params)
		if err != nil {
			return result, err
		}
		if err = audit(ctx, q, item.before, next, "import_"+kind, request, actor); err != nil {
			return result, err
		}
	}
	if confirm {
		for _, row := range absent {
			next, err := q.MarkStudentAbsent(ctx, row.Student.StudentID)
			if err != nil {
				return result, err
			}
			if err = audit(ctx, q, &row.Student, next, "mark_absent_from_class", request, actor); err != nil {
				return result, err
			}
			result.MarkedAbsent++
		}
		if err = tx.Commit(ctx); err != nil {
			return result, err
		}
		result.Confirmed = true
		result.NeedsConfirmation = false
	}
	return result, nil
}
