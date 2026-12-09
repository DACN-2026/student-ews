package curriculum

import (
	"context"
	"errors"
	"fmt"
	"sort"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
)

// cloneFromCommon settles how an applied curriculum entered part by part relates to its common part
// (SPEC 18). Without a common part the rows are the curriculum as entered. With one, the curriculum
// records it; Clone copies its rows again, otherwise the submitted rows are kept as they are.
// It returns what the preview token must depend on.
func cloneFromCommon(ctx context.Context, q *db.Queries, r Request, d *Document) ([]any, error) {
	if r.BaseID == 0 {
		if r.Clone {
			return nil, invalid("Chọn phần chung để chép học phần.")
		}
		d.Strategy, d.Replacement, d.BaseCode, d.BaseRevision = "SINGLE_SOURCE", nil, "", 0
		for n := range d.Items {
			d.Items[n].Origin = "DIRECT"
		}
		return nil, nil
	}
	if r.SpecializationID <= 0 {
		return nil, invalid("Chỉ CTĐT chuyên ngành kế thừa phần chung; chọn chuyên ngành hoặc bỏ phần chung.")
	}
	base, common, err := load(ctx, q, r.BaseID)
	if err != nil {
		return nil, err
	}
	if base.Kind != "APPLIED" || base.SpecializationID.Valid || base.ID == r.TargetID || base.MajorID.Int64 != r.MajorID || base.CohortID.Int64 != r.CohortID {
		return nil, invalid("Phần chung phải là CTĐT áp dụng không có chuyên ngành, cùng ngành và khóa.")
	}
	d.Strategy, d.BaseCode = "CLONE_REPLACE", base.Code
	if r.Clone {
		if base.Status == "ARCHIVED" {
			return nil, invalid("Phần chung đã lưu trữ; chọn bản đang hiệu lực để chép.")
		}
		own := []Item{}
		for _, item := range d.Items {
			if item.Origin != OriginInherited {
				own = append(own, item)
			}
		}
		d.Items, d.Replacement = CloneItems(common.Items, own)
		d.BaseRevision = base.Revision
		return []any{base.ID, base.Revision}, nil
	}
	// Rows added in the editor are the specialization's own.
	semesters := map[int]bool{}
	for n, item := range d.Items {
		if item.Origin != OriginInherited && item.Origin != OriginAdjusted {
			d.Items[n].Origin = OriginOwn
			semesters[item.Semester] = true
		}
	}
	d.Replacement = []int{}
	for semester := range semesters {
		d.Replacement = append(d.Replacement, semester)
	}
	sort.Ints(d.Replacement)
	if d.BaseRevision <= 0 || d.BaseRevision > base.Revision {
		d.BaseRevision = base.Revision
	}
	return []any{base.ID}, nil
}

// cloneIssues are the warnings of a specialized applied curriculum about its common part and about
// approved mappings into another branch of the framework. None of them blocks publication.
func cloneIssues(ctx context.Context, q *db.Queries, v db.CurriculumVersion, d Document, track string, targets []db.CurriculumItem, selections []Selection, mappings []db.CurriculumMapping) ([]Issue, error) {
	issues := []Issue{}
	if !v.SpecializationID.Valid {
		return issues, nil
	}
	if !v.BaseID.Valid {
		issues = append(issues, issue("base:missing", "WARNING", "CTĐT chuyên ngành chưa chọn phần chung; chương trình chỉ gồm các học phần đã nhập.", -1))
	} else {
		base, err := q.GetCurriculumVersion(ctx, v.BaseID.Int64)
		if err != nil {
			return nil, err
		}
		current, err := q.PublishedCommonAppliedVersion(ctx, db.PublishedCommonAppliedVersionParams{MajorID: v.MajorID, CohortID: v.CohortID})
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return nil, err
		}
		switch {
		case err == nil && current.ID != base.ID:
			issues = append(issues, issue(fmt.Sprintf("base:outdated:%d", current.ID), "WARNING", fmt.Sprintf("Phần chung %s đã có bản công bố v%d; CTĐT này chép từ v%d. So sánh và tạo phiên bản mới nếu cần cập nhật.", current.Code, current.Version, base.Version), -1))
		case base.Revision != d.BaseRevision:
			issues = append(issues, issue(fmt.Sprintf("base:changed:%d:%d", base.ID, base.Revision), "WARNING", fmt.Sprintf("Phần chung %s v%d đã cập nhật sau khi chép (lần cập nhật %d → %d).", base.Code, base.Version, d.BaseRevision, base.Revision), -1))
		}
	}
	if track == "" {
		return issues, nil
	}
	targetTrack := map[int64]string{}
	for _, target := range targets {
		targetTrack[target.ID] = target.Track.String
	}
	selectionTrack := map[string]string{}
	for _, selection := range selections {
		selectionTrack[selection.Code] = selection.Track
	}
	for _, m := range mappings {
		if !approvedMapping(m, targets, selections) || int(m.ItemIndex) >= len(d.Items) {
			continue
		}
		other := targetTrack[m.FrameworkItemID.Int64]
		if m.MappingType == MappingAddition {
			other = selectionTrack[m.FrameworkSelectionCode.String]
		}
		if other != "" && other != track {
			issues = append(issues, issue(fmt.Sprintf("mapping-track:%d", m.ItemIndex), "WARNING", fmt.Sprintf("Học phần được ánh xạ tới khung của nhánh %s, khác nhánh %s của CTĐT; chọn lại dòng khung đúng nhánh.", other, track), int(m.ItemIndex)))
		}
	}
	return issues, nil
}
