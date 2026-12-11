package students

import (
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/academicwarning"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/docx"
)

// A term below Chú ý waits for no review; a review already recorded still shows.
func TestStudentReportReviewColumn(t *testing.T) {
	level := func(l int16) *int16 { return &l }
	report := studentReport{history: academicwarning.StudentHistory{Terms: []academicwarning.HistoryTerm{
		{Level: level(0), ReviewStatus: "PENDING"},
		{Level: level(1), ReviewStatus: "PENDING"},
		{Level: level(2), ReviewStatus: "PENDING"},
		{Level: level(1), ReviewStatus: "CONFIRMED"},
		{ReviewStatus: "PENDING"},
	}}}
	table := report.warnings()[1].(docx.Table)
	for i, want := range []string{"—", "—", "chờ xem xét", "đã xác nhận", "chờ xem xét"} {
		if got := table.Rows[i+1].Cells[4].Text; got != want {
			t.Errorf("row %d: %q, want %q", i, got, want)
		}
	}
}
