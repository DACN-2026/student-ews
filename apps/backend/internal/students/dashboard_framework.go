package students

import (
	"cmp"
	"context"
	"errors"
	"math"
	"slices"
	"sort"

	"github.com/jackc/pgx/v5"
)

// DashboardFramework is the framework completion block of the faculty dashboard (SPEC 14 §10): the
// stored SPEC 11 results of the framework term K, read through the framework statistics of the same
// filters so that each count opens a list of the same students.
type DashboardFramework struct {
	AcademicTermID    int64                      `json:"academic_term_id"`
	FrameworkTerm     *TermRef                   `json:"framework_term"`
	FrameworkCode     string                     `json:"framework_code"`
	FrameworkName     string                     `json:"framework_name"`
	GraduationCredits *float64                   `json:"graduation_credits"`
	Coverage          DashboardFrameworkCoverage `json:"coverage"`
	Bands             []StatisticsBucket         `json:"bands"`
	Cohorts           []DashboardFrameworkCohort `json:"cohorts"`
	Blocks            []DashboardFrameworkBlock  `json:"blocks"`
	Heatmap           []DashboardFrameworkCell   `json:"heatmap"`
	TopNotPassed      []DashboardNotPassedCourse `json:"top_not_passed"`
	Comparison        CohortComparison           `json:"comparison"`
}

// DashboardFrameworkCoverage counts the active students of the filters at K by stored status.
type DashboardFrameworkCoverage struct {
	Active            int `json:"active"`
	Evaluated         int `json:"evaluated"`
	NotRun            int `json:"not_run"`
	NoData            int `json:"no_data"`
	Undetermined      int `json:"undetermined"`
	DataIssueStudents int `json:"data_issue_students"`
}

// DashboardFrameworkCohort is one bar of B1: the evaluated students of a cohort compared with one part
// of the framework, by counted credit band (keys of Bands).
type DashboardFrameworkCohort struct {
	CohortID              int64          `json:"cohort_id"`
	CohortCode            string         `json:"cohort_code"`
	Scope                 string         `json:"scope"`
	Students              int            `json:"students"`
	AverageCountedCredits float64        `json:"average_counted_credits"`
	AverageRatio          *float64       `json:"average_ratio"`
	Bands                 map[string]int `json:"bands"`
}

type DashboardFrameworkBlock struct {
	Code            string   `json:"code"`
	Name            string   `json:"name"`
	RequiredCredits *float64 `json:"required_credits"`
}

// DashboardFrameworkCell is one cell of B3: students of a cohort row for whom the block is part of
// what they are compared with, how many of them completed it and their average progress, each student's
// counted credits over the block's credits capped at 1 (null for a block without credits).
type DashboardFrameworkCell struct {
	CohortCode            string   `json:"cohort_code"`
	Scope                 string   `json:"scope"`
	BlockCode             string   `json:"block_code"`
	Students              int      `json:"students"`
	Completed             int      `json:"completed"`
	AverageCountedCredits float64  `json:"average_counted_credits"`
	AverageProgress       *float64 `json:"average_progress"`
}

// DashboardNotPassedCourse is one row of B4: a required framework course failed and not passed again.
type DashboardNotPassedCourse struct {
	CourseCode string `json:"course_code"`
	CourseName string `json:"course_name"`
	Semester   int    `json:"semester"`
	NotPassed  int    `json:"not_passed"`
	NotTaken   int    `json:"not_taken"`
}

const dashboardTopCourses = 10

// DashboardFrameworkProgress reads the framework block of the dashboard at the latest main term up to
// the viewed term that is finalized and has a completion run.
func (s *Service) DashboardFrameworkProgress(ctx context.Context, params DashboardParams) (DashboardFramework, error) {
	result := DashboardFramework{Bands: []StatisticsBucket{}, Cohorts: []DashboardFrameworkCohort{}, Blocks: []DashboardFrameworkBlock{}, Heatmap: []DashboardFrameworkCell{}, TopNotPassed: []DashboardNotPassedCourse{}, Comparison: CohortComparison{Rows: []CohortSemesterStatistics{}}}
	var err error
	if result.AcademicTermID, err = s.resolveDashboardTerm(ctx, params.AcademicTermID); err != nil {
		return result, err
	}
	term, err := s.q.LatestCurriculumProgressTermUpTo(ctx, result.AcademicTermID)
	if errors.Is(err, pgx.ErrNoRows) {
		return result, nil
	}
	if err != nil {
		return result, err
	}
	result.FrameworkTerm = &TermRef{term.ID, term.AcademicYearID, term.YearCode, term.TermCode}
	scope, entries, err := s.loadCurriculumStatistics(ctx, CurriculumStatisticsParams{StatisticsParams: params.statistics(term.ID)})
	if err != nil {
		return result, err
	}
	report := CurriculumStatisticsReport{StatisticsScope: scope}
	if report.Frameworks, report.FrameworkCode, err = selectFramework(entries, ""); err != nil {
		return result, err
	}
	buildCurriculumStatistics(&report, entries)
	result.FrameworkCode, result.FrameworkName, result.GraduationCredits, result.Bands = report.FrameworkCode, report.FrameworkName, report.GraduationCredits, report.CreditBands
	frameworkBlocks(&result, entries)
	if result.Comparison, err = s.CurriculumCohortComparison(ctx); err != nil {
		return result, err
	}
	return result, nil
}

// frameworkBlocks fills the coverage and the cohort, block and course figures of the evaluated
// students of the selected framework, as classified by selectFramework.
func frameworkBlocks(result *DashboardFramework, entries []curriculumEntry) {
	type rowKey struct{ cohort, scope string }
	cohorts := map[rowKey]*DashboardFrameworkCohort{}
	ratios := map[rowKey][]float64{}
	type cellKey struct {
		rowKey
		block string
	}
	cells := map[cellKey]*DashboardFrameworkCell{}
	cellCredits, cellProgress := map[cellKey]float64{}, map[cellKey]float64{}
	courses := map[string]*DashboardNotPassedCourse{}
	blockSeen := map[string]bool{}
	for _, e := range entries {
		item := e.item
		result.Coverage.Active++
		switch item.Status {
		case CurriculumNotRun:
			result.Coverage.NotRun++
		case CurriculumNoData:
			result.Coverage.NoData++
		case CurriculumUndetermined:
			result.Coverage.Undetermined++
		}
		if item.Status != CurriculumNotRun && item.DataIssues > 0 {
			result.Coverage.DataIssueStudents++
		}
		if !e.evaluated {
			continue
		}
		result.Coverage.Evaluated++
		key := rowKey{e.cohortCode, item.Scope}
		row := cohorts[key]
		if row == nil {
			row = &DashboardFrameworkCohort{CohortID: e.profile.CohortID.Int64, CohortCode: e.cohortCode, Scope: item.Scope, Bands: map[string]int{}}
			cohorts[key] = row
		}
		row.Students++
		row.AverageCountedCredits += item.CountedCredits
		graduation := 150.0
		if item.GraduationCredits != nil {
			graduation = *item.GraduationCredits
			ratios[key] = append(ratios[key], item.CountedCredits/graduation)
		}
		row.Bands[creditBand(item.CountedCredits, graduation)]++

		// A block belongs to what the student is compared with when one of its requirements or
		// groups does, or one of its children does.
		parents, inScope := map[string]string{}, map[string]bool{}
		for _, block := range item.Blocks {
			parents[block.Code] = block.Parent
		}
		mark := func(code string) {
			for ; code != "" && !inScope[code]; code = parents[code] {
				inScope[code] = true
			}
		}
		for _, r := range item.Requirements {
			mark(r.Block)
			if r.Status == RequirementNotPassed || r.Status == RequirementNotTaken {
				c := courses[r.CourseCode]
				if c == nil {
					c = &DashboardNotPassedCourse{CourseCode: r.CourseCode, CourseName: r.CourseName, Semester: r.Semester}
					courses[r.CourseCode] = c
				}
				if r.Semester > 0 && (c.Semester == 0 || r.Semester < c.Semester) {
					c.Semester = r.Semester
				}
				if r.Status == RequirementNotPassed {
					c.NotPassed++
				} else {
					c.NotTaken++
				}
			}
		}
		for _, g := range item.Groups {
			mark(g.Block)
		}
		for _, block := range item.Blocks {
			// Root blocks are summed up by B1.
			if block.Parent == "" {
				continue
			}
			if !blockSeen[block.Code] {
				blockSeen[block.Code] = true
				result.Blocks = append(result.Blocks, DashboardFrameworkBlock{block.Code, block.Name, block.RequiredCredits})
			}
			if !inScope[block.Code] {
				continue
			}
			k := cellKey{key, block.Code}
			cell := cells[k]
			if cell == nil {
				cell = &DashboardFrameworkCell{CohortCode: key.cohort, Scope: key.scope, BlockCode: block.Code}
				cells[k] = cell
			}
			cell.Students++
			cellCredits[k] += block.CountedCredits
			if block.RequiredCredits != nil && *block.RequiredCredits > 0 {
				cellProgress[k] += math.Min(1, block.CountedCredits / *block.RequiredCredits)
			}
			if block.Completed {
				cell.Completed++
			}
		}
	}
	for key, row := range cohorts {
		row.AverageCountedCredits /= float64(row.Students)
		if values := ratios[key]; len(values) > 0 {
			sum := 0.0
			for _, v := range values {
				sum += v
			}
			ratio := sum / float64(len(values))
			row.AverageRatio = &ratio
		}
		result.Cohorts = append(result.Cohorts, *row)
	}
	// Latest cohort first; a cohort's full comparison before its common part only.
	sort.Slice(result.Cohorts, func(a, b int) bool {
		x, y := result.Cohorts[a], result.Cohorts[b]
		if x.CohortCode != y.CohortCode {
			return x.CohortCode > y.CohortCode
		}
		return x.Scope > y.Scope
	})
	for k, cell := range cells {
		cell.AverageCountedCredits = cellCredits[k] / float64(cell.Students)
		if sum, ok := cellProgress[k]; ok {
			progress := sum / float64(cell.Students)
			cell.AverageProgress = &progress
		}
		result.Heatmap = append(result.Heatmap, *cell)
	}
	sort.Slice(result.Heatmap, func(a, b int) bool {
		x, y := result.Heatmap[a], result.Heatmap[b]
		return cmp.Or(cmp.Compare(y.CohortCode, x.CohortCode), cmp.Compare(y.Scope, x.Scope), cmp.Compare(x.BlockCode, y.BlockCode)) < 0
	})
	for _, c := range courses {
		if c.NotPassed > 0 {
			result.TopNotPassed = append(result.TopNotPassed, *c)
		}
	}
	slices.SortFunc(result.TopNotPassed, func(x, y DashboardNotPassedCourse) int {
		return cmp.Or(cmp.Compare(y.NotPassed, x.NotPassed), cmp.Compare(x.CourseCode, y.CourseCode))
	})
	if len(result.TopNotPassed) > dashboardTopCourses {
		result.TopNotPassed = result.TopNotPassed[:dashboardTopCourses]
	}
}
