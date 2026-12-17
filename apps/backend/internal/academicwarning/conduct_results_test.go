package academicwarning

import (
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/jackc/pgx/v5"
)

// gradedRun runs TT 40 on HK01: B weak (level 4), E 55 (Chú ý, 2), D 64 (Theo dõi, 1), A 80 (0),
// C without a score.
func gradedRun(t *testing.T) conductRun {
	r := newConductRun(t)
	r.score("A", "HK01", `{"LastScore": 80}`)
	r.score("B", "HK01", `{"LastScore": 45}`)
	r.score("D", "HK01", `{"LastScore": 64}`)
	r.score("E", "HK01", `{"LastScore": 55}`)
	r.run("HK01", "TT-40-2026")
	return r
}

func studentIDs(page ResultPage) []string {
	ids := []string{}
	for _, item := range page.Items {
		ids = append(ids, item.StudentID)
	}
	return ids
}

func TestConductResults(t *testing.T) {
	r := gradedRun(t)
	term := r.term("HK01")
	list := func(f ResultFilter) ResultPage {
		t.Helper()
		if f.Page == 0 {
			f.Page = 1
		}
		if f.PageSize == 0 {
			f.PageSize = 20
		}
		page, err := r.service.ListResults(r.ctx, term, f)
		if err != nil {
			t.Fatal(err)
		}
		return page
	}
	all := list(ResultFilter{})
	if !slices.Equal(studentIDs(all), []string{"B", "E", "D", "A", "C"}) || all.LevelCounts != [MaxLevel + 1]int64{1, 1, 1, 0, 1} || all.Unleveled != 1 || all.Pagination.TotalCount != 5 {
		t.Fatalf("all: %v %v %d %+v", studentIDs(all), all.LevelCounts, all.Unleveled, all.Pagination)
	}
	first := all.Items[0]
	if first.StudentName != "SV B" || first.ClassCode != "CTK48A" || first.Level == nil || *first.Level != 4 || first.Score == nil || first.AtRiskCount != 3 ||
		!first.ScoresFinalized || first.HasOfficialWarning || first.ReviewStatus != "PENDING" || first.RunID == 0 || !strings.Contains(string(first.Evidence), "Điểm rèn luyện học kỳ 45") {
		t.Fatalf("item: %+v %s", first, first.Evidence)
	}
	for label, c := range map[string]struct {
		filter ResultFilter
		want   []string
	}{
		"level":           {ResultFilter{Level: "4"}, []string{"B"}},
		"without a level": {ResultFilter{Level: "NONE"}, []string{"C"}},
		"waiting":         {ResultFilter{ReviewStatus: "PENDING"}, []string{"B", "E", "C"}},
		"criterion":       {ResultFilter{Criterion: TermConductScore}, []string{"B", "E", "D"}},
		"criterion level": {ResultFilter{Criterion: TermConductScore + ":2"}, []string{"E"}},
		"class":           {ResultFilter{ClassCode: "CTK47A"}, []string{"E"}},
		"search":          {ResultFilter{Search: "sv d"}, []string{"D"}},
		"second page":     {ResultFilter{Page: 2, PageSize: 2}, []string{"D", "A"}},
	} {
		if got := studentIDs(list(c.filter)); !slices.Equal(got, c.want) {
			t.Errorf("%s: %v, want %v", label, got, c.want)
		}
	}
	for label, f := range map[string]ResultFilter{
		"academic criterion": {Criterion: TermGPA, Page: 1, PageSize: 20},
		"level":              {Level: "7", Page: 1, PageSize: 20},
		"status":             {ReviewStatus: "OPEN", Page: 1, PageSize: 20},
		"page":               {Page: 0, PageSize: 20},
	} {
		if _, err := r.service.ListResults(r.ctx, term, f); !errors.Is(err, ErrInvalid) {
			t.Errorf("%s: %v", label, err)
		}
	}
}

func TestConductReview(t *testing.T) {
	r := gradedRun(t)
	term := r.term("HK01")
	id := func(student string) int64 {
		return r.id("SELECT a.id FROM conduct_warning_assessments a JOIN students s ON s.id = a.student_id WHERE s.student_id = $1", student)
	}
	review, err := r.service.ReviewResult(r.ctx, id("B"), "CONFIRMED", "  Đã nhắc ngày 17/12  ", "req", 1)
	if err != nil || review.ReviewStatus != "CONFIRMED" || review.ReviewNote != "Đã nhắc ngày 17/12" || !review.ReviewedAt.Valid {
		t.Fatalf("review: %+v %v", review, err)
	}
	// Saving the same answer again changes nothing and is not logged.
	if again, err := r.service.ReviewResult(r.ctx, id("B"), "CONFIRMED", "Đã nhắc ngày 17/12", "req", 1); err != nil || again.ReviewedAt != review.ReviewedAt {
		t.Fatalf("same review: %+v %v", again, err)
	}
	if audits := r.id("SELECT count(*) FROM audit_events WHERE entity_type = 'conduct_warning_assessment' AND action = 'review'"); audits != 1 {
		t.Fatalf("audit events: %d", audits)
	}
	page, err := r.service.ListResults(r.ctx, term, ResultFilter{ReviewStatus: "CONFIRMED", Page: 1, PageSize: 20})
	if err != nil || !slices.Equal(studentIDs(page), []string{"B"}) || page.Items[0].ReviewNote != "Đã nhắc ngày 17/12" {
		t.Fatalf("confirmed: %+v %v", page.Items, err)
	}
	for label, c := range map[string]struct {
		id           int64
		status, note string
	}{
		"status":    {id("B"), "OPEN", ""},
		"long note": {id("B"), "CONFIRMED", strings.Repeat("a", 2001)},
		"no id":     {0, "CONFIRMED", ""},
	} {
		if _, err = r.service.ReviewResult(r.ctx, c.id, c.status, c.note, "req", 1); !errors.Is(err, ErrInvalid) {
			t.Errorf("%s: %v", label, err)
		}
	}
	if _, err = r.service.ReviewResult(r.ctx, 999999, "CONFIRMED", "", "req", 1); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("unknown result: %v", err)
	}
}

// An advisor sees and reviews the students of the assigned classes only.
func TestConductResultsScope(t *testing.T) {
	r := gradedRun(t)
	r.exec("INSERT INTO admin_accounts(id, username, password_hash) VALUES (2, 'advisor', 'x')")
	r.exec(`INSERT INTO advisor_assignments (account_id, student_class_id, academic_year_id, created_by)
 SELECT 2, c.id, y.id, 1 FROM student_classes c, academic_years y WHERE c.code = 'CTK47A'`)
	advisor := auth.WithActor(r.ctx, auth.Actor{AdminID: 2, Roles: []auth.Role{auth.RoleAdvisor}})
	page, err := r.service.ListResults(advisor, r.term("HK01"), ResultFilter{Page: 1, PageSize: 20})
	if err != nil || !slices.Equal(studentIDs(page), []string{"E"}) || page.LevelCounts != [MaxLevel + 1]int64{0, 0, 1, 0, 0} || page.Unleveled != 0 || page.Pagination.TotalCount != 1 {
		t.Fatalf("advisor: %v %v %v", studentIDs(page), page.LevelCounts, err)
	}
	other := r.id("SELECT a.id FROM conduct_warning_assessments a JOIN students s ON s.id = a.student_id WHERE s.student_id = 'B'")
	if _, err = r.service.ReviewResult(advisor, other, "CONFIRMED", "", "req", 2); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("reviewing another class: %v", err)
	}
	if _, err = r.service.ReviewResult(advisor, page.Items[0].ID, "DISMISSED", "Đã trao đổi", "req", 2); err != nil {
		t.Fatal(err)
	}
}
