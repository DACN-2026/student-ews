package curriculum

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

func k46Plans(t *testing.T) map[string]Document {
	t.Helper()
	documents, skipped, err := SplitPlanSource(fixture(t, "K46_ke_hoach_giang_day_chi_tiet.json"))
	if err != nil {
		t.Fatal(err)
	}
	if skipped != 7 {
		t.Fatalf("data science rows must be skipped: %d", skipped)
	}
	result := map[string]Document{}
	for _, d := range documents {
		d.SemesterCount = 9
		result[d.Code] = d
	}
	return result
}

// The import file differs from the transcribed source only by the catalog cohort code and Data Science.
func TestK46ImportFileMatchesSource(t *testing.T) {
	raw, err := os.ReadFile("../../../../import-data/2-ke-hoach-giang-day-theo-hoc-ky/cntt-academic-360-k46-ke-hoach-hoc-ky.json")
	if err != nil {
		t.Fatal(err)
	}
	documents, skipped, err := SplitPlanSource(raw)
	if err != nil {
		t.Fatal(err)
	}
	if skipped != 0 {
		t.Fatalf("unmanaged rows in import file: %d", skipped)
	}
	source := k46Plans(t)
	if len(documents) != len(source) {
		t.Fatalf("got %d plans, want %d", len(documents), len(source))
	}
	for _, d := range documents {
		want, ok := source[strings.Replace(d.Code, "DHCQ2022", "K46", 1)]
		if !ok || d.CohortCode != "DHCQ2022" {
			t.Fatal("unexpected plan", d.Code)
		}
		want.Code, want.Name, want.CohortCode = d.Code, d.Name, d.CohortCode
		d.SemesterCount = want.SemesterCount
		got, _ := json.Marshal(d)
		expected, _ := json.Marshal(want)
		if string(got) != string(expected) {
			t.Fatalf("%s differs from source:\n%s\n%s", d.Code, got, expected)
		}
	}
}

func TestK46SplitsIntoOnePlanPerTermAndCurriculum(t *testing.T) {
	plans := k46Plans(t)
	rows := 0
	for _, d := range plans {
		rows += len(d.Items)
		if strings.Contains(d.Code, "DATA_SCIENCE") {
			t.Fatal("data science plan created", d.Code)
		}
	}
	if len(plans) != 13 || rows != 84 {
		t.Fatalf("got %d plans, %d rows", len(plans), rows)
	}
	for code, want := range map[string]struct {
		toRegister, nonAccumulating, mandatoryElective float64
	}{
		"K46-2022-2023-HK01-COMMON":   {13, 9.5, 0},
		"K46-2022-2023-HK02-COMMON":   {16, 1, 0},
		"K46-2023-2024-HK01-COMMON":   {18, 1, 0},
		"K46-2023-2024-HK02-COMMON":   {16, 0, 0},
		"K46-2024-2025-HK01-COMMON":   {16, 0, 0},
		"K46-2024-2025-HK02-NETWORK":  {17, 0, 3},
		"K46-2024-2025-HK02-SOFTWARE": {19, 0, 3},
		"K46-2025-2026-HK01-NETWORK":  {18, 0, 0},
		"K46-2025-2026-HK01-SOFTWARE": {18, 0, 0},
		"K46-2025-2026-HK02-NETWORK":  {18, 0, 0},
		"K46-2025-2026-HK02-SOFTWARE": {18, 0, 0},
		"K46-2026-2027-HK01-NETWORK":  {18, 0, 0},
		"K46-2026-2027-HK01-SOFTWARE": {18, 0, 0},
	} {
		d, ok := plans[code]
		if !ok {
			t.Fatal("missing plan", code)
		}
		got := Summarize(d)
		if got.ToRegister != want.toRegister || got.ToRegisterNonAccumulating != want.nonAccumulating || got.MandatoryElective != want.mandatoryElective {
			t.Fatalf("%s: %+v", code, got)
		}
	}
}

func TestK46SourceDifferencesAreTheOnlyWarnings(t *testing.T) {
	warnings := []string{}
	for code, d := range k46Plans(t) {
		for _, i := range Validate(d) {
			if i.Severity == "BLOCKER" {
				t.Fatalf("%s: %+v", code, i)
			}
			warnings = append(warnings, code+"/"+i.Key)
		}
	}
	if len(warnings) != 1 || warnings[0] != "K46-2025-2026-HK02-SOFTWARE/summary:0" {
		t.Fatalf("unexpected warnings: %v", warnings)
	}
}

func TestK46MandatoryRegistrationComesFromThePlanNotTheCourse(t *testing.T) {
	plans := k46Plans(t)
	network := plans["K46-2024-2025-HK02-NETWORK"]
	if len(network.Selections) != 2 || *network.Selections[0].Minimum != 3 || *network.Selections[1].Minimum != 4 {
		t.Fatalf("groups: %+v", network.Selections)
	}
	for _, item := range network.Items {
		if item.Code == "20CT3106" && (item.Requirement != "ELECTIVE" || item.RegistrationRule != RuleMandatory || item.SelectionGroup != "SUPPORT" || item.RegistrationNote == "") {
			t.Fatalf("python: %+v", item)
		}
		if item.Code == "20CT3103" && item.RegistrationRule != RuleGroupChoice {
			t.Fatalf("web: %+v", item)
		}
	}
	// The same support group offers a real choice one term earlier.
	for _, item := range plans["K46-2024-2025-HK01-COMMON"].Items {
		if item.Code == "20CT3107" && item.RegistrationRule != RuleGroupChoice {
			t.Fatalf("network programming: %+v", item)
		}
	}
	var physical Item
	for _, item := range plans["K46-2022-2023-HK02-COMMON"].Items {
		if item.RowType == "GROUP_PLACEHOLDER" {
			physical = item
		}
	}
	if physical.RegistrationRule != RuleGroupChoice || len(physical.Members) != 4 {
		t.Fatalf("physical education stays a choice: %+v", physical)
	}
}

func registrationPlan(minimum float64, items ...Item) Document {
	d := Document{Kind: "PLAN", Code: "P", Name: "P", PlanTrack: "COMMON", Semester: 1, SemesterCount: 9, Items: items, Selections: []Selection{{Code: "G", Minimum: &minimum}}}
	for n := range d.Items {
		d.Items[n].Semester = 1
		d.Items[n].Name = d.Items[n].Code
		d.Items[n].Index = n
		if d.Items[n].Requirement == "" {
			d.Items[n].Requirement = "ELECTIVE"
		}
	}
	normalizeItems(&d)
	normalizePlan(&d)
	return d
}

func TestDesignatedCourseCountsTowardItsGroupMinimum(t *testing.T) {
	d := registrationPlan(6,
		Item{Code: "A", Credits: 3, SelectionGroup: "G", RegistrationRule: RuleMandatory},
		Item{Code: "B", Credits: 3, SelectionGroup: "G"},
		Item{Code: "C", Credits: 3, SelectionGroup: "G"})
	totals := Summarize(d)
	if totals.ToRegister != 6 || *totals.RequiredToSelect != 3 || totals.MandatoryElective != 3 {
		t.Fatalf("%+v", totals)
	}
	if d.Items[1].RegistrationRule != RuleGroupChoice {
		t.Fatal("other members must stay a choice")
	}
}

func TestFullGroupIsAlwaysMandatory(t *testing.T) {
	d := registrationPlan(3, Item{Code: "A", Credits: 3, SelectionGroup: "G", RegistrationRule: RuleGroupChoice})
	if d.Items[0].RegistrationRule != RuleMandatory {
		t.Fatalf("%+v", d.Items[0])
	}
	if got := Summarize(d); got.ToRegister != 3 || *got.RequiredToSelect != 0 {
		t.Fatalf("%+v", got)
	}
}

func TestRegistrationRuleValidation(t *testing.T) {
	has := func(d Document, key, severity string) bool {
		for _, i := range Validate(d) {
			if i.Key == key && i.Severity == severity {
				return true
			}
		}
		return false
	}
	over := registrationPlan(9, Item{Code: "A", Credits: 3, SelectionGroup: "G"})
	if !has(over, "group-minimum:G", "BLOCKER") {
		t.Fatal("minimum above offered accepted", Validate(over))
	}
	ungrouped := registrationPlan(3, Item{Code: "A", Credits: 3, SelectionGroup: "G"}, Item{Code: "B", Credits: 3})
	if !has(ungrouped, "row:1:registration", "BLOCKER") {
		t.Fatal("elective without obligation accepted", Validate(ungrouped))
	}
	missing := registrationPlan(3, Item{Code: "A", Credits: 3, SelectionGroup: "G"}, Item{Code: "B", Credits: 3, SelectionGroup: "NOPE"})
	if !has(missing, "row:1:registration", "BLOCKER") {
		t.Fatal("unknown group accepted", Validate(missing))
	}
	empty := registrationPlan(3, Item{Code: "A", Credits: 3, RegistrationRule: RuleMandatory})
	if !has(empty, "group-empty:G", "BLOCKER") {
		t.Fatal("empty group accepted", Validate(empty))
	}
	extra := registrationPlan(3,
		Item{Code: "A", Credits: 3, SelectionGroup: "G", RegistrationRule: RuleMandatory},
		Item{Code: "B", Credits: 3, SelectionGroup: "G", RegistrationRule: RuleMandatory},
		Item{Code: "C", Credits: 3, SelectionGroup: "G"})
	if !has(extra, "group-mandatory:G", "WARNING") {
		t.Fatal("designated credits above minimum not flagged", Validate(extra))
	}
	wrongTerm := registrationPlan(3, Item{Code: "A", Credits: 3, SelectionGroup: "G"})
	wrongTerm.Items[0].Semester = 2
	if !has(wrongTerm, "row:0:term", "BLOCKER") {
		t.Fatal("row outside the plan term accepted", Validate(wrongTerm))
	}
}
