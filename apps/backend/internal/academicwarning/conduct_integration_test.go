package academicwarning

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

// conductTestPool resets the database like warningTestPool and seeds the conduct sets with the very
// statements of the migration, so the tests also pin what a new installation starts with.
func conductTestPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	pool := warningTestPool(t)
	migration, err := os.ReadFile("../../../db/migrations/00040_conduct_warnings.sql")
	if err != nil {
		t.Fatal(err)
	}
	_, seed, found := strings.Cut(string(migration), "-- Seed")
	seed, _, ended := strings.Cut(seed, "-- +goose Down")
	if !found || !ended {
		t.Fatal("seed section not found in the migration")
	}
	if _, err = pool.Exec(context.Background(), "TRUNCATE conduct_warning_criteria_sets, conduct_warning_criteria, conduct_warning_runs, conduct_warning_assessments RESTART IDENTITY;\n-- Seed"+seed); err != nil {
		t.Fatal(err)
	}
	return pool
}

func TestConductSeededSets(t *testing.T) {
	sets, err := NewConductService(conductTestPool(t)).ListCriteriaSets(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(sets) != 2 || sets[0].Code != "TT-40-2026" || !sets[0].IsDefault || sets[1].Code != "QD-99-2016" || sets[1].IsDefault {
		t.Fatalf("sets: %+v", sets)
	}
	for i, want := range []Config{tt40(), qd99()} {
		got := sets[i].Criteria
		if _, err := normalizeConductCriteria(got); err != nil {
			t.Fatalf("%s: %v", sets[i].Code, err)
		}
		if len(got) != len(want.Criteria) {
			t.Fatalf("%s: %d criteria", sets[i].Code, len(got))
		}
		for j, c := range got {
			w := want.Criteria[j]
			p, _ := parseConductParams(c.Type, c.Params)
			q, _ := parseConductParams(w.Type, w.Params)
			a, _ := json.Marshal(p)
			b, _ := json.Marshal(q)
			if c.Type != w.Type || c.IsEnabled != w.IsEnabled || string(a) != string(b) {
				t.Errorf("%s: criterion %d = %s %s %v, want %s %s %v", sets[i].Code, j, c.Type, c.Params, c.IsEnabled, w.Type, w.Params, w.IsEnabled)
			}
		}
	}
}

func TestConductCriteriaSets(t *testing.T) {
	ctx := context.Background()
	pool := conductTestPool(t)
	service := NewConductService(pool)
	sets, err := service.ListCriteriaSets(ctx)
	if err != nil {
		t.Fatal(err)
	}
	standard, old := sets[0], sets[1]

	input := CriteriaSetInput{Code: "QD-99-2016", Name: "Trùng mã", Criteria: standard.Criteria}
	if _, err = service.SaveCriteriaSet(ctx, 0, input, "r1", 1); !errors.Is(err, ErrConflict) {
		t.Fatalf("duplicate code: %v", err)
	}
	if err = service.DeleteCriteriaSet(ctx, standard.ID, "r2", 1); !errors.Is(err, ErrConflict) {
		t.Fatalf("deleting the default set: %v", err)
	}
	input = CriteriaSetInput{Code: "KHOA", Name: "Bộ của khoa", Criteria: []Criterion{{Type: TermGPA, Params: json.RawMessage(`{}`), IsEnabled: true}}}
	if _, err = service.SaveCriteriaSet(ctx, 0, input, "r3", 1); !errors.Is(err, ErrInvalid) {
		t.Fatalf("academic criterion in a conduct set: %v", err)
	}
	input.Criteria = standard.Criteria
	created, err := service.SaveCriteriaSet(ctx, 0, input, "r4", 1)
	if err != nil || created.IsDefault || len(created.Criteria) != 4 {
		t.Fatalf("create: %+v %v", created, err)
	}
	input.Name = "Tên mới"
	updated, err := service.SaveCriteriaSet(ctx, created.ID, input, "r5", 1)
	if err != nil || updated.Name != "Tên mới" {
		t.Fatalf("update: %+v %v", updated, err)
	}
	// A set a run was evaluated with is kept, since the run points to it.
	if _, err = pool.Exec(ctx, `INSERT INTO conduct_warning_runs (academic_year_id, academic_term_id, criteria_set_id, criteria_snapshot, student_count, level_counts, created_by)
 SELECT academic_year_id, id, $1, '{}', 0, '{0,0,0,0,0}', 1 FROM academic_terms WHERE code = 'HK01'`, created.ID); err != nil {
		t.Fatal(err)
	}
	if err = service.DeleteCriteriaSet(ctx, created.ID, "r6", 1); !errors.Is(err, ErrConflict) {
		t.Fatalf("deleting a used set: %v", err)
	}
	if _, err = pool.Exec(ctx, "DELETE FROM conduct_warning_runs"); err != nil {
		t.Fatal(err)
	}
	if err = service.DeleteCriteriaSet(ctx, created.ID, "r6", 1); err != nil {
		t.Fatal(err)
	}
	made, err := service.MakeDefault(ctx, old.ID, "r7", 1)
	if err != nil || !made.IsDefault {
		t.Fatalf("make default: %+v %v", made, err)
	}
	got, err := service.GetCriteriaSet(ctx, standard.ID)
	if err != nil || got.IsDefault {
		t.Fatalf("the earlier default stays default: %+v %v", got, err)
	}

	academic, err := NewService(pool).ListCriteriaSets(ctx)
	if err != nil || len(academic) != 1 || academic[0].Code != "QC-08-2021" || !academic[0].IsDefault {
		t.Fatalf("academic sets changed: %+v %v", academic, err)
	}
	var audits int
	if err = pool.QueryRow(ctx, "SELECT count(*) FROM audit_events WHERE entity_type = 'conduct_warning_criteria_set'").Scan(&audits); err != nil || audits != 4 {
		t.Fatalf("audit events: %d %v", audits, err)
	}
}
