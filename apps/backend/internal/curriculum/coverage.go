package curriculum

import (
	"fmt"
	"math"
	"slices"
	"sort"
	"strings"
	"unicode"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
)

// MappingAddition maps a new elective to an elective group of the framework instead of a course row.
const MappingAddition = "ADDITION"

func validMappingType(t string) bool {
	return t == "SAME" || t == "EQUIVALENT" || t == "SUBSTITUTION" || t == MappingAddition
}

// approvedMapping reports whether a mapping is confirmed and still points into the framework
// version: one of its course rows, or for an addition one of its elective groups.
func approvedMapping(m db.CurriculumMapping, targets []db.CurriculumItem, selections []Selection) bool {
	if m.Status != "CONFIRMED_EQUIVALENT" {
		return false
	}
	if m.MappingType == MappingAddition {
		for _, selection := range selections {
			if selection.Code == m.FrameworkSelectionCode.String {
				return true
			}
		}
		return false
	}
	for _, target := range targets {
		if m.FrameworkItemID.Valid && target.ID == m.FrameworkItemID.Int64 {
			return true
		}
	}
	return false
}

// MappingIssues checks only the rows supplied in this part of the applied curriculum.
func MappingIssues(d Document, targets []db.CurriculumItem, selections []Selection, mappings []db.CurriculumMapping) []Issue {
	result := []Issue{}
	confirmed := map[int]bool{}
	for _, mapping := range mappings {
		if approvedMapping(mapping, targets, selections) {
			confirmed[int(mapping.ItemIndex)] = true
		}
	}
	for index := range d.Items {
		if !confirmed[index] {
			result = append(result, issue(fmt.Sprintf("mapping:%d", index), "BLOCKER", "Học phần chưa có đối soát được duyệt với khung liên kết.", index))
		}
	}
	return result
}

// CoverageBase is the common part a specialized curriculum was cloned from (SPEC 18). It is shown
// for reference only: the dashboard reads the curriculum's own rows.
type CoverageBase struct {
	ID             int64  `json:"id"`
	Code           string `json:"code"`
	Version        int32  `json:"version"`
	Status         string `json:"status"`
	Revision       int32  `json:"revision"`
	ClonedRevision int32  `json:"cloned_revision"`
	Replacement    []int  `json:"replacement_semesters"`
}

type CoverageFramework struct {
	ID                int64    `json:"id"`
	Code              string   `json:"code"`
	Name              string   `json:"name"`
	Version           int32    `json:"version"`
	GraduationCredits *float64 `json:"graduation_credits"`
}

type SemesterReconciliation struct {
	Semester   int `json:"semester"`
	Approved   int `json:"approved"`
	Stale      int `json:"stale"`
	Proposed   int `json:"proposed"`
	Rejected   int `json:"rejected"`
	Unreviewed int `json:"unreviewed"`
}

type MappingDifference struct {
	Position         int     `json:"position"`
	Code             string  `json:"course_code"`
	Name             string  `json:"course_name"`
	Credits          float64 `json:"credits"`
	FrameworkCode    string  `json:"framework_course_code"`
	FrameworkName    string  `json:"framework_course_name"`
	FrameworkCredits float64 `json:"framework_credits"`
	CodeDiffers      bool    `json:"code_differs"`
	NameDiffers      bool    `json:"name_differs"`
	CreditsDiffer    bool    `json:"credits_differ"`
}

// Reconciliation counts the mapping state of each row of one part.
type Reconciliation struct {
	Total           int                      `json:"total"`
	Approved        int                      `json:"approved"`
	Stale           int                      `json:"stale"`
	Proposed        int                      `json:"proposed"`
	Rejected        int                      `json:"rejected"`
	Unreviewed      int                      `json:"unreviewed"`
	QuickCandidates int                      `json:"quick_candidates"`
	ByType          map[string]int           `json:"by_type"`
	BySemester      []SemesterReconciliation `json:"by_semester"`
	Differences     []MappingDifference      `json:"differences"`
}

type CoverageSummary struct {
	RequiredCourses        int     `json:"required_courses"`
	RequiredCovered        int     `json:"required_covered"`
	RequiredCredits        float64 `json:"required_credits"`
	RequiredCoveredCredits float64 `json:"required_covered_credits"`
	NonAccumulatingCourses int     `json:"non_accumulating_courses"`
	NonAccumulatingCovered int     `json:"non_accumulating_covered"`
	Selections             int     `json:"selections"`
	SelectionsMet          int     `json:"selections_met"`
	TargetCredits          float64 `json:"target_credits"`
	CoveredCredits         float64 `json:"covered_credits"`
	PotentialCredits       float64 `json:"potential_credits"`
}

type BlockProgress struct {
	Code            string `json:"code"`
	Parent          string `json:"parent,omitempty"`
	Name            string `json:"name"`
	NonAccumulating bool   `json:"is_non_accumulating"`
	// OutOfScope marks a block whose framework rows all belong to other branches, e.g. B2 for a common part.
	OutOfScope      bool    `json:"is_out_of_scope"`
	Target          float64 `json:"target_credits"`
	Covered         float64 `json:"covered_credits"`
	Potential       float64 `json:"potential_credits"`
	RequiredCourses int     `json:"required_courses"`
	RequiredCovered int     `json:"required_covered"`
	// Courses are the block's own: not those of its sub-blocks.
	Courses []BlockCourse `json:"courses"`
}

// BlockCourse is a required framework course of a block, or an elective the curriculum counts in it.
type BlockCourse struct {
	Code     string  `json:"course_code"`
	Name     string  `json:"course_name"`
	Credits  float64 `json:"credits"`
	Elective bool    `json:"is_elective"`
	Covered  bool    `json:"is_covered"`
	Proposed bool    `json:"is_proposed"`
	Addition bool    `json:"is_addition"`
}

type SelectionCourse struct {
	Code     string  `json:"course_code"`
	Name     string  `json:"course_name"`
	Credits  float64 `json:"credits"`
	Addition bool    `json:"is_addition"`
}

type SelectionProgress struct {
	Code      string            `json:"code"`
	Name      string            `json:"name,omitempty"`
	Block     string            `json:"block_code,omitempty"`
	Track     string            `json:"track,omitempty"`
	Minimum   *float64          `json:"minimum_credits"`
	Covered   float64           `json:"covered_credits"`
	Potential float64           `json:"potential_credits"`
	Eligible  int               `json:"eligible_courses"`
	Courses   []SelectionCourse `json:"courses"`
}

type MissingCourse struct {
	Code        string  `json:"course_code"`
	Name        string  `json:"course_name"`
	Credits     float64 `json:"credits"`
	Block       string  `json:"block_code,omitempty"`
	Track       string  `json:"track,omitempty"`
	Requirement string  `json:"requirement"`
	Selection   string  `json:"selection_code,omitempty"`
	Proposed    bool    `json:"is_proposed"`
}

type OutsideCourse struct {
	Position  int     `json:"position"`
	Code      string  `json:"course_code"`
	Name      string  `json:"course_name"`
	Credits   float64 `json:"credits"`
	Semester  int     `json:"semester"`
	Selection string  `json:"selection_code,omitempty"`
}

// CoverageReport is the dashboard of an applied curriculum (SPEC 17).
type CoverageReport struct {
	Status         string              `json:"status"`
	Framework      *CoverageFramework  `json:"framework"`
	Track          string              `json:"track"`
	Base           *CoverageBase       `json:"base"`
	Origins        map[string]int      `json:"origins"`
	Reconciliation Reconciliation      `json:"reconciliation"`
	Summary        CoverageSummary     `json:"summary"`
	Blocks         []BlockProgress     `json:"blocks"`
	Selections     []SelectionProgress `json:"selections"`
	Missing        []MissingCourse     `json:"missing"`
	Outside        []OutsideCourse     `json:"outside"`
}

// nameKey compares course names ignoring case, spacing and punctuation ("Mác - Lênin" = "Mác – Lê nin").
func nameKey(name string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(name) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func itemCredits(item db.CurriculumItem) float64 {
	credits, _ := item.Credits.Float64Value()
	return credits.Float64
}

// Reconcile classifies every row of a part by its mapping decision.
func Reconcile(d Document, targets []db.CurriculumItem, selections []Selection, mappings []db.CurriculumMapping) Reconciliation {
	result := Reconciliation{Total: len(d.Items), ByType: map[string]int{}, BySemester: []SemesterReconciliation{}, Differences: []MappingDifference{}}
	byIndex := map[int]db.CurriculumMapping{}
	for _, m := range mappings {
		byIndex[int(m.ItemIndex)] = m
	}
	targetByID := map[int64]db.CurriculumItem{}
	for _, target := range targets {
		targetByID[target.ID] = target
	}
	semesters := map[int]*SemesterReconciliation{}
	for index, item := range d.Items {
		row := semesters[item.Semester]
		if row == nil {
			row = &SemesterReconciliation{Semester: item.Semester}
			semesters[item.Semester] = row
		}
		m, ok := byIndex[index]
		switch {
		case !ok:
			result.Unreviewed++
			row.Unreviewed++
		case m.Status == "CONFIRMED_EQUIVALENT" && approvedMapping(m, targets, selections):
			result.Approved++
			row.Approved++
			result.ByType[m.MappingType]++
			if target, found := targetByID[m.FrameworkItemID.Int64]; found && m.MappingType != MappingAddition {
				difference := MappingDifference{Position: index, Code: item.Code, Name: item.Name, Credits: item.Credits, FrameworkCode: target.CourseCode, FrameworkName: target.CourseName, FrameworkCredits: itemCredits(target),
					CodeDiffers: courseBaseCode(item.Code) != courseBaseCode(target.CourseCode), NameDiffers: nameKey(item.Name) != nameKey(target.CourseName), CreditsDiffer: item.Credits != itemCredits(target)}
				if difference.CodeDiffers || difference.NameDiffers || difference.CreditsDiffer {
					result.Differences = append(result.Differences, difference)
				}
			}
		case m.Status == "CONFIRMED_EQUIVALENT":
			result.Stale++
			row.Stale++
		case m.Status == "POSSIBLE_MATCH":
			result.Proposed++
			row.Proposed++
		case m.Status == "REJECTED":
			result.Rejected++
			row.Rejected++
		default:
			result.Unreviewed++
			row.Unreviewed++
		}
	}
	for _, row := range semesters {
		result.BySemester = append(result.BySemester, *row)
	}
	sort.Slice(result.BySemester, func(a, b int) bool { return result.BySemester[a].Semester < result.BySemester[b].Semester })
	result.QuickCandidates = len(quickMappingCandidates(d, targets, mappings))
	return result
}

// scopeCourses is what a curriculum covers: framework course codes (without the D suffix) and, per
// elective group, the distinct applied courses counted toward it.
type scopeCourses struct {
	framework  map[string]bool
	selections map[string]map[string]SelectionCourse
}

func collectScope(d Document, mappings []db.CurriculumMapping, targets []db.CurriculumItem, framework Document, includeProposed bool) scopeCourses {
	targetByID := map[int64]db.CurriculumItem{}
	for _, target := range targets {
		targetByID[target.ID] = target
	}
	result := scopeCourses{framework: map[string]bool{}, selections: map[string]map[string]SelectionCourse{}}
	add := func(group, key string, course SelectionCourse) {
		if result.selections[group] == nil {
			result.selections[group] = map[string]SelectionCourse{}
		}
		if _, taken := result.selections[group][key]; !taken {
			result.selections[group][key] = course
		}
	}
	for _, m := range mappings {
		candidate := m
		if includeProposed && m.Status == "POSSIBLE_MATCH" {
			candidate.Status = "CONFIRMED_EQUIVALENT"
		}
		if !approvedMapping(candidate, targets, framework.Selections) || int(m.ItemIndex) >= len(d.Items) {
			continue
		}
		item := d.Items[m.ItemIndex]
		if m.MappingType == MappingAddition {
			add(m.FrameworkSelectionCode.String, courseBaseCode(item.Code), SelectionCourse{Code: item.Code, Name: item.Name, Credits: item.Credits, Addition: true})
			continue
		}
		code := courseBaseCode(targetByID[m.FrameworkItemID.Int64].CourseCode)
		result.framework[code] = true
		for _, selection := range framework.Selections {
			for _, eligible := range selection.Eligible {
				if courseBaseCode(eligible) == code {
					add(selection.Code, code, SelectionCourse{Code: item.Code, Name: item.Name, Credits: item.Credits})
				}
			}
		}
	}
	return result
}

func selectionCredits(courses map[string]SelectionCourse) float64 {
	total := 0.0
	for _, course := range courses {
		total += course.Credits
	}
	return total
}

func capped(covered float64, minimum *float64) float64 {
	if minimum == nil {
		return 0
	}
	return math.Min(covered, *minimum)
}

// BuildCoverage compares the courses a curriculum has mapped with the framework rows of its track:
// common rows and, for a specialized curriculum, the rows of its branch.
func BuildCoverage(framework Document, targets []db.CurriculumItem, track string, d Document, mappings []db.CurriculumMapping) CoverageReport {
	report := CoverageReport{Status: ProgramFound, Track: track, Origins: map[string]int{}, Blocks: []BlockProgress{}, Selections: []SelectionProgress{}, Missing: []MissingCourse{}, Outside: []OutsideCourse{}}
	report.Reconciliation = Reconcile(d, targets, framework.Selections, mappings)
	for _, item := range d.Items {
		report.Origins[item.Origin]++
	}
	approved := collectScope(d, mappings, targets, framework, false)
	potential := collectScope(d, mappings, targets, framework, true)

	blocks := map[string]Block{}
	for _, block := range framework.Blocks {
		blocks[block.Code] = block
	}
	nonAccumulating := func(code string) bool {
		for seen := map[string]bool{}; code != "" && !seen[code]; code = blocks[code].Parent {
			seen[code] = true
			if blocks[code].NonAccumulating {
				return true
			}
		}
		return false
	}
	leaves := map[string]*blockTally{}
	leafOf := func(code string) *blockTally {
		if leaves[code] == nil {
			leaves[code] = &blockTally{}
		}
		return leaves[code]
	}
	applies := func(t string) bool { return t == "" || t == track }
	inScope := map[string]bool{}
	branchOnly := map[string]bool{}
	for _, target := range targets {
		inScope[target.BlockCode.String] = inScope[target.BlockCode.String] || applies(target.Track.String)
		branchOnly[target.BlockCode.String] = true
	}
	for _, selection := range framework.Selections {
		inScope[selection.Block] = inScope[selection.Block] || applies(selection.Track)
		branchOnly[selection.Block] = true
	}
	for code := range inScope {
		if inScope[code] {
			delete(branchOnly, code)
		}
	}

	// Required framework courses, one per code; a course repeated across branches counts once.
	seen := map[string]bool{}
	requiredPotential := 0.0
	for _, target := range targets {
		code := courseBaseCode(target.CourseCode)
		if target.Requirement != "REQUIRED" || !applies(target.Track.String) || seen[code] || strings.Contains(target.CourseCode, "/") {
			continue
		}
		seen[code] = true
		credits := itemCredits(target)
		block := target.BlockCode.String
		l := leafOf(block)
		l.courses++
		l.required += credits
		covered := approved.framework[code]
		l.list = append(l.list, BlockCourse{Code: target.CourseCode, Name: target.CourseName, Credits: credits, Covered: covered, Proposed: !covered && potential.framework[code]})
		if covered {
			l.coveredCourses++
			l.covered += credits
		}
		if potential.framework[code] {
			l.potential += credits
			if !nonAccumulating(block) {
				requiredPotential += credits
			}
		}
		if nonAccumulating(block) {
			report.Summary.NonAccumulatingCourses++
			if covered {
				report.Summary.NonAccumulatingCovered++
			}
		} else {
			report.Summary.RequiredCourses++
			report.Summary.RequiredCredits += credits
			if covered {
				report.Summary.RequiredCovered++
				report.Summary.RequiredCoveredCredits += credits
			}
		}
		if !covered {
			report.Missing = append(report.Missing, MissingCourse{Code: target.CourseCode, Name: target.CourseName, Credits: credits, Block: block, Track: target.Track.String, Requirement: target.Requirement, Proposed: potential.framework[code]})
		}
	}
	report.Summary.TargetCredits = report.Summary.RequiredCredits
	report.Summary.CoveredCredits = report.Summary.RequiredCoveredCredits
	report.Summary.PotentialCredits = requiredPotential

	names := map[string]string{}
	for _, target := range targets {
		names[courseBaseCode(target.CourseCode)] = target.CourseName
	}
	for _, selection := range framework.Selections {
		if !applies(selection.Track) {
			continue
		}
		block := selection.Block
		progress := SelectionProgress{Code: selection.Code, Name: selection.Name, Block: block, Track: selection.Track, Minimum: selection.Minimum, Eligible: len(selection.Eligible), Courses: []SelectionCourse{}}
		for _, course := range approved.selections[selection.Code] {
			progress.Courses = append(progress.Courses, course)
		}
		sort.Slice(progress.Courses, func(a, b int) bool { return progress.Courses[a].Code < progress.Courses[b].Code })
		progress.Covered = selectionCredits(approved.selections[selection.Code])
		progress.Potential = selectionCredits(potential.selections[selection.Code])
		report.Selections = append(report.Selections, progress)
		report.Summary.Selections++
		if selection.Minimum != nil {
			if progress.Covered >= *selection.Minimum {
				report.Summary.SelectionsMet++
			}
			if !nonAccumulating(block) {
				report.Summary.TargetCredits += *selection.Minimum
				report.Summary.CoveredCredits += capped(progress.Covered, selection.Minimum)
				report.Summary.PotentialCredits += capped(progress.Potential, selection.Minimum)
			}
		}
		l := leafOf(block)
		// An elective already listed as a required course of the block is not repeated.
		for _, course := range progress.Courses {
			if !slices.ContainsFunc(l.list, func(c BlockCourse) bool { return courseBaseCode(c.Code) == courseBaseCode(course.Code) }) {
				l.list = append(l.list, BlockCourse{Code: course.Code, Name: course.Name, Credits: course.Credits, Elective: true, Covered: true, Addition: course.Addition})
			}
		}
		l.covered += capped(progress.Covered, selection.Minimum)
		l.potential += capped(progress.Potential, selection.Minimum)
		if selection.Minimum != nil {
			l.required += *selection.Minimum
		}
		if selection.Minimum == nil || progress.Covered >= *selection.Minimum {
			continue
		}
		for _, eligible := range selection.Eligible {
			code := courseBaseCode(eligible)
			if _, taken := approved.selections[selection.Code][code]; !taken {
				report.Missing = append(report.Missing, MissingCourse{Code: eligible, Name: names[code], Block: block, Track: selection.Track, Requirement: "ELECTIVE", Selection: selection.Code, Proposed: potential.framework[code]})
			}
		}
	}
	for index := range report.Missing {
		if report.Missing[index].Requirement == "ELECTIVE" {
			for _, target := range targets {
				if courseBaseCode(target.CourseCode) == courseBaseCode(report.Missing[index].Code) {
					report.Missing[index].Credits = itemCredits(target)
					break
				}
			}
		}
	}

	report.Blocks = blockProgress(framework.Blocks, leaves, branchOnly, nonAccumulating)

	mapped := map[int]bool{}
	for _, m := range mappings {
		if !approvedMapping(m, targets, framework.Selections) || int(m.ItemIndex) >= len(d.Items) {
			continue
		}
		mapped[int(m.ItemIndex)] = true
		if m.MappingType == MappingAddition {
			item := d.Items[m.ItemIndex]
			report.Outside = append(report.Outside, OutsideCourse{Position: int(m.ItemIndex), Code: item.Code, Name: item.Name, Credits: item.Credits, Semester: item.Semester, Selection: m.FrameworkSelectionCode.String})
		}
	}
	for index, item := range d.Items {
		if !mapped[index] {
			report.Outside = append(report.Outside, OutsideCourse{Position: index, Code: item.Code, Name: item.Name, Credits: item.Credits, Semester: item.Semester})
		}
	}
	return report
}

// blockTally is what the framework rows of one block require and what the scope covers of them.
type blockTally struct {
	required, covered, potential float64
	courses, coveredCourses      int
	list                         []BlockCourse
}

// blockProgress rolls block tallies up the tree. A block's target is its required credits, else the
// sum of what it and its children require; a non-accumulating or out-of-scope child is not added to its
// parent, and a block with an out-of-scope child is measured by its children only.
// Covered credits never exceed the target.
func blockProgress(blocks []Block, tallies map[string]*blockTally, branchOnly map[string]bool, nonAccumulating func(string) bool) []BlockProgress {
	children := map[string][]string{}
	for _, block := range blocks {
		if block.Parent != "" {
			children[block.Parent] = append(children[block.Parent], block.Code)
		}
	}
	byCode := map[string]Block{}
	for _, block := range blocks {
		byCode[block.Code] = block
	}
	result := map[string]BlockProgress{}
	var visit func(code string, path map[string]bool) BlockProgress
	visit = func(code string, path map[string]bool) BlockProgress {
		if done, ok := result[code]; ok {
			return done
		}
		block := byCode[code]
		progress := BlockProgress{Code: code, Parent: block.Parent, Name: block.Name, NonAccumulating: nonAccumulating(code), OutOfScope: branchOnly[code], Courses: []BlockCourse{}}
		if progress.OutOfScope {
			result[code] = progress
			return progress
		}
		target := 0.0
		partial := false
		if own := tallies[code]; own != nil {
			target = own.required
			progress.Covered, progress.Potential = own.covered, own.potential
			progress.RequiredCourses, progress.RequiredCovered = own.courses, own.coveredCourses
			progress.Courses = append(progress.Courses, own.list...)
		}
		path[code] = true
		for _, child := range children[code] {
			if path[child] {
				continue
			}
			sub := visit(child, path)
			if sub.OutOfScope {
				partial = true
				continue
			}
			if sub.NonAccumulating && !progress.NonAccumulating {
				continue
			}
			target += sub.Target
			progress.Covered += sub.Covered
			progress.Potential += sub.Potential
			progress.RequiredCourses += sub.RequiredCourses
			progress.RequiredCovered += sub.RequiredCovered
		}
		delete(path, code)
		if partial && target == 0 && tallies[code] == nil {
			progress.OutOfScope = true
		}
		progress.Target = target
		if block.Credits != nil && !partial {
			progress.Target = *block.Credits
		}
		progress.Covered = math.Min(progress.Covered, progress.Target)
		progress.Potential = math.Min(progress.Potential, progress.Target)
		result[code] = progress
		return progress
	}
	list := []BlockProgress{}
	for _, block := range blocks {
		list = append(list, visit(block.Code, map[string]bool{}))
	}
	return list
}
