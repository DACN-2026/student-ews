package curriculum

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
)

type Mutation struct {
	ExpectedRevision int32   `json:"expected_revision"`
	Action           string  `json:"action"`
	Reason           string  `json:"reason"`
	Evidence         string  `json:"evidence"`
	IssueKey         string  `json:"issue_key"`
	ItemIndex        int     `json:"item_index"`
	FrameworkItemID  int64   `json:"framework_item_id"`
	SelectionCode    string  `json:"framework_selection_code"`
	MappingType      string  `json:"mapping_type"`
	MappingStatus    string  `json:"mapping_status"`
	ItemIndexes      []int   `json:"item_indexes"`
	AppliedItemIDs   []int64 `json:"applied_item_ids"`
}

func (s *Service) Mutate(ctx context.Context, versionID int64, m Mutation, actor int16, requestID string) (Detail, error) {
	m.Evidence = strings.TrimSpace(m.Evidence)
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.Serializable})
	if err != nil {
		return Detail{}, err
	}
	defer tx.Rollback(ctx)
	q := db.New(tx)
	v, err := q.LockCurriculumVersion(ctx, versionID)
	if errors.Is(err, pgx.ErrNoRows) {
		return Detail{}, &Error{404, "not_found", "Không tìm thấy phiên bản."}
	}
	if err != nil {
		return Detail{}, err
	}
	if v.Revision != m.ExpectedRevision {
		return Detail{}, conflict()
	}
	before, err := detail(ctx, q, versionID)
	if err != nil {
		return Detail{}, err
	}
	d := before.Document
	switch m.Action {
	case "resolve":
		if v.Status != "DRAFT" {
			return Detail{}, invalid("Chỉ đối soát bản nháp.")
		}
		found := false
		for _, i := range before.Issues {
			if i.Key == m.IssueKey && i.Severity != "BLOCKER" {
				found = true
			}
		}
		if !found || strings.TrimSpace(m.Reason) == "" {
			return Detail{}, invalid("Chỉ xác nhận cảnh báo có lý do; lỗi chặn cần sửa dữ liệu.")
		}
		_, err = tx.Exec(ctx, "INSERT INTO curriculum_issue_resolutions(version_id,issue_key,status,reason,evidence,admin_id) VALUES($1,$2,'WAIVED_WITH_REASON',$3,$4,$5) ON CONFLICT(version_id,issue_key) DO UPDATE SET status=EXCLUDED.status,reason=EXCLUDED.reason,evidence=EXCLUDED.evidence,admin_id=EXCLUDED.admin_id", versionID, m.IssueKey, m.Reason, m.Evidence, actor)
	case "plan_mapping":
		if v.Status != "DRAFT" || d.Kind != "PLAN" || !v.BaseID.Valid || m.ItemIndex < 0 || m.ItemIndex >= len(d.Items) {
			return Detail{}, invalid("Chỉ xác nhận đối chiếu kế hoạch nháp, có học phần.")
		}
		count := 1
		if d.Items[m.ItemIndex].RowType == "GROUP_PLACEHOLDER" {
			count = len(d.Items[m.ItemIndex].Members)
		}
		if count == 0 || len(m.AppliedItemIDs) != count {
			return Detail{}, invalid("Chọn đủ học phần CTĐT tương ứng với dòng hoặc các thành viên nhóm.")
		}
		base, e := detail(ctx, q, v.BaseID.Int64)
		if e != nil {
			return Detail{}, e
		}
		if base.Version.Status != "PUBLISHED" || !base.Version.FrameworkID.Valid {
			return Detail{}, invalid("CTĐT áp dụng chưa công bố.")
		}
		_, framework, e := load(ctx, q, base.Version.FrameworkID.Int64)
		if e != nil {
			return Detail{}, e
		}
		frameworkItems, e := q.ListCurriculumItems(ctx, base.Version.FrameworkID.Int64)
		if e != nil {
			return Detail{}, e
		}
		seen := map[int64]bool{}
		for _, appliedID := range m.AppliedItemIDs {
			target, e := q.GetCurriculumItem(ctx, appliedID)
			if e != nil || target.VersionID != v.BaseID.Int64 || seen[appliedID] {
				return Detail{}, invalid("Học phần CTĐT không hợp lệ hoặc bị trùng.")
			}
			seen[appliedID] = true
			approved := false
			for _, mapping := range base.Mappings {
				if mapping.ItemIndex == target.Position {
					approved = approvedMapping(mapping, frameworkItems, framework.Selections)
				}
			}
			if !approved {
				return Detail{}, invalid("Học phần CTĐT chưa được đối soát với khung.")
			}
		}
		if _, err = tx.Exec(ctx, "DELETE FROM curriculum_plan_mappings WHERE version_id=$1 AND item_index=$2", versionID, m.ItemIndex); err != nil {
			return Detail{}, err
		}
		for _, appliedID := range m.AppliedItemIDs {
			if _, err = tx.Exec(ctx, "INSERT INTO curriculum_plan_mappings(version_id,item_index,applied_item_id,evidence,admin_id) VALUES($1,$2,$3,$4,$5)", versionID, m.ItemIndex, appliedID, m.Evidence, actor); err != nil {
				return Detail{}, err
			}
		}
	case "mapping_quick":
		if v.Status != "DRAFT" || d.Kind != "APPLIED" || !v.FrameworkID.Valid {
			return Detail{}, invalid("Chỉ duyệt nhanh CTĐT áp dụng bản nháp có khung liên kết.")
		}
		if len(m.ItemIndexes) == 0 {
			return Detail{}, invalid("Chọn học phần cần duyệt.")
		}
		if m.MappingType != "SAME" && m.MappingType != "EQUIVALENT" && m.MappingType != "SUBSTITUTION" {
			return Detail{}, invalid("Loại ánh xạ không hợp lệ.")
		}
		targets, e := q.ListCurriculumItems(ctx, v.FrameworkID.Int64)
		if e != nil {
			return Detail{}, e
		}
		candidates := quickMappingCandidates(d, targets, before.Mappings)
		seen := map[int]bool{}
		for _, index := range m.ItemIndexes {
			targetID, ok := candidates[index]
			if !ok || seen[index] {
				return Detail{}, invalid("Danh sách có dòng trùng, đã xử lý hoặc không có mã khớp duy nhất trong khung liên kết.")
			}
			seen[index] = true
			_, err = tx.Exec(ctx, "INSERT INTO curriculum_mappings(version_id,item_index,framework_item_id,mapping_type,status,evidence,admin_id) VALUES($1,$2,$3,$4,'CONFIRMED_EQUIVALENT',$5,$6) ON CONFLICT(version_id,item_index) DO UPDATE SET framework_item_id=EXCLUDED.framework_item_id,framework_selection_code=NULL,mapping_type=EXCLUDED.mapping_type,status=EXCLUDED.status,evidence=EXCLUDED.evidence,admin_id=EXCLUDED.admin_id", versionID, index, targetID, m.MappingType, m.Evidence, actor)
			if err != nil {
				return Detail{}, err
			}
		}
	case "mapping":
		if v.Status != "DRAFT" || d.Kind != "APPLIED" || !v.FrameworkID.Valid || m.ItemIndex < 0 || m.ItemIndex >= len(d.Items) {
			return Detail{}, invalid("Phạm vi ánh xạ không hợp lệ.")
		}
		if !validMappingType(m.MappingType) {
			return Detail{}, invalid("Loại ánh xạ không hợp lệ.")
		}
		if m.MappingStatus != "POSSIBLE_MATCH" && m.MappingStatus != "CONFIRMED_EQUIVALENT" && m.MappingStatus != "REJECTED" {
			return Detail{}, invalid("Trạng thái ánh xạ không hợp lệ.")
		}
		var frameworkItemID, selectionCode any
		if m.MappingType == MappingAddition {
			if e := checkAddition(ctx, q, v.FrameworkID.Int64, d.Items[m.ItemIndex], m.SelectionCode); e != nil {
				return Detail{}, e
			}
			selectionCode = m.SelectionCode
		} else {
			target, e := q.GetCurriculumItem(ctx, m.FrameworkItemID)
			if e != nil {
				return Detail{}, invalid("Không tìm thấy học phần khung.")
			}
			if target.VersionID != v.FrameworkID.Int64 {
				return Detail{}, invalid("Học phần không thuộc phiên bản khung liên kết.")
			}
			frameworkItemID = m.FrameworkItemID
		}
		_, err = tx.Exec(ctx, "INSERT INTO curriculum_mappings(version_id,item_index,framework_item_id,framework_selection_code,mapping_type,status,evidence,admin_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(version_id,item_index) DO UPDATE SET framework_item_id=EXCLUDED.framework_item_id,framework_selection_code=EXCLUDED.framework_selection_code,mapping_type=EXCLUDED.mapping_type,status=EXCLUDED.status,evidence=EXCLUDED.evidence,admin_id=EXCLUDED.admin_id", versionID, m.ItemIndex, frameworkItemID, selectionCode, m.MappingType, m.MappingStatus, m.Evidence, actor)
	case "submit", "approve", "publish", "return", "archive":
		next := ""
		switch m.Action {
		case "submit":
			if v.Status == "DRAFT" {
				next = "IN_REVIEW"
			}
		case "approve":
			if v.Status == "IN_REVIEW" {
				next = "APPROVED"
			}
		case "publish":
			if v.Status == "APPROVED" {
				next = "PUBLISHED"
			}
		case "return":
			if v.Status == "IN_REVIEW" || v.Status == "APPROVED" {
				next = "DRAFT"
			}
		case "archive":
			if v.Status == "PUBLISHED" {
				next = "ARCHIVED"
			}
		}
		if next == "" {
			return Detail{}, invalid("Chuyển trạng thái không hợp lệ.")
		}
		if m.Action == "approve" || m.Action == "publish" {
			if len(d.Items) == 0 {
				return Detail{}, invalid("Chương trình công bố cần có học phần.")
			}
			if d.Kind == "FRAMEWORK" && (d.GraduationCredits == nil || *d.GraduationCredits <= 0) {
				return Detail{}, invalid("Khung cần yêu cầu tín chỉ tốt nghiệp.")
			}
			for _, i := range before.Issues {
				if i.Status == "OPEN" && (i.Severity == "BLOCKER" || d.Kind != "APPLIED" && i.Severity != "INFO") {
					return Detail{}, &Error{422, "publication_blocked", "Cần xử lý toàn bộ lỗi và xác nhận cảnh báo trước khi duyệt/công bố."}
				}
			}
			if d.Kind == "APPLIED" {
				if !v.MajorID.Valid || !v.CohortID.Valid {
					return Detail{}, invalid("Thiếu phạm vi ngành, khóa.")
				}

				fw, _, e := load(ctx, q, v.FrameworkID.Int64)
				if e != nil {
					return Detail{}, e
				}
				if fw.Status != "PUBLISHED" {
					return Detail{}, invalid("Khung liên kết chưa công bố.")
				}
			}
			if d.Kind == "PLAN" {
				if !v.BaseID.Valid {
					return Detail{}, invalid("Kế hoạch cần liên kết CTĐT áp dụng đã công bố.")
				}
				base, _, e := load(ctx, q, v.BaseID.Int64)
				if e != nil {
					return Detail{}, e
				}
				if base.Kind != "APPLIED" || base.Status != "PUBLISHED" {
					return Detail{}, invalid("CTĐT áp dụng chưa công bố.")
				}
			}
		}
		if next == "PUBLISHED" {
			if d.Kind == "APPLIED" || d.Kind == "PLAN" {
				if err = archiveEffective(ctx, tx, q, v, actor, requestID); err != nil {
					return Detail{}, err
				}
			}
			snapshotDetail := before
			snapshotDetail.Version.Status = "PUBLISHED"
			snapshotDetail.Version.Revision++
			snapshot, _ := json.Marshal(snapshotDetail)
			_, err = tx.Exec(ctx, "UPDATE curriculum_versions SET status=$2,snapshot=$3 WHERE id=$1", versionID, next, snapshot)
		} else {
			_, err = tx.Exec(ctx, "UPDATE curriculum_versions SET status=$2 WHERE id=$1", versionID, next)
		}
	default:
		return Detail{}, invalid("Thao tác không hợp lệ.")
	}
	if err != nil {
		return Detail{}, err
	}
	if _, err = tx.Exec(ctx, "UPDATE curriculum_versions SET revision=revision+1,updated_at=now() WHERE id=$1", versionID); err != nil {
		return Detail{}, err
	}
	after, err := detail(ctx, q, versionID)
	if err != nil {
		return after, err
	}
	if err = audit(ctx, tx, versionID, m.Action, before, map[string]any{"detail": after, "decision": m}, actor, requestID); err != nil {
		return after, err
	}
	return after, tx.Commit(ctx)
}

// Each scope has one effective applied curriculum, and one effective plan per term.
func archiveEffective(ctx context.Context, tx pgx.Tx, q *db.Queries, v db.CurriculumVersion, actor int16, requestID string) error {
	rows, err := tx.Query(ctx, "SELECT id FROM curriculum_versions WHERE kind=$5 AND status='PUBLISHED' AND id<>$1 AND major_id=$2 AND cohort_id=$3 AND specialization_id IS NOT DISTINCT FROM $4 AND academic_term_id IS NOT DISTINCT FROM $6 ORDER BY id FOR UPDATE", v.ID, v.MajorID, v.CohortID, v.SpecializationID, v.Kind, v.AcademicTermID)
	if err != nil {
		return err
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return err
	}
	for _, id := range ids {
		before, err := detail(ctx, q, id)
		if err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, "UPDATE curriculum_versions SET status='ARCHIVED',revision=revision+1,updated_at=now() WHERE id=$1", id); err != nil {
			return err
		}
		after, err := detail(ctx, q, id)
		if err != nil {
			return err
		}
		if err = audit(ctx, tx, id, "archive_superseded", before, map[string]any{"detail": after, "superseded_by": v.ID}, actor, requestID); err != nil {
			return err
		}
	}
	return nil
}
func (s *Service) Items(ctx context.Context, versionID int64) (any, error) {
	return db.New(s.pool).ListCurriculumItems(ctx, versionID)
}

func (s *Service) History(ctx context.Context, versionID int64) ([]json.RawMessage, error) {
	rows, err := s.pool.Query(ctx, "SELECT jsonb_build_object('id',e.id,'action',e.action,'admin_id',e.admin_id,'actor_name',coalesce(nullif(a.full_name,''),a.username),'occurred_at',e.occurred_at,'before_data',e.before_data,'after_data',e.after_data) FROM audit_events e LEFT JOIN admin_accounts a ON a.id=e.admin_id WHERE e.entity_type='curriculum' AND e.entity_id=$1 ORDER BY e.id DESC", versionID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []json.RawMessage{}
	for rows.Next() {
		var b json.RawMessage
		if err := rows.Scan(&b); err != nil {
			return nil, err
		}
		result = append(result, b)
	}
	return result, rows.Err()
}
func (s *Service) Suggestions(ctx context.Context, versionID int64) (any, error) {
	current, err := s.Get(ctx, versionID)
	if err != nil {
		return nil, err
	}
	if !current.Version.FrameworkID.Valid {
		return []any{}, nil
	}
	targets, err := db.New(s.pool).ListCurriculumItems(ctx, current.Version.FrameworkID.Int64)
	if err != nil {
		return nil, err
	}
	result := []map[string]any{}
	for n, item := range current.Document.Items {
		for _, target := range targets {
			if courseBaseCode(item.Code) == courseBaseCode(target.CourseCode) || strings.EqualFold(strings.TrimSpace(item.Name), strings.TrimSpace(target.CourseName)) {
				status := "POSSIBLE_MATCH"
				if courseBaseCode(item.Code) == courseBaseCode(target.CourseCode) {
					status = "EXACT_MATCH_CANDIDATE"
				}
				result = append(result, map[string]any{"item_index": n, "course_code": item.Code, "framework_item_id": target.ID, "framework_course_code": target.CourseCode, "framework_course_name": target.CourseName, "status": status})
			}
		}
	}
	return result, nil
}
func Diff(a, b Document) []map[string]any {
	key := func(r Item) string { return fmt.Sprintf("%d:%s:%s:%s", r.Semester, r.Code, r.Block, r.Track) }
	left := map[string]Item{}
	right := map[string]Item{}
	for _, r := range a.Items {
		left[key(r)] = r
	}
	for _, r := range b.Items {
		right[key(r)] = r
	}
	result := []map[string]any{}
	for k, r := range left {
		other, ok := right[k]
		if !ok {
			result = append(result, map[string]any{"change": "REMOVED", "before": r})
		} else {
			clean := func(item Item) Item {
				item.Index = 0
				item.Origin = ""
				return item
			}
			l, _ := json.Marshal(clean(r))
			v, _ := json.Marshal(clean(other))
			if string(l) != string(v) {
				result = append(result, map[string]any{"change": "CHANGED", "before": r, "after": other})
			}
		}
	}
	for k, r := range right {
		if _, ok := left[k]; !ok {
			result = append(result, map[string]any{"change": "ADDED", "after": r})
		}
	}
	ruleA, ruleB := a, b
	ruleA.Items = nil
	ruleB.Items = nil
	ruleA.BaseRevision = 0
	ruleB.BaseRevision = 0
	rulesA, _ := json.Marshal(ruleA)
	rulesB, _ := json.Marshal(ruleB)
	if string(rulesA) != string(rulesB) {
		result = append(result, map[string]any{"change": "RULES_CHANGED", "before": ruleA, "after": ruleB})
	}
	sort.SliceStable(result, func(i, j int) bool {
		l, _ := json.Marshal(result[i])
		r, _ := json.Marshal(result[j])
		return string(l) < string(r)
	})
	return result
}

// A trailing D marks the deployed variant of a course; both codes identify the same course.
func courseBaseCode(code string) string {
	if n := len(code); n > 1 && code[n-1] == 'D' && code[n-2] >= '0' && code[n-2] <= '9' {
		return code[:n-1]
	}
	return code
}

// A code shared by several framework rows needs manual review.
func quickMappingCandidates(d Document, targets []db.CurriculumItem, mappings []db.CurriculumMapping) map[int]int64 {
	processed := map[int]bool{}
	for _, m := range mappings {
		if m.Status == "CONFIRMED_EQUIVALENT" || m.Status == "REJECTED" {
			processed[int(m.ItemIndex)] = true
		}
	}
	result := map[int]int64{}
	for index, item := range d.Items {
		if processed[index] || strings.TrimSpace(item.Code) == "" || item.RowType == "GROUP_PLACEHOLDER" {
			continue
		}
		count := 0
		var id int64
		for _, target := range targets {
			if courseBaseCode(target.CourseCode) == courseBaseCode(item.Code) {
				count++
				id = target.ID
			}
		}
		if count == 1 {
			result[index] = id
		}
	}
	return result
}

// checkAddition allows an addition only for an elective the framework does not have, into one of the
// framework's elective groups. A course of the framework is mapped to its row instead.
func checkAddition(ctx context.Context, q *db.Queries, frameworkID int64, item Item, selectionCode string) error {
	if item.Requirement != "ELECTIVE" {
		return invalid("Chỉ bổ sung học phần tự chọn vào nhóm tự chọn của khung.")
	}
	_, framework, err := load(ctx, q, frameworkID)
	if err != nil {
		return err
	}
	targets, err := q.ListCurriculumItems(ctx, frameworkID)
	if err != nil {
		return err
	}
	for _, target := range targets {
		if courseBaseCode(target.CourseCode) == courseBaseCode(item.Code) {
			return invalid("Học phần đã có trong khung; chọn Cùng học phần, Tương đương hoặc Thay thế.")
		}
	}
	for _, selection := range framework.Selections {
		if selection.Code == selectionCode {
			return nil
		}
	}
	return invalid("Không tìm thấy nhóm tự chọn trong phiên bản khung liên kết.")
}
