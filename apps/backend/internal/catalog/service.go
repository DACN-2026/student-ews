package catalog

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	dbgen "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrBadResource = errors.New("unknown catalog resource")
	ErrNotFound    = errors.New("catalog record not found")
	ErrConflict    = errors.New("catalog record conflicts with existing data")
)

type FieldError struct {
	Field   string `json:"field"`
	Message string `json:"message"`
}

type ValidationError struct{ Fields []FieldError }

func (e *ValidationError) Error() string { return "catalog validation failed" }

type Field struct {
	Name     string
	Kind     string
	Required bool
	Nullable bool
}

type Resource struct {
	Name        string
	Label       string
	Fields      []Field
	ParentField string
}

var resources = []Resource{
	{Name: "departments", Label: "Khoa", Fields: []Field{{Name: "code", Kind: "text", Required: true}, {Name: "name", Kind: "text", Required: true}}},
	{Name: "majors", Label: "Ngành", ParentField: "department_id", Fields: []Field{{Name: "department_id", Kind: "id", Required: true}, {Name: "code", Kind: "text", Required: true}, {Name: "name", Kind: "text", Required: true}}},
	{Name: "specializations", Label: "Chuyên ngành", ParentField: "major_id", Fields: []Field{{Name: "major_id", Kind: "id", Required: true}, {Name: "code", Kind: "text", Nullable: true}, {Name: "name", Kind: "text", Required: true}}},
	{Name: "cohorts", Label: "Khóa", Fields: []Field{{Name: "code", Kind: "text", Required: true}, {Name: "name", Kind: "text", Required: true}, {Name: "enroll_year", Kind: "int", Nullable: true}, {Name: "course_time", Kind: "text", Nullable: true}}},
	{Name: "student-classes", Label: "Lớp sinh hoạt", ParentField: "cohort_id", Fields: []Field{{Name: "cohort_id", Kind: "id", Required: true}, {Name: "code", Kind: "text", Required: true}, {Name: "name", Kind: "text", Required: true}}},
	{Name: "academic-years", Label: "Năm học", Fields: []Field{{Name: "code", Kind: "year", Required: true}}},
	{Name: "academic-terms", Label: "Học kỳ thực tế", ParentField: "academic_year_id", Fields: []Field{{Name: "academic_year_id", Kind: "id", Required: true}, {Name: "code", Kind: "text", Required: true}}},
	{Name: "graduate-levels", Label: "Trình độ đào tạo", Fields: []Field{{Name: "code", Kind: "text", Required: true}, {Name: "name", Kind: "text", Nullable: true}}},
	{Name: "study-types", Label: "Hình thức đào tạo", Fields: []Field{{Name: "code", Kind: "text", Required: true}, {Name: "name", Kind: "text", Nullable: true}}},
	{Name: "campuses", Label: "Cơ sở", Fields: []Field{{Name: "code", Kind: "text", Required: true}, {Name: "name", Kind: "text", Nullable: true}}},
}

var academicYearPattern = regexp.MustCompile(`^(\d{4})-(\d{4})$`)

type Service struct {
	pool    *pgxpool.Pool
	queries *dbgen.Queries
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool, queries: dbgen.New(pool)}
}

func Resources() []Resource {
	result := make([]Resource, len(resources))
	copy(result, resources)
	return result
}

func ParentFilterAllowed(name string) bool {
	resource, ok := resourceByName(name)
	return ok && resource.ParentField != ""
}

type ListParams struct {
	Page     int32
	PageSize int32
	Code     string
	Name     string
	ParentID int64
	// Assigned limits the student classes to those of the actor when the actor is an advisor only.
	Assigned bool
}

type Pagination struct {
	Page       int32 `json:"page"`
	PageSize   int32 `json:"page_size"`
	TotalCount int64 `json:"total_count"`
}

type Page struct {
	Items      []json.RawMessage `json:"items"`
	Pagination Pagination        `json:"pagination"`
}

type HistoryRecord struct {
	ID         int64           `json:"id"`
	Action     string          `json:"action"`
	BeforeData json.RawMessage `json:"before_data"`
	AfterData  json.RawMessage `json:"after_data"`
	AdminID    int16           `json:"admin_id"`
	RequestID  *string         `json:"request_id"`
	OccurredAt time.Time       `json:"occurred_at"`
}

type HistoryPage struct {
	Items      []HistoryRecord `json:"items"`
	Pagination Pagination      `json:"pagination"`
}

func (s *Service) List(ctx context.Context, resource string, params ListParams) (Page, error) {
	if _, ok := resourceByName(resource); !ok {
		return Page{}, ErrBadResource
	}
	filters := dbgen.ListCatalogRecordsParams{
		EntityType: resource, CodeFilter: nullableFilter(params.Code), NameFilter: nullableFilter(params.Name),
		PageOffset: (params.Page - 1) * params.PageSize, PageSize: params.PageSize,
	}
	countFilters := dbgen.CountCatalogRecordsParams{EntityType: resource, CodeFilter: filters.CodeFilter, NameFilter: filters.NameFilter}
	if params.ParentID > 0 {
		filters.ParentID = pgtype.Int8{Int64: params.ParentID, Valid: true}
		countFilters.ParentID = filters.ParentID
	}
	if scope := auth.ScopeAccountID(ctx); params.Assigned && resource == "student-classes" && scope.Valid {
		return s.listAssignedClasses(ctx, scope, filters, params)
	}
	items, err := s.queries.ListCatalogRecords(ctx, filters)
	if err != nil {
		return Page{}, fmt.Errorf("list catalog records: %w", err)
	}
	total, err := s.queries.CountCatalogRecords(ctx, countFilters)
	if err != nil {
		return Page{}, fmt.Errorf("count catalog records: %w", err)
	}
	page := Page{Items: make([]json.RawMessage, 0, len(items)), Pagination: Pagination{Page: params.Page, PageSize: params.PageSize, TotalCount: total}}
	for _, item := range items {
		page.Items = append(page.Items, json.RawMessage(item))
	}
	return page, nil
}

// listAssignedClasses is List for the student classes an advisor was ever assigned (SPEC 13 §4). A
// faculty has only tens of classes, so the matching records are read at once and paged here.
func (s *Service) listAssignedClasses(ctx context.Context, scope pgtype.Int2, filters dbgen.ListCatalogRecordsParams, params ListParams) (Page, error) {
	rows, err := s.pool.Query(ctx, "SELECT DISTINCT student_class_id FROM advisor_assignments WHERE account_id = $1", scope)
	if err != nil {
		return Page{}, fmt.Errorf("list assigned classes: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return Page{}, fmt.Errorf("list assigned classes: %w", err)
	}
	filters.PageOffset, filters.PageSize = 0, math.MaxInt32
	records, err := s.queries.ListCatalogRecords(ctx, filters)
	if err != nil {
		return Page{}, fmt.Errorf("list catalog records: %w", err)
	}
	assigned := []json.RawMessage{}
	for _, record := range records {
		var class struct {
			ID int64 `json:"id"`
		}
		if err := json.Unmarshal(record, &class); err != nil {
			return Page{}, fmt.Errorf("decode catalog record: %w", err)
		}
		if slices.Contains(ids, class.ID) {
			assigned = append(assigned, json.RawMessage(record))
		}
	}
	first := min(int(params.Page-1)*int(params.PageSize), len(assigned))
	last := min(first+int(params.PageSize), len(assigned))
	return Page{Items: assigned[first:last], Pagination: Pagination{Page: params.Page, PageSize: params.PageSize, TotalCount: int64(len(assigned))}}, nil
}

func (s *Service) Get(ctx context.Context, resource string, id int64) (json.RawMessage, error) {
	if _, ok := resourceByName(resource); !ok {
		return nil, ErrBadResource
	}
	data, err := s.queries.GetCatalogRecord(ctx, dbgen.GetCatalogRecordParams{EntityType: resource, ID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("get catalog record: %w", err)
	}
	return json.RawMessage(data), nil
}

func (s *Service) Create(ctx context.Context, resource string, raw map[string]json.RawMessage, requestID string, adminID int16) (json.RawMessage, error) {
	spec, ok := resourceByName(resource)
	if !ok {
		return nil, ErrBadResource
	}
	fields, err := parseFields(spec, raw, nil, true)
	if err != nil {
		return nil, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin catalog create: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := s.queries.WithTx(tx)
	data, err := createRecord(ctx, queries, resource, fields)
	if err != nil {
		return nil, mapDatabaseError(err)
	}
	var record map[string]any
	if err := json.Unmarshal(data, &record); err != nil {
		return nil, fmt.Errorf("decode created catalog record: %w", err)
	}
	if err := insertAuditEvent(ctx, queries, resource, numberID(record["id"]), "create", nil, data, adminID, requestID); err != nil {
		return nil, fmt.Errorf("record catalog creation: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit catalog creation: %w", err)
	}
	return json.RawMessage(data), nil
}

func (s *Service) Update(ctx context.Context, resource string, id int64, raw map[string]json.RawMessage, requestID string, adminID int16) (json.RawMessage, error) {
	spec, ok := resourceByName(resource)
	if !ok {
		return nil, ErrBadResource
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin catalog update: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := s.queries.WithTx(tx)
	before, err := queries.GetCatalogRecord(ctx, dbgen.GetCatalogRecordParams{EntityType: resource, ID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("read catalog record before update: %w", err)
	}
	var beforeMap map[string]any
	if err := json.Unmarshal(before, &beforeMap); err != nil {
		return nil, fmt.Errorf("decode catalog record before update: %w", err)
	}
	fields, err := parseFields(spec, raw, beforeMap, false)
	if err != nil {
		return nil, err
	}
	changed := false
	for _, field := range spec.Fields {
		if !jsonValuesEqual(beforeMap[field.Name], fields[field.Name]) {
			changed = true
		}
	}
	if !changed {
		if err := tx.Commit(ctx); err != nil {
			return nil, fmt.Errorf("commit unchanged catalog update: %w", err)
		}
		return json.RawMessage(before), nil
	}
	after, err := updateRecord(ctx, queries, resource, id, fields)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, mapDatabaseError(err)
	}
	if err := insertAuditEvent(ctx, queries, resource, id, "update", before, after, adminID, requestID); err != nil {
		return nil, fmt.Errorf("record catalog update: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit catalog update: %w", err)
	}
	return json.RawMessage(after), nil
}

func (s *Service) History(ctx context.Context, resource string, id int64, page, pageSize int32) (HistoryPage, error) {
	if _, ok := resourceByName(resource); !ok {
		return HistoryPage{}, ErrBadResource
	}
	if _, err := s.queries.GetCatalogRecord(ctx, dbgen.GetCatalogRecordParams{EntityType: resource, ID: id}); errors.Is(err, pgx.ErrNoRows) {
		return HistoryPage{}, ErrNotFound
	} else if err != nil {
		return HistoryPage{}, fmt.Errorf("check catalog record for history: %w", err)
	}
	params := dbgen.GetCatalogHistoryParams{EntityType: resource, EntityID: id, PageOffset: (page - 1) * pageSize, PageSize: pageSize}
	items, err := s.queries.GetCatalogHistory(ctx, params)
	if err != nil {
		return HistoryPage{}, fmt.Errorf("get catalog history: %w", err)
	}
	total, err := s.queries.CountCatalogHistory(ctx, dbgen.CountCatalogHistoryParams{EntityType: resource, EntityID: id})
	if err != nil {
		return HistoryPage{}, fmt.Errorf("count catalog history: %w", err)
	}
	result := HistoryPage{Items: make([]HistoryRecord, 0, len(items)), Pagination: Pagination{Page: page, PageSize: pageSize, TotalCount: total}}
	for _, item := range items {
		record := HistoryRecord{ID: item.ID, Action: item.Action, BeforeData: item.BeforeData, AfterData: item.AfterData, AdminID: item.AdminID, OccurredAt: item.OccurredAt.Time}
		if item.RequestID.Valid {
			record.RequestID = &item.RequestID.String
		}
		result.Items = append(result.Items, record)
	}
	return result, nil
}

func (s *Service) CurrentTerm(ctx context.Context) (json.RawMessage, bool, error) {
	data, err := s.queries.GetCurrentAcademicTerm(ctx)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, fmt.Errorf("get current academic term: %w", err)
	}
	return json.RawMessage(data), true, nil
}

func (s *Service) SetCurrentTerm(ctx context.Context, id int64, requestID string, adminID int16) (json.RawMessage, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin current term update: %w", err)
	}
	defer tx.Rollback(ctx)
	queries := s.queries.WithTx(tx)
	if err := queries.AcquireCurrentTermLock(ctx); err != nil {
		return nil, fmt.Errorf("lock current term update: %w", err)
	}
	old, oldErr := queries.GetCurrentAcademicTerm(ctx)
	if oldErr != nil && !errors.Is(oldErr, pgx.ErrNoRows) {
		return nil, fmt.Errorf("read current term: %w", oldErr)
	}
	var oldID int64
	if oldErr == nil {
		var oldRecord map[string]any
		if err := json.Unmarshal(old, &oldRecord); err != nil {
			return nil, fmt.Errorf("decode current term: %w", err)
		}
		oldID = numberID(oldRecord["id"])
		if oldID == id {
			if err := tx.Commit(ctx); err != nil {
				return nil, fmt.Errorf("commit unchanged current term: %w", err)
			}
			return json.RawMessage(old), nil
		}
	}
	if _, err := queries.ClearCurrentAcademicTerm(ctx); err != nil {
		return nil, fmt.Errorf("clear current academic term: %w", err)
	}
	if oldID > 0 {
		oldAfter, err := queries.GetCatalogRecord(ctx, dbgen.GetCatalogRecordParams{EntityType: "academic-terms", ID: oldID})
		if err != nil {
			return nil, fmt.Errorf("read old term after clearing current flag: %w", err)
		}
		if err := insertAuditEvent(ctx, queries, "academic-terms", oldID, "unset_current", old, oldAfter, adminID, requestID); err != nil {
			return nil, fmt.Errorf("record previous current term: %w", err)
		}
	}
	beforeNew, err := queries.GetCatalogRecord(ctx, dbgen.GetCatalogRecordParams{EntityType: "academic-terms", ID: id})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("read target term: %w", err)
	}
	updated, err := queries.SetCurrentAcademicTerm(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, mapDatabaseError(err)
	}
	if err := insertAuditEvent(ctx, queries, "academic-terms", id, "set_current", beforeNew, updated.Data, adminID, requestID); err != nil {
		return nil, fmt.Errorf("record current term: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit current term update: %w", err)
	}
	return json.RawMessage(updated.Data), nil
}

func createRecord(ctx context.Context, q *dbgen.Queries, resource string, f map[string]any) ([]byte, error) {
	switch resource {
	case "departments":
		row, err := q.CreateDepartment(ctx, dbgen.CreateDepartmentParams{Code: f["code"].(string), Name: f["name"].(string)})
		return row.Data, err
	case "majors":
		row, err := q.CreateMajor(ctx, dbgen.CreateMajorParams{DepartmentID: f["department_id"].(int64), Code: f["code"].(string), Name: f["name"].(string)})
		return row.Data, err
	case "specializations":
		row, err := q.CreateSpecialization(ctx, dbgen.CreateSpecializationParams{MajorID: f["major_id"].(int64), Code: pgText(f["code"]), Name: f["name"].(string)})
		return row.Data, err
	case "cohorts":
		row, err := q.CreateCohort(ctx, dbgen.CreateCohortParams{Code: f["code"].(string), Name: f["name"].(string), EnrollYear: pgInt4(f["enroll_year"]), CourseTime: pgText(f["course_time"])})
		return row.Data, err
	case "student-classes":
		row, err := q.CreateStudentClass(ctx, dbgen.CreateStudentClassParams{CohortID: f["cohort_id"].(int64), Code: f["code"].(string), Name: f["name"].(string)})
		return row.Data, err
	case "academic-years":
		row, err := q.CreateAcademicYear(ctx, f["code"].(string))
		return row.Data, err
	case "academic-terms":
		row, err := q.CreateAcademicTerm(ctx, dbgen.CreateAcademicTermParams{AcademicYearID: f["academic_year_id"].(int64), Code: f["code"].(string)})
		return row.Data, err
	case "graduate-levels":
		row, err := q.CreateGraduateLevel(ctx, dbgen.CreateGraduateLevelParams{Code: f["code"].(string), Name: pgText(f["name"])})
		return row.Data, err
	case "study-types":
		row, err := q.CreateStudyType(ctx, dbgen.CreateStudyTypeParams{Code: f["code"].(string), Name: pgText(f["name"])})
		return row.Data, err
	case "campuses":
		row, err := q.CreateCampus(ctx, dbgen.CreateCampusParams{Code: f["code"].(string), Name: pgText(f["name"])})
		return row.Data, err
	default:
		return nil, ErrBadResource
	}
}

func updateRecord(ctx context.Context, q *dbgen.Queries, resource string, id int64, f map[string]any) ([]byte, error) {
	switch resource {
	case "departments":
		row, err := q.UpdateDepartment(ctx, dbgen.UpdateDepartmentParams{ID: id, Code: f["code"].(string), Name: f["name"].(string)})
		return row.Data, err
	case "majors":
		row, err := q.UpdateMajor(ctx, dbgen.UpdateMajorParams{ID: id, DepartmentID: f["department_id"].(int64), Code: f["code"].(string), Name: f["name"].(string)})
		return row.Data, err
	case "specializations":
		row, err := q.UpdateSpecialization(ctx, dbgen.UpdateSpecializationParams{ID: id, MajorID: f["major_id"].(int64), Code: pgText(f["code"]), Name: f["name"].(string)})
		return row.Data, err
	case "cohorts":
		row, err := q.UpdateCohort(ctx, dbgen.UpdateCohortParams{ID: id, Code: f["code"].(string), Name: f["name"].(string), EnrollYear: pgInt4(f["enroll_year"]), CourseTime: pgText(f["course_time"])})
		return row.Data, err
	case "student-classes":
		row, err := q.UpdateStudentClass(ctx, dbgen.UpdateStudentClassParams{ID: id, CohortID: f["cohort_id"].(int64), Code: f["code"].(string), Name: f["name"].(string)})
		return row.Data, err
	case "academic-years":
		row, err := q.UpdateAcademicYear(ctx, dbgen.UpdateAcademicYearParams{ID: id, Code: f["code"].(string)})
		return row.Data, err
	case "academic-terms":
		row, err := q.UpdateAcademicTerm(ctx, dbgen.UpdateAcademicTermParams{ID: id, AcademicYearID: f["academic_year_id"].(int64), Code: f["code"].(string)})
		return row.Data, err
	case "graduate-levels":
		row, err := q.UpdateGraduateLevel(ctx, dbgen.UpdateGraduateLevelParams{ID: id, Code: f["code"].(string), Name: pgText(f["name"])})
		return row.Data, err
	case "study-types":
		row, err := q.UpdateStudyType(ctx, dbgen.UpdateStudyTypeParams{ID: id, Code: f["code"].(string), Name: pgText(f["name"])})
		return row.Data, err
	case "campuses":
		row, err := q.UpdateCampus(ctx, dbgen.UpdateCampusParams{ID: id, Code: f["code"].(string), Name: pgText(f["name"])})
		return row.Data, err
	default:
		return nil, ErrBadResource
	}
}

func insertAuditEvent(ctx context.Context, q *dbgen.Queries, resource string, id int64, action string, before, after []byte, adminID int16, requestID string) error {
	return q.InsertAuditEvent(ctx, dbgen.InsertAuditEventParams{
		EntityType: pgtype.Text{String: resource, Valid: true}, EntityID: id, Action: action, BeforeData: before, AfterData: after,
		AdminID:   adminID,
		RequestID: pgtype.Text{String: requestID, Valid: requestID != ""},
	})
}

func parseFields(spec Resource, raw map[string]json.RawMessage, base map[string]any, creating bool) (map[string]any, error) {
	known := make(map[string]Field, len(spec.Fields))
	for _, field := range spec.Fields {
		known[field.Name] = field
	}
	for key := range raw {
		if _, ok := known[key]; !ok {
			return nil, validation(key, "Trường không được hỗ trợ cho danh mục này.")
		}
	}
	values := make(map[string]any, len(spec.Fields))
	for _, field := range spec.Fields {
		if existing, ok := base[field.Name]; ok {
			values[field.Name] = normalizeExisting(field, existing)
		}
		encoded, present := raw[field.Name]
		if !present {
			if creating && field.Required {
				return nil, validation(field.Name, "Trường này bắt buộc.")
			}
			if _, ok := values[field.Name]; !ok && field.Nullable {
				values[field.Name] = nil
			}
			continue
		}
		value, err := parseField(field, encoded)
		if err != nil {
			return nil, err
		}
		values[field.Name] = value
	}
	for _, field := range spec.Fields {
		value := values[field.Name]
		if value == nil {
			if !field.Nullable {
				return nil, validation(field.Name, "Trường này không được để trống.")
			}
			continue
		}
		if field.Kind == "year" {
			parts := academicYearPattern.FindStringSubmatch(value.(string))
			if parts == nil {
				return nil, validation(field.Name, "Năm học phải có dạng YYYY-YYYY.")
			}
			start, _ := strconv.Atoi(parts[1])
			end, _ := strconv.Atoi(parts[2])
			if end != start+1 {
				return nil, validation(field.Name, "Hai năm trong khoảng phải liên tiếp.")
			}
		}
		if field.Kind == "int" {
			integer := value.(int64)
			if field.Name == "enroll_year" && (integer < 1900 || integer > 9999) {
				return nil, validation(field.Name, "Năm nhập học phải từ 1900 đến 9999.")
			}
		}
	}
	return values, nil
}

func parseField(field Field, raw json.RawMessage) (any, error) {
	if string(raw) == "null" {
		if field.Nullable {
			return nil, nil
		}
		return nil, validation(field.Name, "Trường này không được để trống.")
	}
	switch field.Kind {
	case "text", "year":
		var value string
		if err := json.Unmarshal(raw, &value); err != nil {
			return nil, validation(field.Name, "Giá trị phải là chuỗi.")
		}
		value = strings.TrimSpace(value)
		if value == "" {
			if field.Nullable {
				return nil, nil
			}
			return nil, validation(field.Name, "Trường này không được để trống.")
		}
		return value, nil
	case "id", "int":
		var number json.Number
		decoder := json.NewDecoder(strings.NewReader(string(raw)))
		decoder.UseNumber()
		if err := decoder.Decode(&number); err != nil {
			return nil, validation(field.Name, "Giá trị phải là số nguyên.")
		}
		value, err := strconv.ParseInt(number.String(), 10, 64)
		if err != nil || value < 0 || (field.Kind == "id" && value == 0) {
			return nil, validation(field.Name, "Giá trị phải là số nguyên dương.")
		}
		return value, nil
	default:
		return nil, validation(field.Name, "Kiểu dữ liệu không được hỗ trợ.")
	}
}

func normalizeExisting(field Field, value any) any {
	if value == nil {
		return nil
	}
	switch field.Kind {
	case "id", "int":
		return numberID(value)
	case "text", "year":
		return fmt.Sprint(value)
	default:
		return value
	}
}

func jsonValuesEqual(left, right any) bool {
	leftJSON, leftErr := json.Marshal(left)
	rightJSON, rightErr := json.Marshal(right)
	return leftErr == nil && rightErr == nil && string(leftJSON) == string(rightJSON)
}

func validation(field, message string) error {
	return &ValidationError{Fields: []FieldError{{Field: field, Message: message}}}
}

func nullableFilter(value string) pgtype.Text {
	if strings.TrimSpace(value) == "" {
		return pgtype.Text{}
	}
	return pgtype.Text{String: strings.TrimSpace(value), Valid: true}
}

func pgText(value any) pgtype.Text {
	if value == nil {
		return pgtype.Text{}
	}
	return pgtype.Text{String: value.(string), Valid: true}
}

func pgInt4(value any) pgtype.Int4 {
	if value == nil {
		return pgtype.Int4{}
	}
	return pgtype.Int4{Int32: int32(value.(int64)), Valid: true}
}

func numberID(value any) int64 {
	switch typed := value.(type) {
	case json.Number:
		result, _ := typed.Int64()
		return result
	case float64:
		return int64(typed)
	case int64:
		return typed
	case int:
		return int64(typed)
	default:
		return 0
	}
}

func stringValue(value any) string {
	if value == nil {
		return ""
	}
	return fmt.Sprint(value)
}

func resourceByName(name string) (Resource, bool) {
	for _, resource := range resources {
		if resource.Name == name {
			return resource, true
		}
	}
	return Resource{}, false
}

func mapDatabaseError(err error) error {
	var pgError *pgconn.PgError
	if errors.As(err, &pgError) {
		switch pgError.Code {
		case "23505", "23503", "23514", "40001", "40P01":
			return ErrConflict
		}
	}
	return fmt.Errorf("catalog database operation: %w", err)
}
