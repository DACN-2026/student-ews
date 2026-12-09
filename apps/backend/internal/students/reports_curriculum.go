package students

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"strings"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
)

// CurriculumStatisticsParams adds the framework to the statistics scope; an empty code selects the
// framework most evaluated students are compared with (SPEC 12 §5).
type CurriculumStatisticsParams struct {
	StatisticsParams
	FrameworkCode string
	// Scope keeps the students compared with one part of the framework (COMMON, TRACK); empty keeps all.
	Scope string
}

type FrameworkOption struct {
	Code     string `json:"code"`
	Name     string `json:"name"`
	Students int    `json:"students"`
}

type FrameworkBlockStatistics struct {
	Code            string   `json:"code"`
	Parent          string   `json:"parent"`
	Name            string   `json:"name"`
	RequiredCredits *float64 `json:"required_credits"`
	NonAccumulating bool     `json:"non_accumulating"`
	Students        int      `json:"students"`
	AverageCounted  *float64 `json:"average_counted_credits"`
	Completed       int      `json:"completed"`
}

type FrameworkRequirementStatistics struct {
	CourseCode      string         `json:"course_code"`
	CourseName      string         `json:"course_name"`
	Block           string         `json:"block_code"`
	Credits         float64        `json:"credits"`
	NonAccumulating bool           `json:"non_accumulating"`
	Semester        int            `json:"semester"`
	Students        int            `json:"students"`
	Statuses        map[string]int `json:"statuses"`
}

type GroupChoice struct {
	CourseCode string  `json:"course_code"`
	CourseName string  `json:"course_name"`
	Credits    float64 `json:"credits"`
	Passed     int     `json:"passed"`
	InProgress int     `json:"in_progress"`
}

type FrameworkGroupStatistics struct {
	Code           string        `json:"code"`
	Name           string        `json:"name"`
	Block          string        `json:"block_code"`
	MinimumCredits *float64      `json:"minimum_credits"`
	Students       int           `json:"students"`
	AverageEarned  *float64      `json:"average_earned_credits"`
	Met            int           `json:"met"`
	Short          int           `json:"short"`
	Choices        []GroupChoice `json:"choices"`
}

// MappingCourse is a course with distinct students; FrameworkCode is set for courses outside the track.
type MappingCourse struct {
	CourseCode    string `json:"course_code"`
	CourseName    string `json:"course_name"`
	FrameworkCode string `json:"framework_code"`
	Students      int    `json:"students"`
}

type CurriculumStatisticsReport struct {
	StatisticsScope
	Frameworks            []FrameworkOption                `json:"frameworks"`
	FrameworkCode         string                           `json:"framework_code"`
	FrameworkName         string                           `json:"framework_name"`
	GraduationCredits     *float64                         `json:"graduation_credits"`
	Active                int                              `json:"active"`
	Statuses              []StatisticsBucket               `json:"statuses"`
	Evaluated             int                              `json:"evaluated"`
	Tracks                []StatisticsBucket               `json:"tracks"`
	AverageCountedCredits *float64                         `json:"average_counted_credits"`
	CreditBands           []StatisticsBucket               `json:"credit_bands"`
	Scopes                []StatisticsBucket               `json:"scopes"`
	Blocks                []FrameworkBlockStatistics       `json:"blocks"`
	Requirements          []FrameworkRequirementStatistics `json:"requirements"`
	Groups                []FrameworkGroupStatistics       `json:"groups"`
	OutsideProgram        []MappingCourse                  `json:"outside_program"`
	OutsideTrack          []MappingCourse                  `json:"outside_track"`
	Issues                []StatisticsBucket               `json:"issues"`
}

type CurriculumStatisticsStudent struct {
	StudentID          string   `json:"student_id"`
	Name               string   `json:"name"`
	ClassCode          string   `json:"class_code"`
	SpecializationCode string   `json:"specialization_code"`
	StudyProgramCode   string   `json:"study_program_code"`
	Track              string   `json:"track"`
	Status             string   `json:"status"`
	EvaluationSemester *int     `json:"evaluation_semester"`
	CountedCredits     float64  `json:"counted_credits"`
	GraduationCredits  *float64 `json:"graduation_credits"`
	Scope              string   `json:"scope"`
	InProgressCredits  float64  `json:"in_progress_credits"`
	Detail             string   `json:"detail"`
}

type CurriculumStatisticsStudentList struct {
	Metric string                        `json:"metric"`
	Items  []CurriculumStatisticsStudent `json:"items"`
}

// CurriculumNotRun marks an active student without a stored result of the term.
const CurriculumNotRun = "NOT_RUN"

var progressStatuses = []struct{ Key, Label string }{{CurriculumInProgress, "Đang thực hiện"}, {CurriculumCompleted, "Hoàn thành phần đối chiếu"}, {CurriculumUndetermined, "Chưa xác định CTĐT/khung"}, {CurriculumNoData, "Chưa có dữ liệu"}, {CurriculumNotRun, "Chưa kiểm tra"}}

var trackLabels = map[string]string{"SOFTWARE_ENGINEERING": "Kỹ thuật phần mềm", "NETWORK": "Mạng máy tính", "DATA_SCIENCE": "Khoa học dữ liệu", trackNone: "Chưa chọn chuyên ngành"}

// trackNone keys the students compared with the common part only.
const trackNone = "NONE"

var progressScopes = []struct{ Key, Label string }{{curriculum.ScopeTrack, "Phần chung + chuyên ngành"}, {curriculum.ScopeCommon, "Phần chung"}}

var curriculumIssues = []struct{ Key, Label string }{{"OUTSIDE_PROGRAM", "Có học phần ngoài CTĐT áp dụng"}, {"OUTSIDE_TRACK", "Có học phần chuyên ngành chưa tính vào khung (khác nhánh hoặc chưa chọn chuyên ngành)"}, {"UNRECORDED", "Có lượt học cần nhập lại kết quả"}, {"NO_SCHEDULE", "Chưa có kế hoạch học kỳ (không xác định kỳ thứ N)"}}

const creditBandStep = 30

// creditBand keys the counted credits by steps of 30, e.g. "60" for 60–<90; the last band holds every
// student from 30 credits below the graduation credits, e.g. "120" for ≥ 120 of 150 (SPEC 14 §10.4).
func creditBand(counted float64, graduation float64) string {
	top := topCreditBand(graduation)
	if counted+creditTolerance >= top {
		return fmt.Sprintf("%g", top)
	}
	return fmt.Sprintf("%d", int(math.Floor(counted/creditBandStep))*creditBandStep)
}

// topCreditBand is the lower bound of the last credit band.
func topCreditBand(graduation float64) float64 {
	return math.Max(0, math.Ceil(graduation/creditBandStep)-1) * creditBandStep
}

var requirementLabels = map[string]string{RequirementCompleted: "Đạt", RequirementInProgress: "Đang học", RequirementNotPassed: "Chưa đạt", RequirementNotTaken: "Chưa học", RequirementUnrecorded: "Cần nhập lại"}

type curriculumEntry struct {
	profile        Profile
	classCode      string
	cohortCode     string
	specialization string
	item           CurriculumProgressDetail
	evaluated      bool
	metrics        map[string]string
}

func (e curriculumEntry) student(detail string) CurriculumStatisticsStudent {
	item := e.item
	result := CurriculumStatisticsStudent{StudentID: e.profile.StudentID, Name: e.profile.Name, ClassCode: e.classCode, StudyProgramCode: item.StudyProgramCode, Track: item.Track, Scope: item.Scope, Status: item.Status, EvaluationSemester: item.EvaluationSemester, CountedCredits: item.CountedCredits, GraduationCredits: item.GraduationCredits, InProgressCredits: item.InProgressCredits, Detail: detail}
	if e.specialization != statisticsNone {
		result.SpecializationCode = e.specialization
	}
	return result
}

func isEvaluatedStatus(status string) bool {
	return status == CurriculumInProgress || status == CurriculumCompleted
}

// classifyCurriculum lists the framework metrics of an evaluated student (SPEC 12 §4.9).
func classifyCurriculum(e *curriculumEntry) {
	item := e.item
	add := func(metric, detail string) { e.metrics[metric] = detail }
	add("track:"+cmp.Or(item.Track, trackNone), "")
	add("scope:"+item.Scope, "")
	graduation := 150.0
	if item.GraduationCredits != nil {
		graduation = *item.GraduationCredits
	}
	add("credits:"+creditBand(item.CountedCredits, graduation), fmt.Sprintf("%g TC", item.CountedCredits))
	for _, r := range item.Requirements {
		add("requirement:"+r.CourseCode+":"+r.Status, attemptsDetail(r.Attempts))
		if r.Status == RequirementUnrecorded {
			add("issue:UNRECORDED", appendDetail(e.metrics["issue:UNRECORDED"], r.CourseCode))
		}
	}
	for _, g := range item.Groups {
		detail := fmt.Sprintf("%g + %g đang học / %s TC", g.EarnedCredits, g.InProgressCredits, optionalCredits(g.MinimumCredits))
		if g.Status == GroupMet {
			add("group:"+g.Code+":MET", detail)
		} else {
			add("group:"+g.Code+":SHORT", detail)
		}
		for _, c := range g.Courses {
			if c.Status == RequirementCompleted || c.Status == RequirementInProgress {
				add("choice:"+g.Code+":"+c.CourseCode, requirementLabels[c.Status])
			}
		}
	}
	for _, block := range item.Blocks {
		if block.Completed {
			add("block:"+block.Code+":COMPLETED", fmt.Sprintf("%g TC", block.CountedCredits))
		} else {
			add("block:"+block.Code+":INCOMPLETE", fmt.Sprintf("%g / %s TC", block.CountedCredits, optionalCredits(block.RequiredCredits)))
		}
	}
	for _, c := range item.OutsideProgram {
		code := curriculum.CourseBaseCode(c.CourseCode)
		add("outside_program:"+code, c.YearStudy+" "+c.TermCode)
		add("issue:OUTSIDE_PROGRAM", appendDetail(e.metrics["issue:OUTSIDE_PROGRAM"], code))
	}
	for _, c := range item.OutsideTrack {
		add("outside_track:"+c.FrameworkCode, c.CourseCode)
		add("issue:OUTSIDE_TRACK", appendDetail(e.metrics["issue:OUTSIDE_TRACK"], c.CourseCode))
	}
	for _, issue := range item.Issues {
		if issue.Kind == "NO_SCHEDULE" {
			add("issue:"+issue.Kind, "")
		}
	}
}

func attemptsDetail(attempts []RequirementAttempt) string {
	parts := []string{}
	for _, a := range attempts {
		parts = append(parts, a.CourseCode+" "+attemptTermLabel(CourseRegistration{YearStudy: a.YearStudy, TermCode: a.TermCode, RecognitionKind: a.RecognitionKind}))
	}
	return strings.Join(parts, "; ")
}

func appendDetail(detail, value string) string {
	if detail == "" {
		return value
	}
	if strings.Contains(", "+detail+", ", ", "+value+", ") {
		return detail
	}
	return detail + ", " + value
}

func optionalCredits(value *float64) string {
	if value == nil {
		return "—"
	}
	return fmt.Sprintf("%g", *value)
}

// loadCurriculumStatistics reads the stored framework results of every active student of the scope at
// the term.
func (s *Service) loadCurriculumStatistics(ctx context.Context, params CurriculumStatisticsParams) (StatisticsScope, []curriculumEntry, error) {
	if params.AcademicTermID < 1 {
		return StatisticsScope{}, nil, invalid("Chọn học kỳ báo cáo.")
	}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return StatisticsScope{}, nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	scope, err := resolveStatisticsScope(ctx, q, params.StatisticsParams)
	if err != nil {
		return scope.StatisticsScope, nil, err
	}
	rows, err := q.StudentsForStatistics(ctx, db.StudentsForStatisticsParams{ScopeAccountID: auth.ScopeAccountID(ctx), AcademicTermID: params.AcademicTermID, StudentClassID: scope.classID, CohortID: scope.cohortID})
	if err != nil {
		return scope.StatisticsScope, nil, err
	}
	stored, err := q.CurriculumProgressDetailsForTerm(ctx, db.CurriculumProgressDetailsForTermParams{AcademicTermID: params.AcademicTermID, CohortID: scope.cohortID, StudentClassID: scope.classID, ScopeAccountID: auth.ScopeAccountID(ctx)})
	if err != nil {
		return scope.StatisticsScope, nil, err
	}
	details := map[int64][]byte{}
	for _, row := range stored {
		details[row.StudentID] = row.Detail
	}
	entries := []curriculumEntry{}
	for _, row := range rows {
		p := profile(row.Student, false)
		specialization := scope.specializationOf(p.ProgramCode)
		if !p.IsInClass || p.StatusCode != "1" || !scope.inScope(p.ProgramCode, specialization) {
			continue
		}
		// The stored result of the term is read; a student without one is not run yet (SPEC 11 §7).
		item := CurriculumProgressDetail{CurriculumProgressSummary: CurriculumProgressSummary{StudentID: p.StudentID, Name: p.Name, StudyProgramCode: p.ProgramCode, Status: CurriculumNotRun}}
		if detail, ok := details[row.Student.ID]; ok {
			if err = json.Unmarshal(detail, &item); err != nil {
				return scope.StatisticsScope, nil, err
			}
		}
		if params.Scope != "" && item.Scope != params.Scope {
			continue
		}
		entry := curriculumEntry{profile: p, classCode: row.ClassCode, cohortCode: row.CohortCode, specialization: specialization, item: item, metrics: map[string]string{"progress:" + item.Status: ""}}
		entries = append(entries, entry)
	}
	return scope.StatisticsScope, entries, tx.Commit(ctx)
}

// selectFramework lists the frameworks of the evaluated students and marks those of the selected one.
func selectFramework(entries []curriculumEntry, code string) ([]FrameworkOption, string, error) {
	options := []FrameworkOption{}
	index := map[string]int{}
	for _, e := range entries {
		if !isEvaluatedStatus(e.item.Status) {
			continue
		}
		i, ok := index[e.item.FrameworkCode]
		if !ok {
			i = len(options)
			index[e.item.FrameworkCode] = i
			options = append(options, FrameworkOption{Code: e.item.FrameworkCode, Name: e.item.FrameworkName})
		}
		options[i].Students++
	}
	sort.SliceStable(options, func(a, b int) bool { return options[a].Students > options[b].Students })
	if code == "" && len(options) > 0 {
		code = options[0].Code
	}
	if _, ok := index[code]; code != "" && !ok {
		return options, code, invalid("Không có sinh viên được đối chiếu với khung " + code + " trong phạm vi.")
	}
	for i := range entries {
		if isEvaluatedStatus(entries[i].item.Status) && entries[i].item.FrameworkCode == code {
			entries[i].evaluated = true
			classifyCurriculum(&entries[i])
		}
	}
	return options, code, nil
}

// CurriculumStatistics aggregates framework progress of a term and scope (SPEC 12 §4.9).
func (s *Service) CurriculumStatistics(ctx context.Context, params CurriculumStatisticsParams) (CurriculumStatisticsReport, error) {
	scope, entries, err := s.loadCurriculumStatistics(ctx, params)
	result := CurriculumStatisticsReport{StatisticsScope: scope}
	if err != nil {
		return result, err
	}
	options, code, err := selectFramework(entries, params.FrameworkCode)
	if err != nil {
		return result, err
	}
	result.Frameworks, result.FrameworkCode = options, code
	buildCurriculumStatistics(&result, entries)
	return result, nil
}

func buildCurriculumStatistics(result *CurriculumStatisticsReport, entries []curriculumEntry) {
	counts := map[string]int{}
	for _, e := range entries {
		for metric := range e.metrics {
			counts[metric]++
		}
	}
	bucket := func(metric, key, label string) StatisticsBucket {
		return StatisticsBucket{Key: key, Label: label, Metric: metric, Students: counts[metric]}
	}
	result.Active = len(entries)
	result.Statuses = []StatisticsBucket{}
	for _, status := range progressStatuses {
		result.Statuses = append(result.Statuses, bucket("progress:"+status.Key, status.Key, status.Label))
	}
	result.Tracks, result.Scopes, result.CreditBands, result.Issues = []StatisticsBucket{}, []StatisticsBucket{}, []StatisticsBucket{}, []StatisticsBucket{}
	result.Blocks, result.Requirements, result.Groups = []FrameworkBlockStatistics{}, []FrameworkRequirementStatistics{}, []FrameworkGroupStatistics{}
	result.OutsideProgram, result.OutsideTrack = []MappingCourse{}, []MappingCourse{}

	blocks := map[string]*FrameworkBlockStatistics{}
	blockCounted := map[string][]float64{}
	blockOrder := []string{}
	requirements := map[string]*FrameworkRequirementStatistics{}
	groups := map[string]*FrameworkGroupStatistics{}
	groupEarned := map[string][]float64{}
	groupOrder := []string{}
	choices := map[string]map[string]*GroupChoice{}
	outsideProgram, outsideTrack := map[string]*MappingCourse{}, map[string]*MappingCourse{}
	tracks := []string{}
	var counted []float64
	for _, e := range entries {
		if !e.evaluated {
			continue
		}
		item := e.item
		result.Evaluated++
		result.FrameworkName = item.FrameworkName
		if result.GraduationCredits == nil {
			result.GraduationCredits = item.GraduationCredits
		}
		counted = append(counted, item.CountedCredits)
		if track := cmp.Or(item.Track, trackNone); !contains(tracks, track) {
			tracks = append(tracks, track)
		}
		for _, b := range item.Blocks {
			row := blocks[b.Code]
			if row == nil {
				row = &FrameworkBlockStatistics{Code: b.Code, Parent: b.Parent, Name: b.Name, RequiredCredits: b.RequiredCredits, NonAccumulating: b.NonAccumulating}
				blocks[b.Code] = row
				blockOrder = append(blockOrder, b.Code)
			}
			row.Students++
			blockCounted[b.Code] = append(blockCounted[b.Code], b.CountedCredits)
		}
		for _, r := range item.Requirements {
			row := requirements[r.CourseCode]
			if row == nil {
				row = &FrameworkRequirementStatistics{CourseCode: r.CourseCode, CourseName: r.CourseName, Block: r.Block, Credits: r.Credits, NonAccumulating: r.NonAccumulating, Semester: r.Semester, Statuses: map[string]int{}}
				requirements[r.CourseCode] = row
			}
			row.Students++
			if r.Semester > 0 && (row.Semester == 0 || r.Semester < row.Semester) {
				row.Semester = r.Semester
			}
		}
		for _, g := range item.Groups {
			row := groups[g.Code]
			if row == nil {
				row = &FrameworkGroupStatistics{Code: g.Code, Name: g.Name, Block: g.Block, MinimumCredits: g.MinimumCredits, Choices: []GroupChoice{}}
				groups[g.Code] = row
				groupOrder = append(groupOrder, g.Code)
				choices[g.Code] = map[string]*GroupChoice{}
			}
			row.Students++
			groupEarned[g.Code] = append(groupEarned[g.Code], g.EarnedCredits)
			for _, c := range g.Courses {
				if c.Status != RequirementCompleted && c.Status != RequirementInProgress {
					continue
				}
				choice := choices[g.Code][c.CourseCode]
				if choice == nil {
					choice = &GroupChoice{CourseCode: c.CourseCode, CourseName: c.CourseName, Credits: c.Credits}
					choices[g.Code][c.CourseCode] = choice
				}
				if c.Status == RequirementCompleted {
					choice.Passed++
				} else {
					choice.InProgress++
				}
			}
		}
		seen := map[string]bool{}
		for _, c := range item.OutsideProgram {
			if code := curriculum.CourseBaseCode(c.CourseCode); !seen["p"+code] {
				seen["p"+code] = true
				countMapping(outsideProgram, code, c.CourseName, "")
			}
		}
		for _, c := range item.OutsideTrack {
			if !seen["t"+c.FrameworkCode] {
				seen["t"+c.FrameworkCode] = true
				countMapping(outsideTrack, c.FrameworkCode, c.CourseName, c.FrameworkCode)
			}
		}
	}
	result.AverageCountedCredits = average(counted)
	for _, track := range tracks {
		label := trackLabels[track]
		if label == "" {
			label = track
		}
		result.Tracks = append(result.Tracks, bucket("track:"+track, track, label))
	}
	if result.Evaluated > 0 {
		graduation := 150.0
		if result.GraduationCredits != nil {
			graduation = *result.GraduationCredits
		}
		top := topCreditBand(graduation)
		for lower := 0.0; lower < top; lower += creditBandStep {
			key := fmt.Sprintf("%g", lower)
			result.CreditBands = append(result.CreditBands, bucket("credits:"+key, key, fmt.Sprintf("%g–<%g TC", lower, lower+creditBandStep)))
		}
		key := fmt.Sprintf("%g", top)
		result.CreditBands = append(result.CreditBands, bucket("credits:"+key, key, fmt.Sprintf("≥ %g TC", top)))
		for _, scope := range progressScopes {
			result.Scopes = append(result.Scopes, bucket("scope:"+scope.Key, scope.Key, scope.Label))
		}
		for _, issue := range curriculumIssues {
			result.Issues = append(result.Issues, bucket("issue:"+issue.Key, issue.Key, issue.Label))
		}
	}
	order := map[string]int{}
	for n, code := range blockOrder {
		order[code] = n
		row := blocks[code]
		row.AverageCounted = average(blockCounted[code])
		row.Completed = counts["block:"+code+":COMPLETED"]
		result.Blocks = append(result.Blocks, *row)
	}
	for _, row := range requirements {
		for status := range requirementLabels {
			if n := counts["requirement:"+row.CourseCode+":"+status]; n > 0 {
				row.Statuses[status] = n
			}
		}
		result.Requirements = append(result.Requirements, *row)
	}
	sort.Slice(result.Requirements, func(a, b int) bool {
		x, y := result.Requirements[a], result.Requirements[b]
		if order[x.Block] != order[y.Block] {
			return order[x.Block] < order[y.Block]
		}
		// Courses without a semester are not in the applied curriculum; they close their block.
		if dx, dy := semesterOrder(x.Semester), semesterOrder(y.Semester); dx != dy {
			return dx < dy
		}
		return x.CourseCode < y.CourseCode
	})
	for _, code := range groupOrder {
		row := groups[code]
		row.AverageEarned = average(groupEarned[code])
		row.Met, row.Short = counts["group:"+code+":MET"], counts["group:"+code+":SHORT"]
		for _, choice := range choices[code] {
			row.Choices = append(row.Choices, *choice)
		}
		sort.Slice(row.Choices, func(a, b int) bool {
			x, y := row.Choices[a], row.Choices[b]
			if x.Passed+x.InProgress != y.Passed+y.InProgress {
				return x.Passed+x.InProgress > y.Passed+y.InProgress
			}
			return x.CourseCode < y.CourseCode
		})
		result.Groups = append(result.Groups, *row)
	}
	result.OutsideProgram = sortedMappings(outsideProgram, 20)
	result.OutsideTrack = sortedMappings(outsideTrack, 20)
}

func semesterOrder(semester int) int {
	if semester == 0 {
		return math.MaxInt
	}
	return semester
}

func contains(values []string, value string) bool {
	for _, v := range values {
		if v == value {
			return true
		}
	}
	return false
}

func countMapping(entries map[string]*MappingCourse, code, name, frameworkCode string) {
	if entries[code] == nil {
		entries[code] = &MappingCourse{CourseCode: code, CourseName: cleanCourseName(name), FrameworkCode: frameworkCode}
	}
	entries[code].Students++
}

// sortedMappings orders courses by students, then code; limit 0 keeps all.
func sortedMappings(entries map[string]*MappingCourse, limit int) []MappingCourse {
	result := []MappingCourse{}
	for _, entry := range entries {
		result = append(result, *entry)
	}
	sort.Slice(result, func(a, b int) bool {
		if result[a].Students != result[b].Students {
			return result[a].Students > result[b].Students
		}
		return result[a].CourseCode < result[b].CourseCode
	})
	if limit > 0 && len(result) > limit {
		result = result[:limit]
	}
	return result
}

var curriculumMetricPrefixes = []string{"progress:", "track:", "scope:", "credits:", "block:", "requirement:", "group:", "choice:", "outside_program:", "outside_track:", "issue:"}

func validCurriculumMetric(metric string) bool {
	for _, prefix := range curriculumMetricPrefixes {
		if strings.HasPrefix(metric, prefix) && len(metric) > len(prefix) {
			return true
		}
	}
	return false
}

// CurriculumStatisticsStudents lists the students of one framework metric, in the same scope.
func (s *Service) CurriculumStatisticsStudents(ctx context.Context, params CurriculumStatisticsParams, metric string) (CurriculumStatisticsStudentList, error) {
	result := CurriculumStatisticsStudentList{Metric: metric, Items: []CurriculumStatisticsStudent{}}
	if !validCurriculumMetric(metric) {
		return result, invalid("Chỉ số báo cáo không hợp lệ.")
	}
	_, entries, err := s.loadCurriculumStatistics(ctx, params)
	if err != nil {
		return result, err
	}
	if _, _, err := selectFramework(entries, params.FrameworkCode); err != nil {
		return result, err
	}
	for _, entry := range entries {
		if detail, ok := entry.metrics[metric]; ok {
			result.Items = append(result.Items, entry.student(detail))
		}
	}
	return result, nil
}
