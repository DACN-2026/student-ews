package curriculum

import (
	"context"
	"errors"
	"slices"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
)

// Statuses of the program a student is compared with (SPEC 11 §3.1).
const (
	ProgramFound       = "OK"
	ProgramNotFound    = "NO_PROGRAM"
	ProgramNoFramework = "NO_FRAMEWORK"
	ProgramNoTrack     = "NO_TRACK"
)

// Parts of the framework a student is compared with (SPEC 11 §3.2): a common applied curriculum
// with the common part, a specialized one with the common part and its track.
const (
	ScopeCommon = "COMMON"
	ScopeTrack  = "TRACK"
)

// specializationTracks follows the plan convention SOFTWARE–PM, NETWORK–MMT (SPEC 06).
var specializationTracks = map[string]string{"PM": "SOFTWARE_ENGINEERING", "MMT": "NETWORK"}

// ProgramCourse is an applied curriculum row identified with a framework course by an approved mapping,
// or for an addition counted toward the framework elective group Selection with its own name and credits.
type ProgramCourse struct {
	FrameworkCode string
	Selection     string
	Code          string
	Name          string
	Credits       float64
	Semester      int
}

// ScheduledTerm is the published plan of one actual term: the term is the program's Semester-th.
type ScheduledTerm struct {
	AcademicTermID int64
	YearCode       string
	TermCode       string
	Semester       int
	Credits        float64
}

// ProgressProgram is what a student's progress is read against: the framework, the part of it in
// Scope and the applied curriculum that maps onto it.
type ProgressProgram struct {
	Status        string
	Scope         string
	Parts         []string
	FrameworkCode string
	FrameworkName string
	Track         string
	Framework     Document
	// SemesterCount is the length of the program; its courses may not be listed that far yet.
	SemesterCount int
	// Courses is keyed by the applied course code without its D suffix.
	Courses  map[string]ProgramCourse
	Schedule []ScheduledTerm
}

// LoadProgressProgram resolves a study program code to its published applied curriculum, the referenced
// framework and the published term plans of its scope. A specialized curriculum holds the rows cloned
// from its common part, so it is read alone (SPEC 18).
func LoadProgressProgram(ctx context.Context, q *db.Queries, programCode string) (ProgressProgram, error) {
	result := ProgressProgram{Status: ProgramNotFound, Parts: []string{}, Courses: map[string]ProgramCourse{}, Schedule: []ScheduledTerm{}}
	applied, err := q.PublishedAppliedVersionByCode(ctx, programCode)
	if errors.Is(err, pgx.ErrNoRows) {
		return result, nil
	}
	if err != nil {
		return result, err
	}
	result.Parts = append(result.Parts, applied.Code)
	if !applied.FrameworkID.Valid {
		result.Status = ProgramNoFramework
		return result, nil
	}
	framework, d, err := load(ctx, q, applied.FrameworkID.Int64)
	if err != nil {
		return result, err
	}
	result.FrameworkCode, result.FrameworkName, result.Framework = framework.Code, framework.Name, d
	frameworkItems, err := q.ListCurriculumItems(ctx, framework.ID)
	if err != nil {
		return result, err
	}
	frameworkCodes := map[int64]string{}
	for _, item := range frameworkItems {
		frameworkCodes[item.ID] = item.CourseCode
	}
	appliedDocument, err := document(applied)
	if err != nil {
		return result, err
	}
	result.SemesterCount = appliedDocument.SemesterCount
	mappings, err := q.ListCurriculumMappings(ctx, applied.ID)
	if err != nil {
		return result, err
	}
	for _, mapping := range mappings {
		if !approvedMapping(mapping, frameworkItems, d.Selections) || int(mapping.ItemIndex) >= len(appliedDocument.Items) {
			continue
		}
		item := appliedDocument.Items[mapping.ItemIndex]
		codes := []string{item.Code}
		if item.RowType == "GROUP_PLACEHOLDER" && len(item.Members) > 0 {
			codes = item.Members
		}
		for _, member := range codes {
			base := courseBaseCode(member)
			if prior, seen := result.Courses[base]; !seen || item.Semester < prior.Semester {
				result.Courses[base] = ProgramCourse{FrameworkCode: frameworkCodes[mapping.FrameworkItemID.Int64], Selection: mapping.FrameworkSelectionCode.String, Code: member, Name: item.Name, Credits: item.Credits, Semester: item.Semester}
			}
		}
	}
	result.Track, err = appliedTrack(ctx, q, applied, appliedDocument)
	if err != nil {
		return result, err
	}
	result.Scope = ScopeTrack
	if result.Track == "" && slices.ContainsFunc(d.Items, func(item Item) bool { return item.Track != "" }) {
		// A common curriculum is compared with the common part until the student takes a specialization.
		if applied.SpecializationID.Valid {
			result.Status, result.Scope = ProgramNoTrack, ""
			return result, nil
		}
		result.Scope = ScopeCommon
	}
	rows, err := q.PublishedPlanSchedule(ctx, db.PublishedPlanScheduleParams{MajorID: applied.MajorID, CohortID: applied.CohortID, SpecializationID: applied.SpecializationID})
	if err != nil {
		return result, err
	}
	scheduled := map[int64]bool{}
	for _, row := range rows {
		termID := row.CurriculumVersion.AcademicTermID.Int64
		if scheduled[termID] {
			continue
		}
		scheduled[termID] = true
		plan, err := document(row.CurriculumVersion)
		if err != nil {
			return result, err
		}
		normalizePlan(&plan)
		result.Schedule = append(result.Schedule, ScheduledTerm{AcademicTermID: termID, YearCode: row.YearCode, TermCode: row.TermCode, Semester: plan.Semester, Credits: PlanRegistrationCredits(plan)})
	}
	result.Status = ProgramFound
	return result, nil
}

// appliedTrack is the framework branch an applied curriculum is compared with; empty for a common part.
func appliedTrack(ctx context.Context, q *db.Queries, applied db.CurriculumVersion, d Document) (string, error) {
	if d.FrameworkTrack != "" || !applied.SpecializationID.Valid {
		return d.FrameworkTrack, nil
	}
	code, err := q.SpecializationCode(ctx, applied.SpecializationID.Int64)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return "", err
	}
	return specializationTracks[code.String], nil
}
