package curriculum

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"strings"
)

type TeachingDetails struct {
	TheoryPeriods     *float64 `json:"theory_periods,omitempty"`
	PracticePeriods   *float64 `json:"practice_periods,omitempty"`
	TheoryCredits     *float64 `json:"theory_credits,omitempty"`
	PracticeCredits   *float64 `json:"practice_credits,omitempty"`
	ExerciseCredits   *float64 `json:"exercise_credits,omitempty"`
	AssignmentCredits *float64 `json:"major_assignment_credits,omitempty"`
	AssessmentPercent *float64 `json:"continuous_assessment_percent,omitempty"`
	ExamPercent       *float64 `json:"final_exam_percent,omitempty"`
	GraduationCredits *float64 `json:"credits_counted_toward_graduation,omitempty"`
	ExamFormat        string   `json:"exam_format,omitempty"`
	DepartmentCode    string   `json:"department_code,omitempty"`
	AcademicYear      string   `json:"academic_year,omitempty"`
	TermCode          string   `json:"term_code,omitempty"`
}
type Item struct {
	TeachingDetails
	RowType        string `json:"row_type,omitempty"`
	SelectionGroup string `json:"selection_group,omitempty"`
	// RegistrationRule is the plan's obligation for this term; Requirement stays the curriculum classification.
	RegistrationRule string   `json:"registration_rule,omitempty"`
	RegistrationNote string   `json:"registration_note,omitempty"`
	Members          []string `json:"member_codes,omitempty"`
	Index            int      `json:"position"`
	Semester         int      `json:"semester"`
	Code             string   `json:"course_code"`
	Name             string   `json:"course_name"`
	Credits          float64  `json:"credits"`
	Requirement      string   `json:"requirement"`
	Block            string   `json:"block_code,omitempty"`
	Track            string   `json:"track,omitempty"`
	NonAccumulating  bool     `json:"is_non_accumulating"`
	Origin           string   `json:"origin"`
}
type SemesterSummary struct {
	NonAccumulating float64 `json:"non_accumulating_credits_total"`
	Semester        int     `json:"semester"`
	AcademicYear    string  `json:"academic_year"`
	TermCode        string  `json:"term_code,omitempty"`
	Track           string  `json:"specialization"`
	Offered         float64 `json:"offered_credits_total"`
	Required        float64 `json:"required_credits_total"`
	ElectiveOffered float64 `json:"elective_credits_offered_total"`
	Select          float64 `json:"elective_credits_to_register"`
	Total           float64 `json:"total_credits_to_register_excluding_non_accumulating"`
	Note            string  `json:"selection_note"`
}
type Block struct {
	Code            string   `json:"code"`
	Parent          string   `json:"parent,omitempty"`
	Name            string   `json:"name"`
	Credits         *float64 `json:"required_credits"`
	NonAccumulating bool     `json:"is_non_accumulating"`
}
type Selection struct {
	Code     string   `json:"code"`
	Name     string   `json:"name,omitempty"`
	Type     string   `json:"group_type,omitempty"`
	Block    string   `json:"block_code,omitempty"`
	Track    string   `json:"track,omitempty"`
	Semester int      `json:"semester,omitempty"`
	Minimum  *float64 `json:"minimum_credits"`
	Eligible []string `json:"eligible_course_codes"`
	Evidence string   `json:"evidence,omitempty"`
}
type Document struct {
	PlanTrack    string `json:"plan_track,omitempty"`
	Semester     int    `json:"semester,omitempty"`
	AcademicYear string `json:"academic_year,omitempty"`
	TermCode     string `json:"term_code,omitempty"`
	CohortCode   string `json:"cohort_code,omitempty"`
	BaseRevision int32  `json:"base_revision,omitempty"`
	// ClonedFrom is the plan this plan was copied from (SPEC 19); the copy does not follow it.
	ClonedFrom        *PlanSource       `json:"cloned_from,omitempty"`
	FrameworkTrack    string            `json:"framework_track,omitempty"`
	Schema            string            `json:"schema_version"`
	Kind              string            `json:"kind"`
	Code              string            `json:"code"`
	Name              string            `json:"name"`
	SemesterCount     int               `json:"semester_count"`
	DurationYears     float64           `json:"duration_years"`
	GraduationCredits *float64          `json:"graduation_credits"`
	Strategy          string            `json:"strategy"`
	Replacement       []int             `json:"replacement_semesters"`
	BaseCode          string            `json:"base_code,omitempty"`
	FrameworkEvidence string            `json:"framework_evidence"`
	Blocks            []Block           `json:"blocks"`
	Selections        []Selection       `json:"selection_groups"`
	Summaries         []SemesterSummary `json:"semester_summaries"`
	Items             []Item            `json:"items"`
}
type PlanSource struct {
	ID       int64  `json:"id"`
	Code     string `json:"code"`
	Version  int32  `json:"version"`
	Revision int32  `json:"revision"`
}
type Issue struct {
	Key      string `json:"key"`
	Severity string `json:"severity"`
	Message  string `json:"message"`
	Index    int    `json:"position"`
	Status   string `json:"status"`
	Reason   string `json:"reason,omitempty"`
}
type Totals struct {
	Offered          float64  `json:"offered"`
	Required         float64  `json:"required"`
	ElectiveOffered  float64  `json:"elective_offered"`
	NonAccumulating  float64  `json:"non_accumulating"`
	RequiredToSelect *float64 `json:"required_to_select"`
	// Plan only: credits a student must register in the term.
	ToRegister                float64 `json:"to_register"`
	ToRegisterNonAccumulating float64 `json:"to_register_non_accumulating"`
	MandatoryElective         float64 `json:"mandatory_elective"`
}

func hash(v []byte) string { h := sha256.Sum256(v); return hex.EncodeToString(h[:]) }
func issue(key, severity, message string, index int) Issue {
	return Issue{Key: key, Severity: severity, Message: message, Index: index, Status: "OPEN"}
}
func Validate(d Document) []Issue {
	issues := []Issue{}
	if d.Code == "" || d.Name == "" || (d.Kind != "FRAMEWORK" && d.Kind != "APPLIED" && d.Kind != "PLAN") {
		issues = append(issues, issue("document", "BLOCKER", "Thiếu mã/tên hoặc loại dữ liệu không hợp lệ.", -1))
	}
	if d.SemesterCount < 1 || d.SemesterCount > 20 {
		issues = append(issues, issue("duration", "BLOCKER", "Số học kỳ phải từ 1 đến 20.", -1))
	}
	if d.Kind == "PLAN" && d.PlanTrack != "COMMON" && d.PlanTrack != "SOFTWARE" && d.PlanTrack != "NETWORK" {
		issues = append(issues, issue("plan-track", "BLOCKER", "Chọn phần kế hoạch: Chung, Phần mềm hoặc Mạng máy tính.", -1))
	}
	if d.Kind == "PLAN" && (d.Semester < 1 || d.Semester > d.SemesterCount) {
		issues = append(issues, issue("plan-semester", "BLOCKER", "Kế hoạch phải thuộc một học kỳ của CTĐT; kế hoạch theo mô hình cũ cần nhập lại.", -1))
	}
	codes := map[string]Item{}
	seen := map[string]bool{}
	for n, r := range d.Items {
		key := fmt.Sprintf("row:%d", n)
		if strings.TrimSpace(r.Code) == "" || strings.TrimSpace(r.Name) == "" || r.Credits < 0 || math.IsNaN(r.Credits) || math.IsInf(r.Credits, 0) || (r.Requirement != "REQUIRED" && r.Requirement != "ELECTIVE") {
			issues = append(issues, issue(key+":invalid", "BLOCKER", "Mã, tên, tín chỉ hoặc phân loại không hợp lệ.", n))
		}
		if d.Kind == "PLAN" && r.Track != "" && r.Track != d.PlanTrack {
			issues = append(issues, issue(key+":part", "BLOCKER", "Học phần thuộc phần kế hoạch khác; nhập lại tệp đúng phần.", n))
		}
		if d.Kind != "FRAMEWORK" && (r.Semester < 1 || r.Semester > d.SemesterCount) {
			issues = append(issues, issue(key+":semester", "BLOCKER", "Học kỳ nằm ngoài thời lượng.", n))
		}
		if d.Kind == "PLAN" && r.Semester != d.Semester {
			issues = append(issues, issue(key+":term", "BLOCKER", "Học phần không thuộc học kỳ của kế hoạch.", n))
		}
		if old, ok := codes[r.Code]; ok && (old.Name != r.Name || old.Credits != r.Credits) {
			issues = append(issues, issue(key+":identity", "WARNING", "Cùng mã nhưng khác tên hoặc tín chỉ; cần xác minh định danh.", n))
		}
		codes[r.Code] = r
		dup := fmt.Sprintf("%d:%s:%s:%s", r.Semester, r.Code, r.Block, r.Track)
		if seen[dup] {
			issues = append(issues, issue(key+":duplicate", "BLOCKER", "Trùng khóa học phần trong cùng phạm vi.", n))
		}
		seen[dup] = true
		if strings.Contains(r.Code, "/") && (d.Kind != "PLAN" || r.SelectionGroup == "") {
			issues = append(issues, issue(key+":placeholder", "WARNING", "Dòng đại diện nhóm lựa chọn; không phải mã học phần chuẩn.", n))
		}
		if r.AssessmentPercent != nil && r.ExamPercent != nil && math.Abs(*r.AssessmentPercent+*r.ExamPercent-100) > 0.001 {
			issues = append(issues, issue(key+":assessment", "WARNING", "Tổng tỷ lệ đánh giá khác 100%.", n))
		}
		if r.GraduationCredits != nil && r.NonAccumulating && *r.GraduationCredits != 0 {
			issues = append(issues, issue(key+":nonacc", "BLOCKER", "Môn không tích lũy đang được tính vào tốt nghiệp.", n))
		}
	}
	// Applied curricula may be imported in parts; graduation rules belong to the framework.
	if d.Kind == "APPLIED" {
		return issues
	}
	blocks := map[string]Block{}
	for _, b := range d.Blocks {
		if _, ok := blocks[b.Code]; ok || b.Code == "" {
			issues = append(issues, issue("block:"+b.Code, "BLOCKER", "Mã khối trống hoặc trùng.", -1))
		}
		blocks[b.Code] = b
	}
	for _, b := range d.Blocks {
		path := map[string]bool{}
		current := b.Code
		for current != "" {
			if path[current] {
				issues = append(issues, issue("cycle:"+b.Code, "BLOCKER", "Cây khối kiến thức có chu trình.", -1))
				break
			}
			path[current] = true
			v, ok := blocks[current]
			if !ok {
				issues = append(issues, issue("parent:"+b.Code, "BLOCKER", "Thiếu khối cha.", -1))
				break
			}
			current = v.Parent
		}
	}
	for _, item := range d.Items {
		if d.Kind == "FRAMEWORK" {
			if _, ok := blocks[item.Block]; len(blocks) > 0 && !ok {
				issues = append(issues, issue("missing-block:"+item.Code, "BLOCKER", "Học phần tham chiếu khối không tồn tại.", item.Index))
			}
		}
	}
	rootTotal := 0.0
	for _, b := range d.Blocks {
		if b.Parent == "" && !b.NonAccumulating && b.Credits != nil {
			rootTotal += *b.Credits
		}
		children := 0.0
		hasChildren := false
		for _, child := range d.Blocks {
			if child.Parent == b.Code && !child.NonAccumulating && child.Credits != nil {
				children += *child.Credits
				hasChildren = true
			}
		}
		if hasChildren && b.Credits != nil && math.Abs(children-*b.Credits) > 0.001 {
			issues = append(issues, issue("block-total:"+b.Code, "WARNING", "Tổng tín chỉ khối con khác khối cha: "+b.Code, -1))
		}
	}
	if len(d.Blocks) > 0 && d.GraduationCredits != nil && math.Abs(rootTotal-*d.GraduationCredits) > 0.001 {
		issues = append(issues, issue("graduation-total", "WARNING", "Tổng các khối gốc khác yêu cầu tín chỉ tốt nghiệp.", -1))
	}
	for _, g := range d.Selections {
		if g.Block != "" {
			if _, ok := blocks[g.Block]; d.Kind == "FRAMEWORK" && !ok {
				issues = append(issues, issue("selection-block:"+g.Code, "BLOCKER", "Nhóm tự chọn tham chiếu khối không tồn tại.", -1))
			}
		}
		if g.Minimum == nil {
			issues = append(issues, issue("selection:"+g.Code, "WARNING", "Chỉ tiêu tự chọn chưa xác định: "+g.Code, -1))
		} else if *g.Minimum < 0 {
			issues = append(issues, issue("selection:"+g.Code, "BLOCKER", "Chỉ tiêu tự chọn âm.", -1))
		}
	}
	if d.Kind == "PLAN" {
		return append(issues, planIssues(d)...)
	}
	for n, s := range d.Summaries {
		required := 0.0
		for _, r := range d.Items {
			if r.Semester == s.Semester && (r.Track == "" || r.Track == "COMMON" || r.Track == s.Track) && !r.NonAccumulating && r.Requirement == "REQUIRED" {
				required += r.Credits
			}
		}
		if math.Abs(required+s.Select-s.Total) > 0.001 {
			issues = append(issues, issue(fmt.Sprintf("summary:%d", n), "WARNING", fmt.Sprintf("HK%d: tổng trong văn bản %.2f TC; tính lại %.2f TC (không tích lũy đã loại).", s.Semester, s.Total, required+s.Select), -1))
		}
	}
	return issues
}

// Origins of the rows of a specialized curriculum cloned from its common part (SPEC 18).
const (
	OriginInherited = "INHERITED"
	OriginOwn       = "REPLACED"
	OriginAdjusted  = "ADJUSTED"
)

// CloneItems copies the common part into a specialized curriculum: every common row outside the
// semesters the specialization teaches, except a course the specialization keeps in that semester.
// Own rows stay as they are; an adjusted row is an edited copy and does not claim its semester.
// It returns the rows by semester and the semesters taken over by the specialization.
func CloneItems(base, own []Item) ([]Item, []int) {
	semesters := map[int]bool{}
	kept := map[string]bool{}
	for _, r := range own {
		if r.Origin != OriginAdjusted {
			semesters[r.Semester] = true
		}
		kept[fmt.Sprintf("%d:%s", r.Semester, courseBaseCode(r.Code))] = true
	}
	result := []Item{}
	for _, r := range base {
		if semesters[r.Semester] || kept[fmt.Sprintf("%d:%s", r.Semester, courseBaseCode(r.Code))] {
			continue
		}
		r.Origin = OriginInherited
		result = append(result, r)
	}
	for _, r := range own {
		if r.Origin != OriginAdjusted {
			r.Origin = OriginOwn
		}
		result = append(result, r)
	}
	sort.SliceStable(result, func(i, j int) bool { return result[i].Semester < result[j].Semester })
	for n := range result {
		result[n].Index = n
	}
	replacement := []int{}
	for semester := range semesters {
		replacement = append(replacement, semester)
	}
	sort.Ints(replacement)
	return result, replacement
}

func Compose(base []Item, replacement []Item, semesters []int, count int) ([]Item, error) {
	scope := map[int]bool{}
	for _, s := range semesters {
		if s < 1 || s > count || scope[s] {
			return nil, fmt.Errorf("Phạm vi kỳ thay thế không hợp lệ.")
		}
		scope[s] = true
	}
	if len(scope) == 0 {
		return nil, fmt.Errorf("Thiếu kỳ thay thế.")
	}
	result := []Item{}
	for _, r := range base {
		if !scope[r.Semester] {
			r.Origin = "INHERITED"
			result = append(result, r)
		}
	}
	for _, r := range replacement {
		if !scope[r.Semester] {
			return nil, fmt.Errorf("Dòng chuyên ngành nằm ngoài kỳ thay thế.")
		}
		r.Origin = "REPLACED"
		result = append(result, r)
	}
	sort.SliceStable(result, func(i, j int) bool { return result[i].Semester < result[j].Semester })
	deduplicated := []Item{}
	seen := map[string]string{}
	for _, item := range result {
		key := fmt.Sprintf("%d:%s:%s:%s", item.Semester, item.Code, item.Block, item.Track)
		payload := item
		payload.Index = 0
		canonical, _ := json.Marshal(payload)
		if prior, ok := seen[key]; ok && prior == string(canonical) {
			continue
		}
		seen[key] = string(canonical)
		deduplicated = append(deduplicated, item)
	}
	result = deduplicated
	for n := range result {
		result[n].Index = n
	}
	return result, nil
}
func Summarize(d Document) Totals {
	t := Totals{}
	for _, r := range d.Items {
		t.Offered += r.Credits
		if r.NonAccumulating {
			t.NonAccumulating += r.Credits
		} else if r.Requirement == "REQUIRED" {
			t.Required += r.Credits
		} else {
			t.ElectiveOffered += r.Credits
		}
	}
	if len(d.Selections) > 0 {
		v := 0.0
		complete := true
		for _, g := range d.Selections {
			if g.Minimum == nil {
				complete = false
			} else {
				v += *g.Minimum
			}
		}
		if complete {
			t.RequiredToSelect = &v
		}
	}
	if d.Kind == "PLAN" {
		registrationTotals(d, &t)
	}
	return t
}
