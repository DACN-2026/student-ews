package students

import (
	"context"
	"fmt"
	"sort"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
)

// Framework completion statuses of a student (SPEC 11 §4.5).
const (
	CurriculumCompleted    = "COMPLETED"
	CurriculumInProgress   = "IN_PROGRESS"
	CurriculumUndetermined = "UNDETERMINED"
	CurriculumNoData       = "NO_DATA"
)

// Framework requirement statuses (SPEC 11 §4.2).
const (
	RequirementCompleted  = "COMPLETED"
	RequirementUnrecorded = "UNRECORDED"
	RequirementInProgress = "IN_PROGRESS"
	RequirementNotPassed  = "NOT_PASSED"
	RequirementNotTaken   = "NOT_TAKEN"
)

var curriculumOrder = map[string]int{CurriculumUndetermined: 0, CurriculumInProgress: 1, CurriculumCompleted: 2, CurriculumNoData: 3}

const creditTolerance = 0.001

type RequirementAttempt struct {
	CourseCode      string  `json:"course_code"`
	CourseName      string  `json:"course_name"`
	Credits         float64 `json:"credits"`
	YearStudy       string  `json:"year_study"`
	TermCode        string  `json:"term_code"`
	ResultStatus    string  `json:"result_status"`
	RecognitionKind string  `json:"recognition_kind,omitempty"`
}

// CurriculumRequirement is one framework course read for a student; credits are the framework's.
// Semester is the earliest semester of the course in the applied curriculum, 0 when it has none.
type CurriculumRequirement struct {
	CourseCode      string               `json:"course_code"`
	CourseName      string               `json:"course_name"`
	Credits         float64              `json:"credits"`
	Block           string               `json:"block_code"`
	Track           string               `json:"track"`
	Required        bool                 `json:"required"`
	NonAccumulating bool                 `json:"non_accumulating"`
	Semester        int                  `json:"semester"`
	Status          string               `json:"status"`
	Attempts        []RequirementAttempt `json:"attempts"`
}

type CurriculumGroup struct {
	Code              string                  `json:"code"`
	Name              string                  `json:"name"`
	Block             string                  `json:"block_code"`
	Track             string                  `json:"track"`
	MinimumCredits    *float64                `json:"minimum_credits"`
	EarnedCredits     float64                 `json:"earned_credits"`
	InProgressCredits float64                 `json:"in_progress_credits"`
	OfferedCredits    float64                 `json:"offered_credits"`
	Status            string                  `json:"status"`
	Courses           []CurriculumRequirement `json:"courses"`
}

type CurriculumBlock struct {
	Code            string   `json:"code"`
	Parent          string   `json:"parent"`
	Name            string   `json:"name"`
	RequiredCredits *float64 `json:"required_credits"`
	CountedCredits  float64  `json:"counted_credits"`
	NonAccumulating bool     `json:"non_accumulating"`
	Completed       bool     `json:"completed"`
}

// OutsideCourse is an attempt not counted toward the framework; FrameworkCode is set when the
// applied curriculum maps it to a framework course, or adds it to an elective group, outside the
// part the student is compared with.
type OutsideCourse struct {
	RequirementAttempt
	FrameworkCode string `json:"framework_code"`
}

type CurriculumIssue struct {
	Kind    string `json:"kind"`
	Message string `json:"message"`
}

// CurriculumProgressSummary is a student's framework completion at a term. Counted credits are split
// into the framework's common part and the student's track; a student compared with the common
// part only (Scope COMMON) has no track credits.
type CurriculumProgressSummary struct {
	StudentID             string   `json:"student_id"`
	Name                  string   `json:"name"`
	ClassCode             string   `json:"class_code"`
	CohortCode            string   `json:"cohort_code"`
	Active                bool     `json:"active"`
	StudyStatus           string   `json:"study_status"`
	StudyProgramCode      string   `json:"study_program_code"`
	ProgramStatus         string   `json:"program_status"`
	Scope                 string   `json:"scope"`
	Track                 string   `json:"track"`
	EvaluationSemester    *int     `json:"evaluation_semester"`
	CountedCredits        float64  `json:"counted_credits"`
	GraduationCredits     *float64 `json:"graduation_credits"`
	CommonCountedCredits  float64  `json:"common_counted_credits"`
	CommonRequiredCredits float64  `json:"common_required_credits"`
	TrackCountedCredits   float64  `json:"track_counted_credits"`
	TrackRequiredCredits  float64  `json:"track_required_credits"`
	PassedCredits         float64  `json:"passed_credits"`
	InProgressCredits     float64  `json:"in_progress_credits"`
	RemainingRequired     int      `json:"remaining_required"`
	RemainingGroups       int      `json:"remaining_groups"`
	DataIssues            int      `json:"data_issues"`
	Status                string   `json:"status"`
}

type CurriculumProgressDetail struct {
	CurriculumProgressSummary
	AcademicTermID int64                   `json:"academic_term_id"`
	YearStudy      string                  `json:"year_study"`
	TermCode       string                  `json:"term_code"`
	FrameworkCode  string                  `json:"framework_code"`
	FrameworkName  string                  `json:"framework_name"`
	ProgramParts   []string                `json:"program_parts"`
	Blocks         []CurriculumBlock       `json:"blocks"`
	Requirements   []CurriculumRequirement `json:"requirements"`
	Groups         []CurriculumGroup       `json:"groups"`
	OutsideProgram []OutsideCourse         `json:"outside_program"`
	OutsideTrack   []OutsideCourse         `json:"outside_track"`
	Issues         []CurriculumIssue       `json:"issues"`
}

func attemptView(row CourseRegistration) RequirementAttempt {
	return RequirementAttempt{row.CourseCode, row.CourseName, row.Credits, row.YearStudy, row.TermCode, row.ResultStatus, row.RecognitionKind}
}

// requirementStatus reads the attempts at one framework course, oldest first.
func requirementStatus(attempts []CourseRegistration) string {
	if len(attempts) == 0 {
		return RequirementNotTaken
	}
	unrecorded := false
	for _, attempt := range attempts {
		if attempt.ResultStatus == ResultPassed {
			return RequirementCompleted
		}
		unrecorded = unrecorded || attempt.ResultStatus == ResultUnrecorded
	}
	switch {
	case unrecorded:
		return RequirementUnrecorded
	case attempts[len(attempts)-1].ResultStatus == ResultPending:
		return RequirementInProgress
	default:
		return RequirementNotPassed
	}
}

func evaluationTermIncludes(year, term, evalYear, evalTerm string) bool {
	return !termBefore(evalYear, evalTerm, year, term)
}

// partCredits adds credits to the common part or to the track by the framework row's track.
func (item *CurriculumProgressDetail) partCredits(track string, counted, required float64) {
	if track == "" {
		item.CommonCountedCredits += counted
		item.CommonRequiredCredits += required
	} else {
		item.TrackCountedCredits += counted
		item.TrackRequiredCredits += required
	}
}

// evaluateCurriculumProgress compares a student's attempts up to the evaluated term with the
// framework requirements of the program's scope. rows must be ordered oldest term first.
func evaluateCurriculumProgress(item *CurriculumProgressDetail, program curriculum.ProgressProgram, rows []CourseRegistration, evalYear, evalTerm string) {
	item.ProgramStatus, item.Scope, item.Track, item.FrameworkCode, item.FrameworkName, item.ProgramParts = program.Status, program.Scope, program.Track, program.FrameworkCode, program.FrameworkName, program.Parts
	item.Blocks, item.Requirements, item.Groups, item.OutsideProgram, item.OutsideTrack, item.Issues = []CurriculumBlock{}, []CurriculumRequirement{}, []CurriculumGroup{}, []OutsideCourse{}, []OutsideCourse{}, []CurriculumIssue{}
	if item.ProgramParts == nil {
		item.ProgramParts = []string{}
	}
	considered := []CourseRegistration{}
	for _, row := range rows {
		if !row.IsCivicActivity && evaluationTermIncludes(row.YearStudy, row.TermCode, evalYear, evalTerm) {
			considered = append(considered, row)
		}
	}
	defer func() {
		item.DataIssues = len(item.Issues)
		item.CountedCredits = item.CommonCountedCredits + item.TrackCountedCredits
		switch {
		case len(considered) == 0:
			item.Status = CurriculumNoData
		case program.Status != curriculum.ProgramFound:
			item.Status = CurriculumUndetermined
		case item.RemainingRequired+item.RemainingGroups == 0:
			item.Status = CurriculumCompleted
		default:
			item.Status = CurriculumInProgress
		}
	}()
	passed := map[string]bool{}
	unrecorded := 0
	for _, row := range considered {
		if row.ResultStatus == ResultPassed && !row.IsNonAccumulating && !passed[curriculum.CourseBaseCode(row.CourseCode)] {
			passed[curriculum.CourseBaseCode(row.CourseCode)] = true
			item.PassedCredits += row.Credits
		}
		if row.ResultStatus == ResultUnrecorded {
			unrecorded++
		}
	}
	if unrecorded > 0 {
		item.Issues = append(item.Issues, CurriculumIssue{"UNRECORDED", fmt.Sprintf("%d lượt học được nhập trước khi lưu kết quả; cần nhập lại file đăng ký.", unrecorded)})
	}
	if program.Status != curriculum.ProgramFound {
		item.Issues = append(item.Issues, CurriculumIssue{program.Status, programStatusMessage(program.Status, item.StudyProgramCode)})
	}
	// Without any attempt nothing is known yet.
	if program.Status != curriculum.ProgramFound || len(considered) == 0 {
		return
	}
	framework := program.Framework
	item.GraduationCredits = framework.GraduationCredits

	// Evaluation semester: the latest scheduled semester whose term is not after the evaluated one.
	if len(program.Schedule) > 0 {
		n := 0
		for _, term := range program.Schedule {
			if evaluationTermIncludes(term.YearCode, term.TermCode, evalYear, evalTerm) && term.Semester > n {
				n = term.Semester
			}
		}
		item.EvaluationSemester = &n
	}

	// The framework rows of the program's scope, one per course code.
	blockNonAccumulating := map[string]bool{}
	blockOrder := map[string]int{}
	blockNames := map[string]string{}
	for n, block := range framework.Blocks {
		blockNonAccumulating[block.Code] = block.NonAccumulating
		blockOrder[block.Code] = n
		blockNames[block.Code] = block.Name
	}
	frameworkRows := map[string]curriculum.Item{}
	codes := []string{}
	for _, row := range framework.Items {
		if row.Track != "" && row.Track != program.Track {
			continue
		}
		if _, seen := frameworkRows[row.Code]; !seen {
			frameworkRows[row.Code] = row
			codes = append(codes, row.Code)
		}
	}
	scopeSelections := map[string]bool{}
	for _, selection := range framework.Selections {
		if selection.Track == "" || selection.Track == program.Track {
			scopeSelections[selection.Code] = true
		}
	}
	semesters := map[string]int{}
	// Courses added to an elective group, by group, keyed by course code without its D suffix.
	additions := map[string][]string{}
	for base, course := range program.Courses {
		if course.Selection != "" {
			additions[course.Selection] = append(additions[course.Selection], base)
			continue
		}
		if prior := semesters[course.FrameworkCode]; prior == 0 || course.Semester < prior {
			semesters[course.FrameworkCode] = course.Semester
		}
	}
	for _, bases := range additions {
		sort.Strings(bases)
	}
	attempts := map[string][]CourseRegistration{}
	addedAttempts := map[string][]CourseRegistration{}
	for _, row := range considered {
		base := curriculum.CourseBaseCode(row.CourseCode)
		course, mapped := program.Courses[base]
		switch {
		case !mapped:
			item.OutsideProgram = append(item.OutsideProgram, OutsideCourse{RequirementAttempt: attemptView(row)})
		case course.Selection != "" && scopeSelections[course.Selection]:
			addedAttempts[base] = append(addedAttempts[base], row)
		case course.Selection != "":
			item.OutsideTrack = append(item.OutsideTrack, OutsideCourse{RequirementAttempt: attemptView(row), FrameworkCode: course.Selection})
		case frameworkRows[course.FrameworkCode].Code == "":
			item.OutsideTrack = append(item.OutsideTrack, OutsideCourse{RequirementAttempt: attemptView(row), FrameworkCode: course.FrameworkCode})
		default:
			attempts[course.FrameworkCode] = append(attempts[course.FrameworkCode], row)
		}
	}
	requirement := func(code string) CurriculumRequirement {
		row := frameworkRows[code]
		result := CurriculumRequirement{CourseCode: code, CourseName: row.Name, Credits: row.Credits, Block: row.Block, Track: row.Track, Required: row.Requirement == "REQUIRED", NonAccumulating: row.NonAccumulating || blockNonAccumulating[row.Block], Semester: semesters[code], Attempts: []RequirementAttempt{}}
		for _, attempt := range attempts[code] {
			result.Attempts = append(result.Attempts, attemptView(attempt))
		}
		// A framework course without a row in the applied curriculum is only not taken: the program is
		// completed term by term and is checked toward the framework only (SPEC 11 §4.4).
		result.Status = requirementStatus(attempts[code])
		return result
	}
	counted := map[string]float64{}
	notCompleted := map[string]bool{}
	for _, code := range codes {
		if frameworkRows[code].Requirement != "REQUIRED" {
			continue
		}
		r := requirement(code)
		switch r.Status {
		case RequirementCompleted:
			counted[r.Block] += r.Credits
		case RequirementInProgress:
			if !r.NonAccumulating {
				item.InProgressCredits += r.Credits
			}
		}
		if r.Status != RequirementCompleted {
			item.RemainingRequired++
			notCompleted[r.Block] = true
		}
		if !r.NonAccumulating {
			done := 0.0
			if r.Status == RequirementCompleted {
				done = r.Credits
			}
			item.partCredits(r.Track, done, r.Credits)
		}
		item.Requirements = append(item.Requirements, r)
	}
	sort.SliceStable(item.Requirements, func(a, b int) bool {
		x, y := item.Requirements[a], item.Requirements[b]
		if blockOrder[x.Block] != blockOrder[y.Block] {
			return blockOrder[x.Block] < blockOrder[y.Block]
		}
		return x.Semester < y.Semester
	})
	for _, selection := range framework.Selections {
		if !scopeSelections[selection.Code] {
			continue
		}
		group := CurriculumGroup{Code: selection.Code, Name: selection.Name, Block: selection.Block, Track: selection.Track, MinimumCredits: selection.Minimum, Status: GroupUnknown, Courses: []CurriculumRequirement{}}
		if group.Name == "" {
			group.Name = blockNames[group.Block]
		}
		choose := func(r CurriculumRequirement) {
			switch r.Status {
			case RequirementCompleted:
				group.EarnedCredits += r.Credits
			case RequirementInProgress:
				group.InProgressCredits += r.Credits
			}
			if r.Semester > 0 {
				group.OfferedCredits += r.Credits
			}
			group.Courses = append(group.Courses, r)
		}
		for _, code := range selection.Eligible {
			row, ok := frameworkRows[code]
			// A course required for the track is not a choice of the group.
			if !ok || row.Requirement == "REQUIRED" {
				continue
			}
			choose(requirement(code))
		}
		// An added course is a choice of the group with the applied curriculum's credits.
		for _, base := range additions[selection.Code] {
			course := program.Courses[base]
			r := CurriculumRequirement{CourseCode: course.Code, CourseName: course.Name, Credits: course.Credits, Block: selection.Block, Track: selection.Track, NonAccumulating: blockNonAccumulating[selection.Block], Semester: course.Semester, Attempts: []RequirementAttempt{}, Status: requirementStatus(addedAttempts[base])}
			for _, attempt := range addedAttempts[base] {
				r.Attempts = append(r.Attempts, attemptView(attempt))
			}
			choose(r)
		}
		contribution, minimum := group.EarnedCredits, 0.0
		if group.MinimumCredits != nil {
			minimum = *group.MinimumCredits
			group.Status = GroupShort
			if group.EarnedCredits+creditTolerance >= minimum {
				group.Status = GroupMet
			}
			contribution = min(group.EarnedCredits, minimum)
		}
		if !blockNonAccumulating[group.Block] {
			counted[group.Block] += contribution
			item.partCredits(group.Track, contribution, minimum)
			item.InProgressCredits += group.InProgressCredits
		}
		if group.Status != GroupMet {
			item.RemainingGroups++
			notCompleted[group.Block] = true
		}
		item.Groups = append(item.Groups, group)
	}
	item.Blocks = curriculumBlocks(framework.Blocks, counted, notCompleted)
	if item.EvaluationSemester == nil {
		item.Issues = append(item.Issues, CurriculumIssue{"NO_SCHEDULE", "Chưa có kế hoạch học kỳ đã công bố cho phạm vi CTĐT; không xác định được kỳ thứ N nên kết quả không đưa vào so sánh khóa."})
	}
}

func programStatusMessage(status, code string) string {
	switch status {
	case curriculum.ProgramNotFound:
		if code == "" {
			return "Hồ sơ sinh viên chưa có mã CTĐT."
		}
		return "Không có CTĐT áp dụng đã công bố mã " + code + "."
	case curriculum.ProgramNoFramework:
		return "CTĐT áp dụng " + code + " chưa tham chiếu khung chương trình."
	default:
		return "Không xác định được nhánh khung của CTĐT chuyên ngành " + code + "."
	}
}

// curriculumBlocks totals counted credits up the block tree; a block is complete when it reaches its
// credits and nothing in it or its children remains. Non-accumulating children stay out of an
// accumulating parent, as in the framework's own totals.
func curriculumBlocks(blocks []curriculum.Block, counted map[string]float64, notCompleted map[string]bool) []CurriculumBlock {
	nonAccumulating := map[string]bool{}
	for _, block := range blocks {
		nonAccumulating[block.Code] = block.NonAccumulating
	}
	children := map[string][]string{}
	for _, block := range blocks {
		if block.Parent != "" && (!block.NonAccumulating || nonAccumulating[block.Parent]) {
			children[block.Parent] = append(children[block.Parent], block.Code)
		}
	}
	// Published frameworks have an acyclic block tree (Validate blocks cycles).
	var total func(code string) (float64, bool)
	total = func(code string) (float64, bool) {
		sum, open := counted[code], notCompleted[code]
		for _, child := range children[code] {
			childSum, childOpen := total(child)
			sum, open = sum+childSum, open || childOpen
		}
		return sum, open
	}
	result := []CurriculumBlock{}
	for _, block := range blocks {
		sum, open := total(block.Code)
		complete := !open && (block.Credits == nil || sum+creditTolerance >= *block.Credits)
		result = append(result, CurriculumBlock{Code: block.Code, Parent: block.Parent, Name: block.Name, RequiredCredits: block.Credits, CountedCredits: sum, NonAccumulating: block.NonAccumulating, Completed: complete})
	}
	return result
}

type programCache struct {
	ctx      context.Context
	q        *db.Queries
	programs map[string]curriculum.ProgressProgram
}

func (c *programCache) get(code string) (curriculum.ProgressProgram, error) {
	if code == "" {
		return curriculum.ProgressProgram{Status: curriculum.ProgramNotFound}, nil
	}
	if program, cached := c.programs[code]; cached {
		return program, nil
	}
	program, err := curriculum.LoadProgressProgram(c.ctx, c.q, code)
	c.programs[code] = program
	return program, err
}

// curriculumProgressFor compares a student with the program of the student's profile. It sorts rows
// in place: recognitions come first and may sit in a later term.
func curriculumProgressFor(cache *programCache, student db.Student, rows []CourseRegistration, evalYear, evalTerm string) (CurriculumProgressDetail, error) {
	sortCourseRegistrations(rows)
	p := profile(student, false)
	item := CurriculumProgressDetail{CurriculumProgressSummary: CurriculumProgressSummary{StudentID: p.StudentID, Name: p.Name, ClassCode: p.ClassCode, Active: p.IsInClass && p.StatusCode == "1", StudyStatus: p.Status, StudyProgramCode: p.ProgramCode}}
	program, err := cache.get(item.StudyProgramCode)
	if err != nil {
		return item, err
	}
	evaluateCurriculumProgress(&item, program, rows, evalYear, evalTerm)
	return item, nil
}

func sortCourseRegistrations(rows []CourseRegistration) {
	sort.SliceStable(rows, func(a, b int) bool {
		if rows[a].YearStudy != rows[b].YearStudy {
			return rows[a].YearStudy < rows[b].YearStudy
		}
		return rows[a].TermCode < rows[b].TermCode
	})
}
