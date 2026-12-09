package catalog

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	dbgen "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type ImportIssue struct {
	Row     int    `json:"row"`
	Field   string `json:"field"`
	Message string `json:"message"`
}

type ImportResult struct {
	Total     int           `json:"total"`
	Create    int           `json:"create"`
	Unchanged int           `json:"unchanged"`
	Errors    []ImportIssue `json:"errors"`
}

type importRecord struct {
	fields map[string]any
}

var parentCatalogs = map[string]struct {
	field string
	table string
}{
	"majors":          {"department_id", "departments"},
	"specializations": {"major_id", "majors"},
	"student-classes": {"cohort_id", "cohorts"},
	"academic-terms":  {"academic_year_id", "academic_years"},
}

var importTables = map[string]string{
	"departments": "departments", "majors": "majors", "specializations": "specializations",
	"cohorts": "cohorts", "student-classes": "student_classes", "academic-years": "academic_years",
	"academic-terms": "academic_terms", "graduate-levels": "graduate_levels",
	"study-types": "study_types", "campuses": "campuses",
}

// Import evaluates the whole file against one database snapshot. Confirm writes
// only after every row has passed validation and comparison.
func (s *Service) Import(ctx context.Context, resource string, rows []json.RawMessage, confirm bool, requestID string, adminID int16) (ImportResult, error) {
	spec, ok := resourceByName(resource)
	if !ok {
		return ImportResult{}, ErrBadResource
	}
	result := ImportResult{Total: len(rows), Errors: []ImportIssue{}}
	if len(rows) == 0 || len(rows) > 1000 {
		result.Errors = append(result.Errors, ImportIssue{Field: "body", Message: "File phải có từ 1 đến 1000 mục."})
		return result, nil
	}
	options := pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}
	if confirm {
		options = pgx.TxOptions{IsoLevel: pgx.Serializable}
	}
	tx, err := s.pool.BeginTx(ctx, options)
	if err != nil {
		return ImportResult{}, fmt.Errorf("begin catalog import: %w", err)
	}
	defer tx.Rollback(ctx)
	planned := make([]importRecord, 0, len(rows))
	seen := make(map[string]bool, len(rows))
	for index, raw := range rows {
		var fields map[string]json.RawMessage
		if err := json.Unmarshal(raw, &fields); err != nil || fields == nil {
			result.Errors = append(result.Errors, ImportIssue{Row: index + 1, Field: "body", Message: "Mục phải là object JSON."})
			continue
		}
		parent, hasParent := parentCatalogs[resource]
		if hasParent {
			parentCodeField := strings.TrimSuffix(parent.field, "_id") + "_code"
			encoded, exists := fields[parentCodeField]
			if !exists {
				result.Errors = append(result.Errors, ImportIssue{Row: index + 1, Field: parentCodeField, Message: "Mã mục cha là bắt buộc."})
				continue
			}
			var parentCode string
			if json.Unmarshal(encoded, &parentCode) != nil || strings.TrimSpace(parentCode) == "" {
				result.Errors = append(result.Errors, ImportIssue{Row: index + 1, Field: parentCodeField, Message: "Mã mục cha phải là chuỗi không rỗng."})
				continue
			}
			var parentID int64
			err := tx.QueryRow(ctx, "SELECT id FROM "+parent.table+" WHERE code = $1", strings.TrimSpace(parentCode)).Scan(&parentID)
			if errors.Is(err, pgx.ErrNoRows) {
				result.Errors = append(result.Errors, ImportIssue{Row: index + 1, Field: parentCodeField, Message: "Không tìm thấy mục cha."})
				continue
			}
			if err != nil {
				return ImportResult{}, fmt.Errorf("resolve import parent: %w", err)
			}
			delete(fields, parentCodeField)
			fields[parent.field] = json.RawMessage(fmt.Sprint(parentID))
		}
		values, err := parseFields(spec, fields, nil, true)
		if err != nil {
			var validation *ValidationError
			if errors.As(err, &validation) {
				for _, field := range validation.Fields {
					result.Errors = append(result.Errors, ImportIssue{Row: index + 1, Field: field.Field, Message: field.Message})
				}
				continue
			}
			return ImportResult{}, err
		}
		code, _ := values["code"].(string)
		if code == "" {
			result.Errors = append(result.Errors, ImportIssue{Row: index + 1, Field: "code", Message: "Import yêu cầu mã không rỗng."})
			continue
		}
		key := code
		if resource == "academic-terms" {
			key = fmt.Sprintf("%d:%s", values["academic_year_id"], code)
		}
		if seen[key] {
			result.Errors = append(result.Errors, ImportIssue{Row: index + 1, Field: "code", Message: "Mã bị lặp trong file."})
			continue
		}
		seen[key] = true
		query := "SELECT to_jsonb(t) FROM " + importTables[resource] + " t WHERE code = $1"
		args := []any{code}
		if resource == "academic-terms" {
			query += " AND academic_year_id = $2"
			args = append(args, values["academic_year_id"])
		}
		if confirm {
			query += " FOR UPDATE"
		}
		var existing []byte
		err = tx.QueryRow(ctx, query, args...).Scan(&existing)
		if err == nil {
			var current map[string]any
			if err := json.Unmarshal(existing, &current); err != nil {
				return ImportResult{}, fmt.Errorf("decode catalog import comparison: %w", err)
			}
			matches := true
			for _, field := range spec.Fields {
				if !jsonValuesEqual(normalizeExisting(field, current[field.Name]), values[field.Name]) {
					matches = false
					break
				}
			}
			if matches {
				result.Unchanged++
			} else {
				result.Errors = append(result.Errors, ImportIssue{Row: index + 1, Field: "code", Message: "Mã đã tồn tại với dữ liệu khác."})
			}
			continue
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return ImportResult{}, mapDatabaseError(err)
		}
		result.Create++
		planned = append(planned, importRecord{fields: values})
	}
	if len(result.Errors) > 0 || !confirm {
		return result, nil
	}
	queries := dbgen.New(tx)
	for _, item := range planned {
		data, err := createRecord(ctx, queries, resource, item.fields)
		if err != nil {
			return ImportResult{}, mapDatabaseError(err)
		}
		var created struct {
			ID int64 `json:"id"`
		}
		if err := json.Unmarshal(data, &created); err != nil {
			return ImportResult{}, fmt.Errorf("decode imported catalog record: %w", err)
		}
		if err := insertAuditEvent(ctx, queries, resource, created.ID, "create", nil, data, adminID, requestID); err != nil {
			return ImportResult{}, fmt.Errorf("audit imported catalog record: %w", err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "40001" {
			return ImportResult{}, ErrConflict
		}
		return ImportResult{}, fmt.Errorf("commit catalog import: %w", err)
	}
	return result, nil
}
