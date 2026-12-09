package main

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/curriculum"
)

type planGroup struct {
	semester int
	track    string
	codes    []string
	note     string
}

func applyStudyPlan(root string, d *curriculum.Document) error {
	courseLine := regexp.MustCompile(`^\| \[([^\]]+)\]\(\.\./courses/`)
	noteLine := regexp.MustCompile(`^\| (Chung|NETWORK|SOFTWARE_ENGINEERING|DATA_SCIENCE|Cả ba chuyên ngành) \| (.*) \|$`)
	groups := []planGroup{}
	for semester := 1; semester <= d.SemesterCount; semester++ {
		filename := filepath.Join(root, "study-plan", fmt.Sprintf("semester-%02d.md", semester))
		data, err := os.ReadFile(filename)
		if err != nil {
			return err
		}
		notes := map[string]string{}
		current := -1
		for _, line := range strings.Split(string(data), "\n") {
			if m := noteLine.FindStringSubmatch(line); m != nil {
				notes[m[1]] = m[2]
			}
			if strings.HasPrefix(line, "## ") {
				heading := strings.TrimPrefix(line, "## ")
				current = -1
				switch heading {
				case "Chung", "NETWORK", "SOFTWARE_ENGINEERING", "DATA_SCIENCE":
					track := heading
					if track == "Chung" {
						track = ""
					}
					groups = append(groups, planGroup{semester: semester, track: track})
					current = len(groups) - 1
				}
			}
			if m := courseLine.FindStringSubmatch(line); m != nil {
				if current < 0 {
					return fmt.Errorf("%s: học phần nằm ngoài nhánh được xác định", filename)
				}
				groups[current].codes = append(groups[current].codes, m[1])
			}
		}
		for n := range groups {
			g := &groups[n]
			if g.semester != semester {
				continue
			}
			key := g.track
			if key == "" {
				key = "Chung"
			}
			g.note = notes[key]
			if g.note == "" {
				g.note = notes["Cả ba chuyên ngành"]
			}
		}
	}
	for n := range d.Items {
		item := &d.Items[n]
		semester := 0
		for _, g := range groups {
			if item.Track != "" && g.track != "" && item.Track != g.track {
				continue
			}
			for _, code := range g.codes {
				if code != item.Code {
					continue
				}
				if semester != 0 && semester != g.semester {
					return fmt.Errorf("%s (%s): có nhiều học kỳ khuyến nghị", item.Code, item.Track)
				}
				semester = g.semester
			}
		}
		if semester == 0 {
			return fmt.Errorf("%s (%s): chưa tìm thấy học kỳ khuyến nghị", item.Code, item.Track)
		}
		item.Semester = semester
	}
	d.Summaries = []curriculum.SemesterSummary{}
	for _, g := range groups {
		summary := curriculum.SemesterSummary{Semester: g.semester, Track: g.track, Note: "Học kỳ khuyến nghị; tổng hợp tính từ danh sách học phần. " + g.note}
		if summary.Track == "" {
			summary.Track = "COMMON"
		}
		for _, code := range g.codes {
			found := false
			for _, item := range d.Items {
				if item.Code != code || (item.Track != "" && item.Track != g.track) {
					continue
				}
				if found {
					return fmt.Errorf("%s: học phần có nhiều quan hệ trong nhánh %s", code, g.track)
				}
				found = true
				summary.Offered += item.Credits
				if item.Requirement == "REQUIRED" {
					summary.Required += item.Credits
				}
				if item.NonAccumulating {
					summary.NonAccumulating += item.Credits
				} else if item.Requirement == "ELECTIVE" {
					summary.ElectiveOffered += item.Credits
				}
			}
			if !found {
				return fmt.Errorf("%s: học phần kế hoạch không có trong khung (%s)", code, g.track)
			}
		}
		if summary.ElectiveOffered > 0 {
			minimum, err := selectionMinimum(g.note)
			if err != nil {
				return fmt.Errorf("HK%d %s: %w", g.semester, g.track, err)
			}
			summary.Select = minimum
		}
		summary.Total = summary.Required - summary.NonAccumulating + summary.Select
		d.Summaries = append(d.Summaries, summary)
	}
	return nil
}
func selectionMinimum(note string) (float64, error) {
	explicit := regexp.MustCompile(`(?:≥\s*|ít nhất\s+)([0-9]+(?:[.,][0-9]+)?)\s*TC`)
	matches := explicit.FindAllStringSubmatch(note, -1)
	if len(matches) == 0 {
		matches = regexp.MustCompile(`([0-9]+(?:[.,][0-9]+)?)\s*TC`).FindAllStringSubmatch(note, -1)
		if len(matches) != 1 {
			return 0, fmt.Errorf("chưa xác định được chỉ tiêu tự chọn: %s", note)
		}
	}
	total := 0.0
	for _, m := range matches {
		v, err := strconv.ParseFloat(strings.ReplaceAll(m[1], ",", "."), 64)
		if err != nil {
			return 0, err
		}
		total += v
	}
	return total, nil
}
