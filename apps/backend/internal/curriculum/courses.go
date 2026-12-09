package curriculum

import (
	"context"
	"encoding/json"
	"math"
	"strings"

	"github.com/jackc/pgx/v5"
)

func (s *Service) Courses(ctx context.Context, items bool) ([]json.RawMessage, error) {
	query := "SELECT to_jsonb(c) FROM courses c ORDER BY canonical_code,id"
	if items {
		query = "SELECT jsonb_build_object('id',i.id,'course_code',i.course_code,'course_name',i.course_name,'credits',i.credits,'course_id',i.course_id,'curriculum_code',v.code,'semester',i.semester,'canonical_code',c.canonical_code,'version_revision',v.revision,'status',v.status) FROM curriculum_items i JOIN curriculum_versions v ON v.id=i.version_id LEFT JOIN courses c ON c.id=i.course_id ORDER BY i.id"

	}
	rows, err := s.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []json.RawMessage{}
	for rows.Next() {
		var b json.RawMessage
		if err = rows.Scan(&b); err != nil {
			return nil, err
		}
		result = append(result, b)
	}
	return result, rows.Err()
}

type CourseRequest struct {
	ID               int64    `json:"id"`
	Code             string   `json:"canonical_code"`
	Name             string   `json:"canonical_name"`
	Credits          *float64 `json:"credits"`
	ItemID           int64    `json:"item_id"`
	CourseID         int64    `json:"course_id"`
	ExpectedRevision int32    `json:"expected_revision"`
}

func (s *Service) SaveCourse(ctx context.Context, r CourseRequest, actor int16, requestID string) (any, error) {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.Serializable})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(360,15)"); err != nil {
		return nil, err
	}
	var result json.RawMessage
	var entityID int64
	if r.ItemID > 0 {
		if r.CourseID <= 0 {
			return nil, invalid("Chọn học phần chuẩn.")
		}
		var status string
		var revision int32
		var versionID int64
		err = tx.QueryRow(ctx, "SELECT v.status,v.revision,v.id FROM curriculum_items i JOIN curriculum_versions v ON v.id=i.version_id WHERE i.id=$1 FOR UPDATE OF v", r.ItemID).Scan(&status, &revision, &versionID)
		if err == pgx.ErrNoRows {
			return nil, invalid("Không tìm thấy học phần chương trình.")
		}
		if err != nil {
			return nil, err
		}
		if status != "DRAFT" {
			return nil, invalid("Chỉ liên kết học phần của bản nháp.")
		}
		if revision != r.ExpectedRevision {
			return nil, conflict()
		}
		err = tx.QueryRow(ctx, "UPDATE curriculum_items SET course_id=$2 WHERE id=$1 RETURNING id,to_jsonb(curriculum_items)", r.ItemID, r.CourseID).Scan(&entityID, &result)
		if err != nil {
			return nil, err
		}
		if _, err = tx.Exec(ctx, "UPDATE curriculum_versions SET revision=revision+1,updated_at=now() WHERE id=$1", versionID); err != nil {
			return nil, err
		}
	} else {
		if strings.TrimSpace(r.Code) == "" || strings.TrimSpace(r.Name) == "" || strings.Contains(r.Code, "/") || r.Credits == nil || *r.Credits < 0 || math.IsNaN(*r.Credits) || math.IsInf(*r.Credits, 0) {
			return nil, invalid("Mã, tên và tín chỉ chuẩn hợp lệ là bắt buộc; mã không được là chuỗi lựa chọn.")
		}
		if r.ID == 0 {
			err = tx.QueryRow(ctx, "INSERT INTO courses(canonical_code,canonical_name,credits) VALUES($1,$2,$3) RETURNING id,to_jsonb(courses)", strings.TrimSpace(r.Code), strings.TrimSpace(r.Name), r.Credits).Scan(&entityID, &result)
		} else {
			err = tx.QueryRow(ctx, "UPDATE courses SET canonical_code=$2,canonical_name=$3,credits=$4,revision=revision+1 WHERE id=$1 AND revision=$5 RETURNING id,to_jsonb(courses)", r.ID, strings.TrimSpace(r.Code), strings.TrimSpace(r.Name), r.Credits, r.ExpectedRevision).Scan(&entityID, &result)
		}
	}
	if err == pgx.ErrNoRows {
		return nil, conflict()
	}
	if err != nil {
		return nil, err
	}
	event := map[string]any{"record": result}
	b, _ := json.Marshal(event)
	if _, err = tx.Exec(ctx, "INSERT INTO audit_events(entity_type,entity_id,action,after_data,admin_id,request_id) VALUES('course',$1,'normalize',$2,$3,$4)", entityID, b, actor, requestID); err != nil {
		return nil, err
	}
	return result, tx.Commit(ctx)
}
