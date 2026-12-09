package curriculum

import (
	"context"
	"fmt"
	"math"
	"sort"
	"strings"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

type PlanMatch struct {
	ItemIndex      int      `json:"item_index"`
	Status         string   `json:"status"`
	Method         string   `json:"method"`
	AppliedItemIDs []int64  `json:"applied_item_ids"`
	AppliedCourses []string `json:"applied_courses"`
	MappingTypes   []string `json:"mapping_types"`
	Evidence       string   `json:"evidence"`
	Message        string   `json:"message"`
}

func ReconcilePlan(d, base Document, items []db.CurriculumItem, mappings []db.CurriculumMapping, frameworkItems []db.CurriculumItem, frameworkSelections []Selection, decisions []db.CurriculumPlanMapping) []PlanMatch {
	approved := map[int]db.CurriculumMapping{}
	for _, m := range mappings {
		if approvedMapping(m, frameworkItems, frameworkSelections) {
			approved[int(m.ItemIndex)] = m
		}
	}
	byID := map[int64]db.CurriculumItem{}
	for _, item := range items {
		byID[item.ID] = item
	}
	manual := map[int][]db.CurriculumPlanMapping{}
	for _, decision := range decisions {
		manual[int(decision.ItemIndex)] = append(manual[int(decision.ItemIndex)], decision)
	}
	result := []PlanMatch{}
	for index, row := range d.Items {
		match := PlanMatch{ItemIndex: index, Status: "NOT_FOUND", Method: "AUTO", AppliedItemIDs: []int64{}, AppliedCourses: []string{}, MappingTypes: []string{}, Message: "Chưa tìm thấy học phần trong CTĐT áp dụng."}
		requiredCount := 1
		if row.RowType == "GROUP_PLACEHOLDER" {
			requiredCount = len(row.Members)
		}
		selected := []int64{}
		if choices := manual[index]; len(choices) > 0 {
			match.Method = "MANUAL"
			for _, choice := range choices {
				selected = append(selected, choice.AppliedItemID)
				match.Evidence = choice.Evidence
			}
			match.Status = "CHANGED"
			match.Message = "Xác nhận thủ công không còn hợp lệ; cần đối chiếu lại."
			if len(selected) != requiredCount {
				result = append(result, match)
				continue
			}
		} else {
			codes := []string{row.Code}
			if row.RowType == "GROUP_PLACEHOLDER" {
				codes = row.Members
			}
			match.Status = "CONFIRMED"
			for _, code := range codes {
				candidates := []int64{}
				exact := []int64{}
				codeExists := false
				for _, item := range items {
					if courseBaseCode(item.CourseCode) != courseBaseCode(code) {
						continue
					}
					codeExists = true
					pos := int(item.Position)
					if pos < 0 || pos >= len(base.Items) {
						continue
					}
					original := base.Items[pos]
					if math.Abs(original.Credits-row.Credits) < 0.001 && (row.RowType == "GROUP_PLACEHOLDER" || original.Name == row.Name) {
						candidates = append(candidates, item.ID)
						if item.CourseCode == code {
							exact = append(exact, item.ID)
						}
					}
				}
				if len(exact) > 0 {
					candidates = exact
				}
				if len(candidates) != 1 {
					if len(candidates) > 1 {
						match.Status = "AMBIGUOUS"
						match.Message = "Có nhiều dòng phù hợp; chọn học phần CTĐT để xác nhận."
					} else if codeExists {
						match.Status = "CHANGED"
						match.Message = "Cùng mã nhưng khác tên hoặc tín chỉ; cần xác nhận."
					} else {
						match.Status = "NOT_FOUND"
					}
					break
				}
				selected = append(selected, candidates[0])
			}
			if match.Status != "CONFIRMED" || requiredCount == 0 {
				result = append(result, match)
				continue
			}
		}
		match.Status = "CONFIRMED"
		seen := map[int64]bool{}
		for _, itemID := range selected {
			item, ok := byID[itemID]
			mapping, valid := approved[int(item.Position)]
			if !ok || !valid || seen[itemID] {
				match.Status = "UNAPPROVED"
				match.Message = "Học phần CTĐT chưa có đối soát được duyệt với khung."
				break
			}
			seen[itemID] = true
			match.AppliedItemIDs = append(match.AppliedItemIDs, itemID)
			match.AppliedCourses = append(match.AppliedCourses, item.CourseCode+" — "+item.CourseName)
			match.MappingTypes = append(match.MappingTypes, mapping.MappingType)
		}
		if match.Status == "CONFIRMED" {
			if match.Method == "AUTO" {
				match.Message = "Kế thừa đối soát đã duyệt của CTĐT áp dụng."
			} else {
				match.Message = "Đã xác nhận khác biệt với CTĐT áp dụng."
			}
		}
		result = append(result, match)
	}
	return result
}

func planReconciliation(ctx context.Context, q *db.Queries, v db.CurriculumVersion, d *Document) ([]PlanMatch, []Issue, error) {
	matches := []PlanMatch{}
	issues := []Issue{}
	if !v.BaseID.Valid {
		return matches, []Issue{issue("plan-base", "BLOCKER", "Chọn phiên bản CTĐT áp dụng cho phần kế hoạch.", -1)}, nil
	}
	base, baseDoc, err := load(ctx, q, v.BaseID.Int64)
	if err != nil {
		return nil, nil, err
	}
	// A published plan stays valid after its applied curriculum is replaced or archived.
	if v.Status != "PUBLISHED" && v.Status != "ARCHIVED" {
		if !v.AcademicTermID.Valid {
			issues = append(issues, issue("plan-term", "BLOCKER", "Chọn học kỳ thực tế của kế hoạch.", -1))
		}
		if base.Kind != "APPLIED" || base.Status != "PUBLISHED" {
			issues = append(issues, issue("plan-base", "BLOCKER", "CTĐT áp dụng liên kết phải là phiên bản đã công bố.", -1))
		}
		if base.Revision != d.BaseRevision {
			issues = append(issues, issue("plan-base-revision", "BLOCKER", "Phiên bản CTĐT áp dụng đã thay đổi; cần lưu lại kế hoạch và đối chiếu.", -1))
		}
	}
	if v.MajorID != base.MajorID || v.CohortID != base.CohortID || v.SpecializationID != base.SpecializationID || v.FrameworkID != base.FrameworkID {
		issues = append(issues, issue("plan-scope", "BLOCKER", "Phạm vi kế hoạch không khớp CTĐT áp dụng liên kết.", -1))
	}
	items, err := q.ListCurriculumItems(ctx, base.ID)
	if err != nil {
		return nil, nil, err
	}
	mappings, err := q.ListCurriculumMappings(ctx, base.ID)
	if err != nil {
		return nil, nil, err
	}
	decisions, err := q.ListCurriculumPlanMappings(ctx, v.ID)
	if err != nil {
		return nil, nil, err
	}
	frameworkItems := []db.CurriculumItem{}
	frameworkSelections := []Selection{}
	if base.FrameworkID.Valid {
		_, framework, e := load(ctx, q, base.FrameworkID.Int64)
		if e != nil {
			return nil, nil, e
		}
		d.GraduationCredits = framework.GraduationCredits
		frameworkSelections = framework.Selections
		frameworkItems, err = q.ListCurriculumItems(ctx, base.FrameworkID.Int64)
		if err != nil {
			return nil, nil, err
		}
	}
	matches = ReconcilePlan(*d, baseDoc, items, mappings, frameworkItems, frameworkSelections, decisions)
	for _, match := range matches {
		if match.Status != "CONFIRMED" {
			issues = append(issues, issue(fmt.Sprintf("plan-match:%d", match.ItemIndex), "BLOCKER", match.Message, match.ItemIndex))
		}
	}
	return matches, issues, nil
}

// PlanTerm is one term of a whole-course overview.
type PlanTerm struct {
	VersionID    int64  `json:"version_id"`
	Code         string `json:"code"`
	Status       string `json:"status"`
	Semester     int    `json:"semester"`
	AcademicYear string `json:"academic_year"`
	TermCode     string `json:"term_code"`
	Track        string `json:"plan_track"`
	Totals       Totals `json:"totals"`
}
type PlanOverview struct {
	Parts    []VersionView `json:"parts"`
	Terms    []PlanTerm    `json:"terms"`
	Document Document      `json:"document"`
	Totals   Totals        `json:"totals"`
	Matches  []PlanMatch   `json:"matches"`
	Issues   []Issue       `json:"issues"`
}

// Overview reads the term plans of exactly one applied scope; it never creates combined rows (SPEC 19).
// specializationID 0 is the scope without a specialization.
func (s *Service) PlanOverview(ctx context.Context, majorID, cohortID, specializationID int64) (PlanOverview, error) {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return PlanOverview{}, err
	}
	defer tx.Rollback(ctx)
	rows, err := tx.Query(ctx, "SELECT id,status,(document->>'semester')::int FROM curriculum_versions WHERE kind='PLAN' AND status<>'ARCHIVED' AND document ? 'semester' AND major_id=$1 AND cohort_id=$2 AND specialization_id IS NOT DISTINCT FROM NULLIF($3::bigint,0) ORDER BY version DESC,id DESC", majorID, cohortID, specializationID)
	if err != nil {
		return PlanOverview{}, err
	}
	type candidate struct {
		id     int64
		status string
	}
	chosen := map[int]candidate{}
	for rows.Next() {
		var row candidate
		var semester int
		if err = rows.Scan(&row.id, &row.status, &semester); err != nil {
			rows.Close()
			return PlanOverview{}, err
		}
		if current, exists := chosen[semester]; !exists || (row.status == "PUBLISHED" && current.status != "PUBLISHED") {
			chosen[semester] = row
		}
	}
	if err = rows.Err(); err != nil {
		return PlanOverview{}, err
	}
	if len(chosen) == 0 {
		return PlanOverview{}, &Error{404, "not_found", "Chưa có kế hoạch học kỳ cho phạm vi này."}
	}
	semesters := make([]int, 0, len(chosen))
	for semester := range chosen {
		semesters = append(semesters, semester)
	}
	sort.Ints(semesters)
	q := db.New(tx)
	result := PlanOverview{Parts: []VersionView{}, Terms: []PlanTerm{}, Matches: []PlanMatch{}, Issues: []Issue{}}
	combined := Document{Schema: "curriculum.v1", Kind: "PLAN", Strategy: "SINGLE_SOURCE", Replacement: []int{}, Blocks: []Block{}, Selections: []Selection{}, Summaries: []SemesterSummary{}, Items: []Item{}}
	for _, semester := range semesters {
		part, err := detail(ctx, q, chosen[semester].id)
		if err != nil {
			return PlanOverview{}, err
		}
		offset := len(combined.Items)
		prefix := fmt.Sprintf("HK%d", semester)
		for _, item := range part.Document.Items {
			if item.SelectionGroup != "" {
				item.SelectionGroup = prefix + "-" + item.SelectionGroup
			}
			item.Index = len(combined.Items)
			combined.Items = append(combined.Items, item)
		}
		for _, group := range part.Document.Selections {
			group.Code = prefix + "-" + group.Code
			combined.Selections = append(combined.Selections, group)
		}
		combined.Summaries = append(combined.Summaries, part.Document.Summaries...)
		combined.SemesterCount = part.Document.SemesterCount
		combined.DurationYears = part.Document.DurationYears
		combined.GraduationCredits = part.Document.GraduationCredits
		combined.CohortCode = part.Document.CohortCode
		combined.PlanTrack = part.Document.PlanTrack
		for _, match := range part.PlanMatches {
			match.ItemIndex += offset
			result.Matches = append(result.Matches, match)
		}
		for _, problem := range part.Issues {
			if problem.Index >= 0 {
				problem.Index += offset
			}
			problem.Key = prefix + ":" + problem.Key
			result.Issues = append(result.Issues, problem)
		}
		result.Parts = append(result.Parts, part.Version)
		result.Terms = append(result.Terms, PlanTerm{VersionID: part.Version.ID, Code: part.Version.Code, Status: part.Version.Status, Semester: semester, AcademicYear: part.Document.AcademicYear, TermCode: part.Document.TermCode, Track: part.Document.PlanTrack, Totals: part.Totals})
	}
	combined.Code = "OVERVIEW"
	combined.Name = "Toàn khóa " + combined.CohortCode
	result.Document = combined
	result.Totals = Summarize(combined)
	missing := []string{}
	for semester := 1; semester <= combined.SemesterCount; semester++ {
		if _, planned := chosen[semester]; !planned {
			missing = append(missing, fmt.Sprintf("HK%d", semester))
		}
	}
	if len(missing) > 0 {
		result.Issues = append(result.Issues, issue("overview-missing", "WARNING", "Chưa có kế hoạch: "+strings.Join(missing, ", ")+".", -1))
	} else if credits := combined.GraduationCredits; credits != nil && math.Abs(result.Totals.ToRegister-*credits) > 0.001 {
		result.Issues = append(result.Issues, issue("overview-graduation", "WARNING", fmt.Sprintf("Tổng tín chỉ tích lũy phải đăng ký là %g TC, khác yêu cầu tốt nghiệp %g TC của khung.", result.Totals.ToRegister, *credits), -1))
	}
	return result, nil
}

// PlanStatus is what the plan management pages show of one plan without opening it (SPEC 20).
type PlanStatus struct {
	VersionID        int64          `json:"version_id"`
	Code             string         `json:"code"`
	Name             string         `json:"name"`
	Version          int32          `json:"version"`
	Status           string         `json:"status"`
	MajorID          *int64         `json:"major_id"`
	CohortID         *int64         `json:"cohort_id"`
	SpecializationID *int64         `json:"specialization_id"`
	BaseID           *int64         `json:"base_id"`
	BaseCurrent      bool           `json:"base_current"`
	Semester         int            `json:"semester"`
	AcademicYear     string         `json:"academic_year"`
	TermCode         string         `json:"term_code"`
	Track            string         `json:"plan_track"`
	Rows             int            `json:"rows"`
	Totals           Totals         `json:"totals"`
	Matches          map[string]int `json:"matches"`
	Unreconciled     int            `json:"unreconciled"`
	Blockers         int            `json:"blockers"`
	OpenWarnings     int            `json:"open_warnings"`
	SourceMismatch   bool           `json:"source_mismatch"`
	ClonedFrom       *PlanSource    `json:"cloned_from"`
}

// PlanCurriculum is a published applied curriculum: one row of the plan matrix.
type PlanCurriculum struct {
	ID                int64    `json:"id"`
	Code              string   `json:"code"`
	Version           int32    `json:"version"`
	MajorID           *int64   `json:"major_id"`
	CohortID          *int64   `json:"cohort_id"`
	SpecializationID  *int64   `json:"specialization_id"`
	SemesterCount     int      `json:"semester_count"`
	GraduationCredits *float64 `json:"graduation_credits"`
}
type PlanSummaryReport struct {
	Plans     []PlanStatus     `json:"plans"`
	Curricula []PlanCurriculum `json:"curricula"`
}

func optionalID(v pgtype.Int8) *int64 {
	if !v.Valid {
		return nil
	}
	return &v.Int64
}

// PlanSummary reads every plan that is not archived, optionally of one cohort, with its reconciliation
// and issue counts, and the published applied curricula the plans belong to.
func (s *Service) PlanSummary(ctx context.Context, cohortID int64) (PlanSummaryReport, error) {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return PlanSummaryReport{}, err
	}
	defer tx.Rollback(ctx)
	q := db.New(tx)
	report := PlanSummaryReport{Plans: []PlanStatus{}, Curricula: []PlanCurriculum{}}
	ids := func(kind, status string) ([]int64, error) {
		rows, err := tx.Query(ctx, "SELECT id FROM curriculum_versions WHERE kind=$1 AND ($2='' OR status=$2) AND status<>'ARCHIVED' AND ($3::bigint=0 OR cohort_id=$3) ORDER BY id", kind, status, cohortID)
		if err != nil {
			return nil, err
		}
		return pgx.CollectRows(rows, pgx.RowTo[int64])
	}
	applied, err := ids("APPLIED", "PUBLISHED")
	if err != nil {
		return report, err
	}
	graduation := map[int64]*float64{}
	for _, id := range applied {
		v, d, err := load(ctx, q, id)
		if err != nil {
			return report, err
		}
		if framework := v.FrameworkID.Int64; v.FrameworkID.Valid {
			if _, cached := graduation[framework]; !cached {
				_, f, err := load(ctx, q, framework)
				if err != nil {
					return report, err
				}
				graduation[framework] = f.GraduationCredits
			}
		}
		report.Curricula = append(report.Curricula, PlanCurriculum{ID: v.ID, Code: v.Code, Version: v.Version, MajorID: optionalID(v.MajorID), CohortID: optionalID(v.CohortID), SpecializationID: optionalID(v.SpecializationID), SemesterCount: d.SemesterCount, GraduationCredits: graduation[v.FrameworkID.Int64]})
	}
	plans, err := ids("PLAN", "")
	if err != nil {
		return report, err
	}
	current := map[int64]bool{}
	for _, id := range applied {
		current[id] = true
	}
	for _, id := range plans {
		d, err := detail(ctx, q, id)
		if err != nil {
			return report, err
		}
		v := d.Version.CurriculumVersion
		item := PlanStatus{VersionID: v.ID, Code: v.Code, Name: v.Name, Version: v.Version, Status: v.Status, MajorID: optionalID(v.MajorID), CohortID: optionalID(v.CohortID), SpecializationID: optionalID(v.SpecializationID), BaseID: optionalID(v.BaseID), BaseCurrent: current[v.BaseID.Int64],
			Semester: d.Document.Semester, AcademicYear: d.Document.AcademicYear, TermCode: d.Document.TermCode, Track: d.Document.PlanTrack, Rows: len(d.Document.Items), Totals: d.Totals, Matches: map[string]int{}, ClonedFrom: d.Document.ClonedFrom}
		for _, match := range d.PlanMatches {
			item.Matches[match.Status]++
			if match.Status != "CONFIRMED" {
				item.Unreconciled++
			}
		}
		for _, problem := range d.Issues {
			switch {
			case problem.Severity == "BLOCKER":
				item.Blockers++
			case problem.Status == "OPEN":
				item.OpenWarnings++
			}
			if strings.HasPrefix(problem.Key, "summary:") {
				item.SourceMismatch = true
			}
		}
		report.Plans = append(report.Plans, item)
	}
	return report, nil
}
