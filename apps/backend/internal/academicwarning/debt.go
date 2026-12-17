package academicwarning

import (
	"cmp"
	"fmt"
	"maps"
	"slices"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
)

// How a failed course stands in the debt check (SPEC 09 §4.2).
const (
	DebtOutstanding = "OUTSTANDING"
	DebtRecognized  = "RECOGNIZED"
	DebtReplaced    = "REPLACED"
)

var recognitionLabels = map[string]string{"TRANSFER": "Chuyển điểm", "EXEMPT": "Miễn", "RECOGNIZED": "Công nhận điểm"}

// DebtCourse is a failed course not passed again; Note says why a cleared one is no longer owed.
type DebtCourse struct {
	Code    string  `json:"course_code"`
	Name    string  `json:"course_name"`
	Credits float64 `json:"credits"`
	Status  string  `json:"status"`
	Note    string  `json:"note,omitempty"`
}

// DebtAttempt is an accumulating attempt up to the evaluated term; attempts come oldest first.
type DebtAttempt struct {
	Code, Name, ResultStatus string
	Credits                  float64
}

type Recognition struct {
	Kind, Code, Name string
	Credits          float64
}

// ElectiveGroups lists, by course code without its D suffix, the elective groups a course may be
// chosen in, with the groups' names and required credits. Of is nil when the student's program is
// not known.
type ElectiveGroups struct {
	Of      map[string][]string
	Names   map[string]string
	Minimum map[string]float64
}

// ProgramElectiveGroups reads the elective groups of a student's track from the applied curriculum:
// a course mapped to an elective framework course belongs to the framework groups listing it, and
// a course added to a group belongs to that group. A common part without a track keeps the groups
// outside any track.
func ProgramElectiveGroups(program curriculum.ProgressProgram) ElectiveGroups {
	if program.Status != curriculum.ProgramFound && program.Status != curriculum.ProgramNoTrack {
		return ElectiveGroups{}
	}
	blockNames := map[string]string{}
	for _, block := range program.Framework.Blocks {
		blockNames[block.Code] = block.Name
	}
	groups := ElectiveGroups{Of: map[string][]string{}, Names: map[string]string{}, Minimum: map[string]float64{}}
	requirement := map[string]string{}
	for _, row := range program.Framework.Items {
		if row.Track != "" && row.Track != program.Track {
			continue
		}
		if _, seen := requirement[row.Code]; !seen {
			requirement[row.Code] = row.Requirement
		}
	}
	selections := []curriculum.Selection{}
	for _, selection := range program.Framework.Selections {
		if selection.Track == "" || selection.Track == program.Track {
			selections = append(selections, selection)
			// An unnamed group is named after its block, as on the curriculum progress page.
			groups.Names[selection.Code] = cmp.Or(selection.Name, blockNames[selection.Block], selection.Code)
			if selection.Minimum != nil {
				groups.Minimum[selection.Code] = *selection.Minimum
			}
		}
	}
	for base, course := range program.Courses {
		for _, selection := range selections {
			added := course.Selection == selection.Code
			// A course required for the track is not a choice of the group.
			listed := course.Selection == "" && requirement[course.FrameworkCode] == "ELECTIVE" && slices.Contains(selection.Eligible, course.FrameworkCode)
			if added || listed {
				groups.Of[base] = append(groups.Of[base], selection.Code)
			}
		}
	}
	return groups
}

// debtCourses lists the failed courses not passed again. A recognized course is cleared, and so is
// an elective whose group has another course passed or recognized and has its required credits; as
// long as the group is short of them, failed courses stay owed up to what is short.
func debtCourses(attempts []DebtAttempt, recognitions []Recognition, groups ElectiveGroups) []DebtCourse {
	type done struct {
		code, name, how string
		credits         float64
	}
	passed := map[string]done{}
	recognized := map[string]Recognition{}
	for _, r := range recognitions {
		base := curriculum.CourseBaseCode(r.Code)
		recognized[base] = r
		passed[base] = done{r.Code, r.Name, recognitionLabels[r.Kind], r.Credits}
	}
	retaken := map[string]bool{}
	failed := map[string]*DebtCourse{}
	order := []string{}
	for _, a := range attempts {
		base := curriculum.CourseBaseCode(a.Code)
		switch a.ResultStatus {
		case "PASSED":
			retaken[base] = true
			passed[base] = done{a.Code, a.Name, "đạt", a.Credits}
		case "FAILED", "ABSENT":
			if failed[base] == nil {
				failed[base] = &DebtCourse{}
				order = append(order, base)
			}
		}
		if course := failed[base]; course != nil {
			// The latest attempt gives the code, name and credits.
			course.Code, course.Name, course.Credits = a.Code, a.Name, a.Credits
		}
	}
	candidates := slices.Sorted(maps.Keys(passed))
	short := maps.Clone(groups.Minimum)
	for base, p := range passed {
		for _, group := range groups.Of[base] {
			if _, required := short[group]; required {
				short[group] -= p.credits
			}
		}
	}
	result := []DebtCourse{}
	for _, base := range order {
		if retaken[base] {
			continue
		}
		course := *failed[base]
		course.Status = DebtOutstanding
		if r, ok := recognized[base]; ok {
			course.Status, course.Note = DebtRecognized, fmt.Sprintf("%s %s.", recognitionLabels[r.Kind], r.Code)
		} else {
			owedTo := ""
		replace:
			for _, group := range groups.Of[base] {
				for _, other := range candidates {
					if other != base && slices.Contains(groups.Of[other], group) {
						if short[group] > 0 {
							owedTo = cmp.Or(owedTo, group)
							continue replace
						}
						p := passed[other]
						course.Status = DebtReplaced
						course.Note = fmt.Sprintf("Thay bằng %s %s (%s), cùng nhóm tự chọn %s.", p.code, p.name, p.how, groups.Names[group])
						owedTo = ""
						break replace
					}
				}
			}
			if owedTo != "" {
				short[owedTo] -= course.Credits
			}
		}
		result = append(result, course)
	}
	return result
}
