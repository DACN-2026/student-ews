package main

import (
	"bytes"
	"encoding/json"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
	"strings"
	"testing"
)

func TestK44ConversionKeepsRelationshipsAndUnresolvedRules(t *testing.T) {
	var out bytes.Buffer
	if err := run("../../../../docs/curriculum/k44", &out); err != nil {
		t.Fatal(err)
	}
	d, err := curriculum.Parse(out.Bytes(), "FRAMEWORK", "")
	if err != nil {
		t.Fatal(err)
	}
	if len(d.Items) != 110 || len(d.Selections) != 6 || len(d.Blocks) != 12 {
		t.Fatalf("unexpected corpus size %d %d %d", len(d.Items), len(d.Selections), len(d.Blocks))
	}
	codes := map[string]bool{}
	excluded := 0
	for _, r := range d.Items {
		codes[r.Code] = true
		if r.NonAccumulating {
			excluded++
		}
	}
	if len(codes) != 95 || excluded != 7 {
		t.Fatalf("courses=%d excluded=%d", len(codes), excluded)
	}
	if len(d.Summaries) != 16 {
		t.Fatalf("semester summaries %d", len(d.Summaries))
	}
	for _, item := range d.Items {
		if item.Semester < 1 || item.Semester > 8 {
			t.Fatal("invalid recommended semester", item)
		}
	}
	for _, g := range d.Selections {
		if g.Code == "B2-DATA_SCIENCE" && g.Minimum != nil {
			t.Fatal("guessed unresolved minimum")
		}
	}
	for _, issue := range curriculum.Validate(d) {
		if issue.Severity == "BLOCKER" {
			t.Fatal(issue)
		}
	}
	if d.FrameworkEvidence != "" {
		t.Fatal("source verification state not preserved")
	}
}

func TestK44RecommendedSemestersAndSummaryScope(t *testing.T) {
	var out bytes.Buffer
	if err := run("../../../../docs/curriculum/k44", &out); err != nil {
		t.Fatal(err)
	}
	var fields map[string]any
	if err := json.Unmarshal(out.Bytes(), &fields); err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"outcomes", "prerequisites"} {
		if _, ok := fields[key]; ok {
			t.Fatal("unmanaged field exported", key)
		}
	}
	d, err := curriculum.Parse(out.Bytes(), "FRAMEWORK", "")
	if err != nil {
		t.Fatal(err)
	}
	expected := map[string]int{"20CT1101:": 1, "20CT3113:SOFTWARE_ENGINEERING": 7, "20CT3113:DATA_SCIENCE": 5}
	for _, item := range d.Items {
		if want, ok := expected[item.Code+":"+item.Track]; ok {
			if item.Semester != want {
				t.Fatal(item)
			}
			delete(expected, item.Code+":"+item.Track)
		}
	}
	if len(expected) != 0 {
		t.Fatal("missing test courses", expected)
	}
	for _, s := range d.Summaries {
		if s.Semester == 1 && (s.Total != 16 || s.Select != 3 || s.NonAccumulating != 1) {
			t.Fatal(s)
		}
		if s.Semester == 7 && s.Track == "SOFTWARE_ENGINEERING" && (s.ElectiveOffered != 19 || s.Select != 15 || s.Total != 21) {
			t.Fatal(s)
		}
	}
	for _, issue := range curriculum.Validate(d) {
		if strings.HasPrefix(issue.Key, "summary:") {
			t.Fatal("cross-track credits counted in summary", issue)
		}
	}
}
func TestStudyPlanRejectsMissingOrAmbiguousSemester(t *testing.T) {
	for _, code := range []string{"UNKNOWN", "20CT3113"} {
		d := curriculum.Document{SemesterCount: 8, Items: []curriculum.Item{{Code: code}}}
		if err := applyStudyPlan("../../../../docs/curriculum/k44", &d); err == nil {
			t.Fatal("expected missing/ambiguous semester error", code)
		}
	}
}
