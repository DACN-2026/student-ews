package students

import (
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/academicwarning"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/docx"
)

// A term below Chú ý waits for no review unless the conduct score labels it for one; a review already
// recorded still shows.
func TestStudentReportReviewColumn(t *testing.T) {
	level := func(l int16) *int16 { return &l }
	report := studentReport{history: academicwarning.StudentHistory{Terms: []academicwarning.HistoryTerm{
		{Level: level(0), ReviewStatus: "PENDING"},
		{Level: level(1), ReviewStatus: "PENDING"},
		{Level: level(2), ReviewStatus: "PENDING"},
		{Level: level(1), ReviewStatus: "CONFIRMED"},
		{ReviewStatus: "PENDING"},
		{Level: level(1), ReviewStatus: "PENDING", ConductSupport: academicwarning.ConductSupport{ReviewPriority: true}},
	}}}
	table := report.warnings()[1].(docx.Table)
	if got := table.Rows[0].Cells[1].Text; got != "Mức cảnh báo" {
		t.Errorf("level header: %q", got)
	}
	if got := table.Rows[0].Cells[2].Text; got != "Mức rủi ro" {
		t.Errorf("score header: %q", got)
	}
	for i, want := range []string{"—", "—", "chờ xem xét", "đã xác nhận", "chờ xem xét", "chờ xem xét"} {
		if got := table.Rows[i+1].Cells[4].Text; got != want {
			t.Errorf("row %d: %q, want %q", i, got, want)
		}
	}
}
