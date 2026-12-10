package students

import (
	"context"
	"errors"
	"sort"
	"strconv"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

// Registration progress statuses (SPEC 10 §3), most severe first.
const (
	ProgressNotRegistered  = "NOT_REGISTERED"
	ProgressNeedsAttention = "NEEDS_ATTENTION"
	ProgressUndetermined   = "UNDETERMINED"
	ProgressOnTrack        = "ON_TRACK"
	ProgressNotRequired    = "NOT_REQUIRED"
	ProgressNoData         = "NO_DATA"
	ProgressInactive       = "INACTIVE"

	// The summer term is optional: not registering is not a shortfall.
	summerTermCode = "HK03"
)

var progressOrder = map[string]int{ProgressNotRegistered: 0, ProgressNeedsAttention: 1, ProgressUndetermined: 2, ProgressOnTrack: 3, ProgressNotRequired: 4, ProgressNoData: 5, ProgressInactive: 6}

type RegistrationProgressParams struct {
	StudentClassID int64
	AcademicTermID int64
}

// ShortSelectionGroup is a group below its minimum in the term. Courses of the group passed in an
// earlier term are listed for the teacher but not counted: a course may belong to several terms' groups.
type ShortSelectionGroup struct {
	SelectionGroupProgress
	PassedEarlier []MissingPlanCourse `json:"passed_earlier"`
}

type StudentRegistrationProgress struct {
	StudentID        string                `json:"student_id"`
	ClassCode        string                `json:"class_code"`
	Name             string                `json:"name"`
	StudyStatus      string                `json:"study_status"`
	Active           bool                  `json:"active"`
	StudyProgramCode string                `json:"study_program_code"`
	PlanStatus       string                `json:"plan_status"`
	PlanCode         string                `json:"plan_code"`
	Registered       bool                  `json:"registered"`
	CourseCount      int                   `json:"course_count"`
	Credits          float64               `json:"credits"`
	PlanCredits      *float64              `json:"plan_credits"`
	OutOfPlan        int                   `json:"out_of_plan"`
	OutOfPlanCourses []MissingPlanCourse   `json:"out_of_plan_courses"`
	MissingMandatory []MissingPlanCourse   `json:"missing_mandatory"`
	CompletedEarlier []MissingPlanCourse   `json:"completed_earlier"`
	ShortGroups      []ShortSelectionGroup `json:"short_groups"`
	OutstandingDebts []NotPassedCourse     `json:"outstanding_debts"`
	Status           string                `json:"status"`
}

type RegistrationProgressReport struct {
	StudentClassID int64                         `json:"student_class_id"`
	ClassCode      string                        `json:"class_code"`
	AcademicTermID int64                         `json:"academic_term_id"`
	YearStudy      string                        `json:"year_study"`
	TermCode       string                        `json:"term_code"`
	TermHasData    bool                          `json:"term_has_data"`
	Counts         map[string]int                `json:"counts"`
	Items          []StudentRegistrationProgress `json:"items"`
}

type progressRules struct {
	TermCode    string
	TermHasData bool
}

// evaluateRegistrationProgress reads one student's term. earlier holds attempts before the term
// and later those after it; earlierPlans supply the rule of courses owed from previous terms.
func evaluateRegistrationProgress(item *StudentRegistrationProgress, plan curriculum.TermPlan, term, earlier, later []CourseRegistration, earlierPlans []curriculum.Document, rules progressRules) {
	item.PlanStatus, item.PlanCode = plan.Status, plan.Code
	item.MissingMandatory, item.CompletedEarlier, item.ShortGroups, item.OutstandingDebts = []MissingPlanCourse{}, []MissingPlanCourse{}, []ShortSelectionGroup{}, []NotPassedCourse{}
	item.OutOfPlanCourses = []MissingPlanCourse{}
	// A student without any registration has no imported file yet: absence proves nothing.
	if !rules.TermHasData || len(term)+len(earlier)+len(later) == 0 {
		item.Status = ProgressNoData
		if !item.Active {
			item.Status = ProgressInactive
		}
		return
	}
	item.Registered = len(term) > 0
	registered := map[string]bool{}
	for _, row := range term {
		registered[curriculum.CourseBaseCode(row.CourseCode)] = true
		if !row.IsCivicActivity {
			item.CourseCount++
			if !row.IsNonAccumulating {
				item.Credits += row.Credits
			}
		}
	}
	if plan.Status == curriculum.TermPlanFound {
		credits := curriculum.PlanRegistrationCredits(plan.Document)
		item.PlanCredits = &credits
		passedEarlier := map[string]CourseRegistration{}
		for _, row := range earlier {
			if row.ResultStatus == ResultPassed {
				passedEarlier[curriculum.CourseBaseCode(row.CourseCode)] = row
			}
		}
		comparison := CompareRegistrations(plan.Document, term, append(append([]CourseRegistration{}, earlier...), later...))
		for _, missing := range comparison.MissingMandatory {
			if _, passed := passedEarlier[curriculum.CourseBaseCode(missing.CourseCode)]; passed {
				item.CompletedEarlier = append(item.CompletedEarlier, missing)
			} else {
				item.MissingMandatory = append(item.MissingMandatory, missing)
			}
		}
		for _, row := range comparison.Items {
			if row.PlanStatus == RegistrationOutOfPlan {
				item.OutOfPlan++
				item.OutOfPlanCourses = append(item.OutOfPlanCourses, MissingPlanCourse{CourseCode: row.CourseCode, CourseName: row.CourseName, Credits: row.Credits, RegisteredIn: []string{}})
			}
		}
		for _, group := range comparison.Groups {
			if group.Status != GroupShort {
				continue
			}
			short := ShortSelectionGroup{SelectionGroupProgress: group, PassedEarlier: []MissingPlanCourse{}}
			for _, planItem := range plan.Document.Items {
				if planItem.SelectionGroup != group.Code {
					continue
				}
				for _, code := range planItemCodes(planItem) {
					if row, passed := passedEarlier[curriculum.CourseBaseCode(code)]; passed {
						short.PassedEarlier = append(short.PassedEarlier, MissingPlanCourse{CourseCode: row.CourseCode, CourseName: row.CourseName, Credits: row.Credits, RegisteredIn: []string{attemptTermLabel(row)}})
					}
				}
			}
			item.ShortGroups = append(item.ShortGroups, short)
		}
	}
	plans := earlierPlans
	if plan.Status == curriculum.TermPlanFound {
		plans = append(append([]curriculum.Document{}, earlierPlans...), plan.Document)
	}
	// A course still awaiting a result from an earlier term is being retaken, not owed.
	for _, course := range NotPassedCourses(earlier, plans) {
		if course.PlanRule == curriculum.RuleMandatory && !course.Retaking && !registered[curriculum.CourseBaseCode(course.CourseCode)] {
			item.OutstandingDebts = append(item.OutstandingDebts, course)
		}
	}
	switch {
	case !item.Active:
		item.Status = ProgressInactive
	case len(term) == 0 && rules.TermCode == summerTermCode:
		item.Status = ProgressNotRequired
	case len(term) == 0:
		item.Status = ProgressNotRegistered
	case len(item.MissingMandatory) > 0 || len(item.ShortGroups) > 0 || len(item.OutstandingDebts) > 0:
		item.Status = ProgressNeedsAttention
	case plan.Status != curriculum.TermPlanFound:
		item.Status = ProgressUndetermined
	default:
		item.Status = ProgressOnTrack
	}
}

func termBefore(year, term, targetYear, targetTerm string) bool {
	return year < targetYear || year == targetYear && term < targetTerm
}

// RegistrationProgress checks every student currently in a class against one term; computed on read.
func (s *Service) RegistrationProgress(ctx context.Context, params RegistrationProgressParams) (RegistrationProgressReport, error) {
	result := RegistrationProgressReport{StudentClassID: params.StudentClassID, AcademicTermID: params.AcademicTermID, Counts: map[string]int{}, Items: []StudentRegistrationProgress{}}
	if params.AcademicTermID < 1 {
		return result, invalid("Chọn học kỳ cần kiểm tra.")
	}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	term, err := q.AcademicWarningTerm(ctx, params.AcademicTermID)
	if errors.Is(err, pgx.ErrNoRows) {
		return result, invalid("Không tìm thấy học kỳ.")
	}
	if err != nil {
		return result, err
	}
	// No class means every class the caller may see.
	classIDs := []int64{}
	if params.StudentClassID != 0 {
		if result.ClassCode, err = q.StudentClassCode(ctx, params.StudentClassID); errors.Is(err, pgx.ErrNoRows) {
			return result, invalid("Không tìm thấy lớp.")
		} else if err != nil {
			return result, err
		}
		classIDs = append(classIDs, params.StudentClassID)
	}
	result.YearStudy, result.TermCode = term.YearCode, term.TermCode
	if result.TermHasData, err = q.TermHasRegistrations(ctx, params.AcademicTermID); err != nil {
		return result, err
	}
	classID := pgtype.Int8{Int64: params.StudentClassID, Valid: params.StudentClassID != 0}
	students, err := q.ClassStudentsForProgress(ctx, db.ClassStudentsForProgressParams{StudentClassID: classID, AcademicYearID: term.AcademicYearID, ScopeAccountID: auth.ScopeAccountID(ctx)})
	if err != nil {
		return result, err
	}
	rows, err := q.ClassCourseRegistrations(ctx, classID)
	if err != nil {
		return result, err
	}
	recognitions, err := q.CourseRecognitionsForCurriculumProgress(ctx, db.CourseRecognitionsForCurriculumProgressParams{ScopeAccountID: auth.ScopeAccountID(ctx), CohortIds: []int64{}, StudentClassIds: classIDs})
	if err != nil {
		return result, err
	}
	byStudent := recognitionAttemptsByStudent(recognitions)
	for _, row := range rows {
		r := row.StudentCourseRegistration
		byStudent[r.StudentID] = append(byStudent[r.StudentID], courseRegistrationView(r, row.YearStudy, row.TermCode, row.ClassCode))
	}
	plans := map[string]curriculum.TermPlan{}
	planFor := func(program string, termID int64) (curriculum.TermPlan, error) {
		key := program + "|" + strconv.FormatInt(termID, 10)
		if plan, cached := plans[key]; cached {
			return plan, nil
		}
		plan, err := curriculum.PublishedTermPlan(ctx, q, program, termID)
		plans[key] = plan
		return plan, err
	}
	rules := progressRules{TermCode: term.TermCode, TermHasData: result.TermHasData}
	classCodes := map[int64]string{}
	for _, student := range students {
		p := profile(student, false)
		code, cached := classCodes[student.StudentClassID.Int64]
		if !cached {
			if code, err = q.StudentClassCode(ctx, student.StudentClassID.Int64); err != nil {
				return result, err
			}
			classCodes[student.StudentClassID.Int64] = code
		}
		item := StudentRegistrationProgress{StudentID: p.StudentID, ClassCode: code, Name: p.Name, StudyStatus: p.Status, Active: p.IsInClass && p.StatusCode == "1"}
		var current, earlier, later []CourseRegistration
		earlierTerms := map[int64]string{}
		for _, row := range byStudent[student.ID] {
			switch {
			case row.AcademicTermID == params.AcademicTermID:
				current = append(current, row)
			case termBefore(row.YearStudy, row.TermCode, term.YearCode, term.TermCode):
				earlier = append(earlier, row)
				if row.RecognitionKind == "" {
					earlierTerms[row.AcademicTermID] = row.StudyProgramCode
				}
			default:
				later = append(later, row)
			}
		}
		// The program comes from the term's own rows, then the latest earlier term, then the profile.
		switch {
		case len(current) > 0:
			item.StudyProgramCode = current[0].StudyProgramCode
		case len(earlier) > 0:
			item.StudyProgramCode = earlier[len(earlier)-1].StudyProgramCode
		default:
			item.StudyProgramCode = p.ProgramCode
		}
		plan := curriculum.TermPlan{Status: curriculum.TermPlanNoProgram}
		if item.StudyProgramCode != "" {
			if plan, err = planFor(item.StudyProgramCode, params.AcademicTermID); err != nil {
				return result, err
			}
		}
		earlierPlans := []curriculum.Document{}
		for termID, program := range earlierTerms {
			previous, err := planFor(program, termID)
			if err != nil {
				return result, err
			}
			if previous.Status == curriculum.TermPlanFound {
				earlierPlans = append(earlierPlans, previous.Document)
			}
		}
		evaluateRegistrationProgress(&item, plan, current, earlier, later, earlierPlans, rules)
		result.Counts[item.Status]++
		result.Items = append(result.Items, item)
	}
	sort.SliceStable(result.Items, func(a, b int) bool {
		x, y := result.Items[a], result.Items[b]
		if x.Status != y.Status {
			return progressOrder[x.Status] < progressOrder[y.Status]
		}
		return x.ClassCode < y.ClassCode
	})
	return result, tx.Commit(ctx)
}
