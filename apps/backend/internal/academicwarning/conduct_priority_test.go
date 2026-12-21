package academicwarning

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"
)

// The level comes from academic data alone; a conduct score below 65 only moves Theo dõi and Chú ý
// students up the review order, ahead of every other student below Nguy cơ.
func TestConductPriority(t *testing.T) {
	ctx := context.Background()
	pool := warningTestPool(t)
	service := NewService(pool).WithActivities(fixedActivities{})
	exec := func(sql string) {
		t.Helper()
		if _, err := pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	// HK02 has conduct scores but none for C, who has one in HK01. HK03 has none at all.
	exec(`INSERT INTO students (student_id, student_class_id, overview_data)
 SELECT s, (SELECT id FROM student_classes WHERE code = 'CTK48A'), jsonb_build_object('StudentNameWithoutID', 'SV ' || s) FROM unnest(ARRAY['F','G']) s;
 INSERT INTO academic_warning_runs (academic_year_id, academic_term_id, criteria_set_id, criteria_snapshot, student_count, created_by, level_counts, scores_finalized)
 SELECT t.academic_year_id, t.id, (SELECT id FROM academic_warning_criteria_sets), '{"criteria":[]}', 7, 1, '{0,0,0,0,0}', true FROM academic_terms t WHERE t.code IN ('HK02', 'HK03');
 INSERT INTO academic_warning_assessments (student_id, academic_year_id, academic_term_id, run_id, student_class_id, level, score, at_risk_count, evidence, has_official_warning)
 SELECT s.id, r.academic_year_id, r.academic_term_id, r.id, s.student_class_id, v.level, v.score, 0, '[]', false
 FROM (VALUES ('A', 1, 0.2), ('B', 2, 0.1), ('C', 2, 0.5), ('D', 1, 0.9), ('E', 0, 0), ('F', 4, 1), ('G', NULL, NULL)) v(code, level, score)
 JOIN students s ON s.student_id = v.code CROSS JOIN academic_warning_runs r;
 INSERT INTO student_conduct_scores (student_id, academic_year_id, academic_term_id, student_class_id, year_study, term_id, class_code, source_data, imported_by)
 SELECT s.id, t.academic_year_id, t.id, s.student_class_id, '2024-2025', t.code, 'L', jsonb_build_object('LastScore', v.score), 1
 FROM (VALUES ('A','HK02',64), ('B','HK02',64), ('C','HK01',30), ('D','HK02',65), ('E','HK02',40), ('F','HK02',40), ('G','HK02',40)) v(code, term, score)
 JOIN students s ON s.student_id = v.code JOIN academic_terms t ON t.code = v.term;`)
	var hk02, hk03 int64
	if err := pool.QueryRow(ctx, "SELECT (SELECT id FROM academic_terms WHERE code='HK02'), (SELECT id FROM academic_terms WHERE code='HK03')").Scan(&hk02, &hk03); err != nil {
		t.Fatal(err)
	}
	list := func(term int64, f ResultFilter) (ids []string, byStudent map[string]ResultItem, total int64) {
		t.Helper()
		f.Page, f.PageSize = 1, 20
		page, err := service.ListResults(ctx, term, f)
		if err != nil {
			t.Fatal(err)
		}
		byStudent = map[string]ResultItem{}
		for _, item := range page.Items {
			ids = append(ids, item.StudentID)
			byStudent[item.StudentID] = item
		}
		return ids, byStudent, page.Pagination.TotalCount
	}
	// The score, the term it comes from and the label, as one line.
	shown := func(c ConductSupport) string {
		score, term := "-", "-"
		if c.ConductScore != nil {
			score = fmt.Sprint(*c.ConductScore)
		}
		if c.ConductTerm != nil {
			term = c.ConductTerm.TermCode + " " + c.ConductTerm.YearCode
		}
		return fmt.Sprintf("%s %s %v", score, term, c.ReviewPriority)
	}
	check := func(byStudent map[string]ResultItem, want map[string]string) {
		t.Helper()
		for id, line := range want {
			if got := shown(byStudent[id].ConductSupport); got != line {
				t.Fatalf("%s: %q, want %q", id, got, line)
			}
		}
	}

	ids, items, _ := list(hk02, ResultFilter{})
	check(items, map[string]string{
		"A": "64 HK02 2024-2025 true", "B": "64 HK02 2024-2025 true", "D": "65 HK02 2024-2025 false",
		"E": "40 HK02 2024-2025 false", "F": "40 HK02 2024-2025 false", "G": "40 HK02 2024-2025 false",
		// The term has scores, so a student without one does not borrow an older term's.
		"C": "- HK02 2024-2025 false",
	})
	// From Nguy cơ upwards the level alone orders. Below it the labelled students come first as one
	// group, so the labelled Theo dõi A passes the unlabelled Chú ý C.
	if want := []string{"F", "B", "A", "C", "D", "E", "G"}; !slices.Equal(ids, want) {
		t.Fatalf("order: %v, want %v", ids, want)
	}
	// A labelled Theo dõi student waits for review; an unlabelled one does not.
	pending, _, total := list(hk02, ResultFilter{ReviewStatus: "PENDING"})
	slices.Sort(pending)
	if want := []string{"A", "B", "C", "F", "G"}; !slices.Equal(pending, want) || total != 5 {
		t.Fatalf("pending: %v of %d", pending, total)
	}
	labelled, _, total := list(hk02, ResultFilter{Priority: "1"})
	if want := []string{"B", "A"}; !slices.Equal(labelled, want) || total != 2 {
		t.Fatalf("priority: %v of %d", labelled, total)
	}
	if _, err := service.ListResults(ctx, hk02, ResultFilter{Priority: "yes", Page: 1, PageSize: 20}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("priority value: %v", err)
	}
	// A term without any conduct score reads the latest earlier term that has some.
	_, items, _ = list(hk03, ResultFilter{})
	check(items, map[string]string{"A": "64 HK02 2024-2025 true", "C": "- HK02 2024-2025 false"})

	history, err := service.StudentHistory(ctx, "A")
	if err != nil {
		t.Fatal(err)
	}
	for _, term := range history.Terms {
		if got := shown(term.ConductSupport); got != "64 HK02 2024-2025 true" {
			t.Fatalf("history %s: %q", term.TermCode, got)
		}
	}
	if len(history.Terms) != 2 {
		t.Fatalf("history terms: %+v", history.Terms)
	}

	exec("DELETE FROM student_conduct_scores")
	_, items, _ = list(hk02, ResultFilter{})
	check(items, map[string]string{"A": "- - false"})
}
