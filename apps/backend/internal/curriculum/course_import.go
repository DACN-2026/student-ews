package curriculum

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"strings"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
)

type StandardCourse struct {
	Code    string   `json:"canonical_code"`
	Name    string   `json:"canonical_name"`
	Credits *float64 `json:"credits"`
}
type CourseImportRequest struct {
	FrameworkID int64           `json:"framework_version_id,omitempty"`
	Source      json.RawMessage `json:"source,omitempty"`
	Token       string          `json:"preview_token,omitempty"`
}
type CourseImportIssue struct {
	Row     int    `json:"row"`
	Code    string `json:"code"`
	Message string `json:"message"`
}
type CourseChange struct {
	StandardCourse
	Action string          `json:"action"`
	Before *StandardCourse `json:"before,omitempty"`
}
type CourseImportResult struct {
	Total     int                 `json:"total"`
	Unique    int                 `json:"unique"`
	Create    int                 `json:"create"`
	Update    int                 `json:"update"`
	Unchanged int                 `json:"unchanged"`
	Skipped   int                 `json:"skipped"`
	LinkCount int                 `json:"link_count"`
	Notice    string              `json:"notice,omitempty"`
	Errors    []CourseImportIssue `json:"errors"`
	Changes   []CourseChange      `json:"changes"`
	Token     string              `json:"preview_token"`
	Confirmed bool                `json:"confirmed"`
}

func collectStandardCourses(rows []StandardCourse) ([]StandardCourse, []CourseImportIssue) {
	result := []StandardCourse{}
	issues := []CourseImportIssue{}
	seen := map[string]StandardCourse{}
	for index, row := range rows {
		row.Code = strings.TrimSpace(row.Code)
		row.Name = strings.TrimSpace(row.Name)
		if row.Code == "" || row.Name == "" || strings.ContainsAny(row.Code, "/\x00") || strings.ContainsRune(row.Name, 0) || row.Credits == nil || *row.Credits < 0 || math.IsInf(*row.Credits, 0) || math.IsNaN(*row.Credits) {
			issues = append(issues, CourseImportIssue{index + 1, row.Code, "Mã, tên và tín chỉ hợp lệ là bắt buộc; không nhập mã nhóm lựa chọn."})
			continue
		}
		if prior, exists := seen[row.Code]; exists {
			if prior.Name != row.Name || *prior.Credits != *row.Credits {
				issues = append(issues, CourseImportIssue{index + 1, row.Code, "Cùng mã có tên hoặc tổng tín chỉ khác nhau trong bản nhập."})
			}
			continue
		}
		seen[row.Code] = row
		result = append(result, row)
	}
	sort.Slice(result, func(i, j int) bool { return result[i].Code < result[j].Code })
	return result, issues
}
func parseStandardCourses(source []byte) ([]StandardCourse, int, error) {
	source = bytes.TrimSpace(source)
	if len(source) == 0 || len(source) > 10<<20 {
		return nil, 0, invalid("Tệp phải có nội dung và không vượt 10 MiB.")
	}
	var rows []StandardCourse
	if source[0] == '[' {
		if err := json.Unmarshal(source, &rows); err != nil {
			return nil, 0, invalid("Danh sách học phần chuẩn không đúng định dạng.")
		}
		return rows, 0, nil
	}
	var head struct {
		Schema  string           `json:"schema_version"`
		Kind    string           `json:"kind"`
		Courses []StandardCourse `json:"courses"`
	}
	if err := json.Unmarshal(source, &head); err != nil {
		return nil, 0, invalid("JSON học phần chuẩn không hợp lệ.")
	}
	if head.Schema == "standard-courses.v1" {
		return head.Courses, 0, nil
	}
	if head.Schema != "curriculum.v1" || head.Kind != "FRAMEWORK" {
		return nil, 0, invalid("Chọn tệp khung curriculum.v1 hoặc danh sách standard-courses.v1; CTĐT áp dụng không phải danh mục học phần chuẩn.")
	}
	var frame struct {
		Items []struct {
			Code    string   `json:"course_code"`
			Name    string   `json:"course_name"`
			Credits *float64 `json:"credits"`
			RowType string   `json:"row_type"`
		} `json:"items"`
	}
	if err := json.Unmarshal(source, &frame); err != nil {
		return nil, 0, invalid("Tệp khung không hợp lệ.")
	}
	skipped := 0
	for _, item := range frame.Items {
		if item.RowType == "GROUP_PLACEHOLDER" || strings.Contains(item.Code, "/") {
			skipped++
			continue
		}
		rows = append(rows, StandardCourse{item.Code, item.Name, item.Credits})
	}
	return rows, skipped, nil
}
func standardCoursesFromFramework(d Document) ([]StandardCourse, int) {
	rows := []StandardCourse{}
	skipped := 0
	for _, item := range d.Items {
		if item.RowType == "GROUP_PLACEHOLDER" || strings.Contains(item.Code, "/") {
			skipped++
			continue
		}
		credits := item.Credits
		rows = append(rows, StandardCourse{item.Code, item.Name, &credits})
	}
	return rows, skipped
}
func standardCourseView(row db.Course) StandardCourse {
	var credits *float64
	if row.Credits.Valid {
		value, err := row.Credits.Float64Value()
		if err == nil && value.Valid {
			credits = &value.Float64
		}
	}
	return StandardCourse{row.CanonicalCode, row.CanonicalName, credits}
}
func sameStandardCourse(a, b StandardCourse) bool {
	return a.Code == b.Code && a.Name == b.Name && a.Credits != nil && b.Credits != nil && *a.Credits == *b.Credits
}
func (s *Service) ImportCourses(ctx context.Context, r CourseImportRequest, confirm bool, actor int16, requestID string) (CourseImportResult, error) {
	result := CourseImportResult{Errors: []CourseImportIssue{}, Changes: []CourseChange{}}
	hasFile := len(bytes.TrimSpace(r.Source)) > 0
	if r.FrameworkID < 0 || (r.FrameworkID > 0) == hasFile {
		return result, invalid("Chọn một khung đã có hoặc một tệp JSON để nhập học phần chuẩn.")
	}
	options := pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}
	if confirm {
		options = pgx.TxOptions{IsoLevel: pgx.Serializable}
	}
	tx, err := s.pool.BeginTx(ctx, options)
	if err != nil {
		return result, err
	}
	defer tx.Rollback(ctx)
	if confirm {
		if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(360,15)"); err != nil {
			return result, err
		}
	}
	q := db.New(tx)
	var framework db.CurriculumVersion
	var rows []StandardCourse
	if r.FrameworkID > 0 {
		if confirm {
			framework, err = q.LockCurriculumVersion(ctx, r.FrameworkID)
		} else {
			framework, err = q.GetCurriculumVersion(ctx, r.FrameworkID)
		}
		if err == pgx.ErrNoRows {
			return result, invalid("Không tìm thấy khung chương trình.")
		}
		if err != nil {
			return result, err
		}
		if framework.Kind != "FRAMEWORK" {
			return result, invalid("Chỉ lấy học phần chuẩn từ khung chương trình.")
		}
		d, err := document(framework)
		if err != nil {
			return result, err
		}
		rows, result.Skipped = standardCoursesFromFramework(d)
		if framework.Status != "DRAFT" {
			result.Notice = "Chỉ nhập danh mục chuẩn; không thay liên kết trong phiên bản khung đã duyệt/công bố."
		}
	} else {
		rows, result.Skipped, err = parseStandardCourses(r.Source)
		if err != nil {
			return result, err
		}
	}
	result.Total = len(rows) + result.Skipped
	if len(rows) == 0 || len(rows) > 10000 {
		return result, invalid("Danh sách phải có từ 1 đến 10.000 học phần.")
	}
	candidates, issues := collectStandardCourses(rows)
	result.Errors = issues
	result.Unique = len(candidates)
	existing, err := q.ListStandardCourses(ctx)
	if err != nil {
		return result, err
	}
	catalog := map[string]db.Course{}
	for _, course := range existing {
		catalog[course.CanonicalCode] = course
	}
	for _, course := range candidates {
		change := CourseChange{StandardCourse: course}
		if current, found := catalog[course.Code]; !found {
			change.Action = "CREATE"
			result.Create++
		} else {
			before := standardCourseView(current)
			change.Before = &before
			if sameStandardCourse(before, course) {
				change.Action = "UNCHANGED"
				result.Unchanged++
			} else {
				change.Action = "UPDATE"
				result.Update++
			}
		}
		result.Changes = append(result.Changes, change)
	}
	var items []db.CurriculumItem
	if framework.ID > 0 && framework.Status == "DRAFT" {
		items, err = q.ListCurriculumItems(ctx, framework.ID)
		if err != nil {
			return result, err
		}
		for _, item := range items {
			for _, candidate := range candidates {
				credits, _ := item.Credits.Float64Value()
				if candidate.Code == item.CourseCode && candidate.Name == item.CourseName && *candidate.Credits == credits.Float64 {
					current, found := catalog[candidate.Code]
					if !found || !item.CourseID.Valid || item.CourseID.Int64 != current.ID {
						result.LinkCount++
					}
					break
				}
			}
		}
	}
	fingerprint, _ := json.Marshal([]any{candidates, result.Total, result.Skipped, framework.ID, framework.Revision, framework.Status, existing, items})
	result.Token = hash(fingerprint)
	if !confirm {
		return result, nil
	}
	if len(result.Errors) > 0 {
		return result, invalid("Danh sách có học phần không hợp lệ hoặc xung đột; vui lòng xem lại preview.")
	}
	if r.Token == "" || r.Token != result.Token {
		return result, conflict()
	}
	for _, change := range result.Changes {
		if change.Action == "UNCHANGED" {
			continue
		}
		var data json.RawMessage
		var courseID int64
		if change.Action == "CREATE" {
			err = tx.QueryRow(ctx, "INSERT INTO courses(canonical_code,canonical_name,credits) VALUES($1,$2,$3) RETURNING id,to_jsonb(courses)", change.Code, change.Name, change.Credits).Scan(&courseID, &data)
		} else {
			err = tx.QueryRow(ctx, "UPDATE courses SET canonical_name=$2,credits=$3,revision=revision+1 WHERE id=$1 RETURNING id,to_jsonb(courses)", catalog[change.Code].ID, change.Name, change.Credits).Scan(&courseID, &data)
		}
		if err != nil {
			return result, err
		}
		before, _ := json.Marshal(change.Before)
		if _, err = tx.Exec(ctx, "INSERT INTO audit_events(entity_type,entity_id,action,before_data,after_data,admin_id,request_id) VALUES('course',$1,$2,$3,$4,$5,$6)", courseID, "import_"+strings.ToLower(change.Action), before, data, actor, requestID); err != nil {
			return result, err
		}
	}
	if result.LinkCount > 0 {
		for _, course := range candidates {
			if _, err = tx.Exec(ctx, "UPDATE curriculum_items i SET course_id=c.id FROM courses c WHERE i.version_id=$1 AND c.canonical_code=$2 AND i.course_code=c.canonical_code AND i.course_name=c.canonical_name AND i.credits=c.credits AND i.course_id IS DISTINCT FROM c.id", framework.ID, course.Code); err != nil {
				return result, err
			}
		}
		if _, err = tx.Exec(ctx, "UPDATE curriculum_versions SET revision=revision+1,updated_at=now() WHERE id=$1", framework.ID); err != nil {
			return result, err
		}
		after, err := q.GetCurriculumVersion(ctx, framework.ID)
		if err != nil {
			return result, err
		}
		if err = audit(ctx, tx, framework.ID, "standard_course_link", versionView(framework), map[string]any{"version": versionView(after), "linked_course_count": result.LinkCount}, actor, requestID); err != nil {
			return result, err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return result, fmt.Errorf("commit standard courses: %w", err)
	}
	result.Confirmed = true
	return result, nil
}
