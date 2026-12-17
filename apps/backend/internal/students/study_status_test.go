package students

import (
	"context"
	"encoding/json"
	"fmt"
	"testing"
)

func TestDecisionsSetStudyStatus(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	service := NewService(pool)
	if _, err := pool.Exec(ctx, `TRUNCATE academic_years CASCADE;
 INSERT INTO academic_years (code) VALUES ('2025-2026');
 INSERT INTO academic_terms (academic_year_id, code) SELECT id, c FROM academic_years, unnest(ARRAY['HK01','HK02']) c;`); err != nil {
		t.Fatal(err)
	}
	student := []json.RawMessage{json.RawMessage(`{"StudentID":"001","ClassStudentID":"CTK47C","IsInClass":true}`)}
	if result, err := service.Import(ctx, "overview", student, true, "student", 1); err != nil || !result.Confirmed {
		t.Fatalf("student: %+v %v", result, err)
	}
	decision := func(number, term string, kind int, signed, updated string) json.RawMessage {
		return json.RawMessage(fmt.Sprintf(`{"YearStudy":"2025-2026","TermID":"%s","StudentID":"001","DecisionNumber":"%s","DecisionAlias":"","SignStaff":"","SignDate":"%s","DecisionTypeID":%d,"DecisionName":"QD","Reason":"","FullText":"","UpdateStaff":null,"UpdateDate":"%s"}`, term, number, signed, kind, updated))
	}
	load := func(rows ...json.RawMessage) {
		t.Helper()
		preview, err := service.ImportDecisions(ctx, rows, false, "", "decisions", 1)
		if err != nil || len(preview.Errors) > 0 {
			t.Fatalf("preview: %+v %v", preview, err)
		}
		done, err := service.ImportDecisions(ctx, rows, true, preview.PreviewToken, "decisions", 1)
		if err != nil || !done.Confirmed {
			t.Fatalf("confirm: %+v %v", done, err)
		}
	}
	expect := func(step, code, name string) {
		t.Helper()
		profile, err := getProfile(ctx, service.q, "001")
		if err != nil || profile.StatusCode != code || profile.Status != name {
			t.Fatalf("%s: %q %q %v, want %q %q", step, profile.StatusCode, profile.Status, err, code, name)
		}
	}

	leave := decision("L", "HK01", 3, "01/09/2025", "01/09/2025")
	load(leave)
	expect("leave", "2", "Nghỉ học tạm thời")

	// Students imported before this rule get it when the same decisions are loaded again.
	if _, err := pool.Exec(ctx, "UPDATE students SET detail_data = '{}'"); err != nil {
		t.Fatal(err)
	}
	load(leave)
	expect("unchanged file", "2", "Nghỉ học tạm thời")

	// Other kinds of decision say nothing about the status.
	load(decision("O", "HK02", 16, "01/02/2026", "01/02/2026"))
	expect("other kind", "2", "Nghỉ học tạm thời")

	load(decision("R", "HK02", 4, "01/02/2026", "01/02/2026"))
	expect("return", "1", "Còn học")
	load(decision("Q", "HK02", 7, "01/03/2026", "01/03/2026"))
	expect("withdrawal", "3", "Thôi học")
	load(decision("F", "HK02", 5, "01/04/2026", "01/04/2026"))
	expect("dismissal", "4", "Buộc thôi học")

	// The source cancels a decision by changing its kind; the status follows what is left.
	load(decision("F", "HK02", 17, "01/04/2026", "02/04/2026"), decision("Q", "HK02", 17, "01/03/2026", "02/04/2026"))
	expect("cancelled", "1", "Còn học")
	load(decision("R", "HK02", 17, "01/02/2026", "02/04/2026"), decision("L", "HK01", 17, "01/09/2025", "02/04/2026"))
	expect("all cancelled", "1", "Còn học")

	var audits int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM audit_events WHERE entity_type='student' AND action='status_from_decision'").Scan(&audits); err != nil || audits == 0 {
		t.Fatalf("status changes are not in the student history: %d %v", audits, err)
	}
}
