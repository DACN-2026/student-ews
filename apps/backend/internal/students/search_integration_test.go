package students

import (
	"context"
	"testing"

	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
)

// A name is found with or without its Vietnamese accents, in any letter case.
func TestStudentSearchIgnoresAccents(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	if _, err := pool.Exec(ctx, `INSERT INTO students(student_id,overview_data) VALUES
		('9990001','{"StudentNameWithoutID":"Nguyễn Văn Đạt"}'),
		('9990002','{"StudentNameWithoutID":"Trần Thị Hồng"}')`); err != nil {
		t.Fatal(err)
	}
	q := db.New(pool)
	for search, want := range map[string]int64{
		"nguyen van dat": 1, "NGUYEN": 1, "Đạt": 1, "ĐẠT": 1, "Nguyễn": 1, "hong": 1, "9990002": 1,
		"": 2, "binh": 0,
	} {
		got, err := q.CountStudents(ctx, db.CountStudentsParams{Search: search})
		if err != nil {
			t.Fatal(err)
		}
		if got != want {
			t.Errorf("search %q: %d students, want %d", search, got, want)
		}
	}
}
