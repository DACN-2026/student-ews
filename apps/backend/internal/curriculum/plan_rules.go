package curriculum

import (
	"fmt"
	"math"
	"strings"
)

// Registration rules are stored per plan row: the same course can be a free
// choice in one term and mandatory in another.
const (
	RuleMandatory   = "MANDATORY"
	RuleGroupChoice = "GROUP_CHOICE"
)

// A choice row such as PE electives offers each member once but counts its credits once.
func offeredCredits(item Item) float64 {
	if item.RowType == "GROUP_PLACEHOLDER" && len(item.Members) > 0 {
		return item.Credits * float64(len(item.Members))
	}
	return item.Credits
}

func normalizePlan(d *Document) {
	if d.Selections == nil {
		d.Selections = []Selection{}
	}
	for n := range d.Items {
		item := &d.Items[n]
		if item.RegistrationRule == "" {
			if item.SelectionGroup != "" {
				item.RegistrationRule = RuleGroupChoice
			} else if item.Requirement == "REQUIRED" {
				item.RegistrationRule = RuleMandatory
			}
		}
	}
	for g := range d.Selections {
		group := &d.Selections[g]
		group.Eligible = []string{}
		offered := 0.0
		for _, item := range d.Items {
			if item.SelectionGroup != group.Code {
				continue
			}
			offered += offeredCredits(item)
			if item.RowType == "GROUP_PLACEHOLDER" {
				group.Eligible = append(group.Eligible, item.Members...)
			} else {
				group.Eligible = append(group.Eligible, item.Code)
			}
		}
		// Choosing everything on offer leaves no choice: every member must be registered.
		if group.Minimum != nil && *group.Minimum > 0 && math.Abs(*group.Minimum-offered) < 0.001 {
			for n := range d.Items {
				if d.Items[n].SelectionGroup == group.Code {
					d.Items[n].RegistrationRule = RuleMandatory
				}
			}
		}
	}
}

func planIssues(d Document) []Issue {
	issues := []Issue{}
	groups := map[string]Selection{}
	for _, group := range d.Selections {
		if _, exists := groups[group.Code]; exists || strings.TrimSpace(group.Code) == "" {
			issues = append(issues, issue("group:"+group.Code, "BLOCKER", "Mã nhóm tự chọn trống hoặc trùng.", -1))
		}
		groups[group.Code] = group
	}
	offered := map[string]float64{}
	mandatory := map[string]float64{}
	for n, item := range d.Items {
		key := fmt.Sprintf("row:%d:registration", n)
		_, grouped := groups[item.SelectionGroup]
		switch {
		case item.RegistrationRule != RuleMandatory && item.RegistrationRule != RuleGroupChoice:
			issues = append(issues, issue(key, "BLOCKER", "Chọn nghĩa vụ đăng ký cho học phần: "+item.Code, n))
		case item.SelectionGroup != "" && !grouped:
			issues = append(issues, issue(key, "BLOCKER", "Học phần tham chiếu nhóm tự chọn không tồn tại: "+item.Code, n))
		case item.RegistrationRule == RuleGroupChoice && item.SelectionGroup == "":
			issues = append(issues, issue(key, "BLOCKER", "Học phần chọn trong nhóm cần thuộc một nhóm tự chọn: "+item.Code, n))
		}
		if item.SelectionGroup != "" {
			offered[item.SelectionGroup] += offeredCredits(item)
			if item.RegistrationRule == RuleMandatory {
				mandatory[item.SelectionGroup] += item.Credits
			}
		}
	}
	for _, group := range d.Selections {
		if offered[group.Code] == 0 {
			issues = append(issues, issue("group-empty:"+group.Code, "BLOCKER", "Nhóm tự chọn chưa có học phần: "+group.Code, -1))
			continue
		}
		if group.Minimum == nil {
			continue
		}
		if *group.Minimum > offered[group.Code]+0.001 {
			issues = append(issues, issue("group-minimum:"+group.Code, "BLOCKER", fmt.Sprintf("Nhóm %s yêu cầu %g TC nhưng chỉ cung cấp %g TC.", group.Code, *group.Minimum, offered[group.Code]), -1))
		}
		if mandatory[group.Code] > *group.Minimum+0.001 {
			issues = append(issues, issue("group-mandatory:"+group.Code, "WARNING", fmt.Sprintf("Nhóm %s có %g TC bắt buộc đăng ký, vượt mức tối thiểu %g TC.", group.Code, mandatory[group.Code], *group.Minimum), -1))
		}
	}
	for n, summary := range d.Summaries {
		var total, required, elective float64
		for _, item := range d.Items {
			total += item.Credits
			if item.Requirement == "REQUIRED" {
				required += item.Credits
			} else {
				elective += item.Credits
			}
		}
		if math.Abs(total-summary.Offered) > 0.001 || math.Abs(required-summary.Required) > 0.001 || math.Abs(elective-summary.ElectiveOffered) > 0.001 {
			issues = append(issues, issue(fmt.Sprintf("summary:%d", n), "WARNING", fmt.Sprintf("HK%d: văn bản ghi %g TC (bắt buộc %g, tự chọn %g); các dòng cộng được %g TC (bắt buộc %g, tự chọn %g).", d.Semester, summary.Offered, summary.Required, summary.ElectiveOffered, total, required, elective), -1))
		}
	}
	return issues
}

// Mandatory members count toward the minimum of the group that contains them.
func registrationTotals(d Document, t *Totals) {
	mandatory := map[string]float64{}
	nonAccumulating := map[string]bool{}
	for _, item := range d.Items {
		if item.RegistrationRule == RuleMandatory {
			if item.NonAccumulating {
				t.ToRegisterNonAccumulating += item.Credits
			} else {
				t.ToRegister += item.Credits
			}
			if item.Requirement == "ELECTIVE" {
				t.MandatoryElective += item.Credits
			}
			if item.SelectionGroup != "" {
				mandatory[item.SelectionGroup] += item.Credits
			}
		}
		if item.SelectionGroup != "" && item.NonAccumulating {
			nonAccumulating[item.SelectionGroup] = true
		}
	}
	remaining := 0.0
	for _, group := range d.Selections {
		if group.Minimum == nil {
			continue
		}
		rest := math.Max(0, *group.Minimum-mandatory[group.Code])
		if nonAccumulating[group.Code] {
			t.ToRegisterNonAccumulating += rest
		} else {
			t.ToRegister += rest
			remaining += rest
		}
	}
	t.RequiredToSelect = &remaining
}
