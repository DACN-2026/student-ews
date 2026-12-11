package students

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"testing"

	"github.com/jackc/pgx/v5"
)

// Only the author of a note, or the administrator, edits or deletes it.
func TestStudentNoteBelongsToItsAuthor(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	service := NewService(pool)
	if _, err := pool.Exec(ctx, `INSERT INTO admin_accounts (id, username, password_hash) VALUES (2, 'dean', 'x'), (3, 'gv', 'x')`); err != nil {
		t.Fatal(err)
	}
	body := []json.RawMessage{json.RawMessage(`{"StudentID":"N1","ClassStudentID":"CTK47C"}`)}
	if imported, err := service.Import(ctx, "overview", body, true, "seed", 1); err != nil || !imported.Confirmed {
		t.Fatalf("seed=%+v %v", imported, err)
	}
	as := func(id int16, role auth.Role) context.Context {
		return auth.WithActor(ctx, auth.Actor{AdminID: id, Roles: []auth.Role{role}})
	}
	admin, dean, advisor := as(1, auth.RoleAdmin), as(2, auth.RoleFacultyBoard), as(3, auth.RoleAdvisor)
	note, err := service.SaveNote(dean, "N1", 0, "Của dean", "create", 2)
	if err != nil {
		t.Fatal(err)
	}
	for _, content := range []string{"Advisor sửa", "Của dean"} {
		if _, err = service.SaveNote(advisor, "N1", note.ID, content, "edit", 3); !errors.Is(err, ErrNoteOwner) {
			t.Fatalf("edit of another account's note: %v", err)
		}
	}
	if err = service.DeleteNote(advisor, "N1", note.ID, "delete", 3); !errors.Is(err, ErrNoteOwner) {
		t.Fatalf("delete of another account's note: %v", err)
	}
	if page, err := service.ListNotes(advisor, "N1", 1, 20); err != nil || len(page.Items) != 1 || page.Items[0].Content != "Của dean" {
		t.Fatalf("refused changes altered the note: %+v %v", page, err)
	}
	if _, err = service.SaveNote(dean, "N1", note.ID, "Dean sửa", "own", 2); err != nil {
		t.Fatalf("author edit: %v", err)
	}
	if _, err = service.SaveNote(admin, "N1", note.ID, "Admin sửa", "admin", 1); err != nil {
		t.Fatalf("administrator edit: %v", err)
	}
	if err = service.DeleteNote(admin, "N1", note.ID, "admin-delete", 1); err != nil {
		t.Fatalf("administrator delete: %v", err)
	}
}

// A note is signed with the author's name, as the other pages sign their actions.
func TestStudentNoteNamesItsAuthorByFullName(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	service := NewService(pool)
	if _, err := pool.Exec(ctx, `UPDATE admin_accounts SET full_name = 'Chuyên viên A' WHERE id = 1`); err != nil {
		t.Fatal(err)
	}
	body := []json.RawMessage{json.RawMessage(`{"StudentID":"N1","ClassStudentID":"CTK47C"}`)}
	if imported, err := service.Import(ctx, "overview", body, true, "seed", 1); err != nil || !imported.Confirmed {
		t.Fatalf("seed=%+v %v", imported, err)
	}
	note, err := service.SaveNote(ctx, "N1", 0, "Ghi chú", "create", 1)
	if err != nil || note.CreatedByName != "Chuyên viên A" {
		t.Fatalf("saved note signed %q: %v", note.CreatedByName, err)
	}
	page, err := service.ListNotes(ctx, "N1", 1, 20)
	if err != nil || len(page.Items) != 1 || page.Items[0].CreatedByName != "Chuyên viên A" {
		t.Fatalf("listed notes: %+v %v", page, err)
	}
}

func TestStudentNotesAreScopedAuditedAndPreservedByImports(t *testing.T) {
	ctx := context.Background()
	pool := studentTestPool(t)
	service := NewService(pool)
	assertNoteCount := func(studentID string, want int64) {
		t.Helper()
		result, err := service.List(ctx, db.ListStudentsParams{Search: studentID, PageLimit: 20})
		if err != nil {
			t.Fatal(err)
		}
		encoded, err := json.Marshal(result)
		if err != nil {
			t.Fatal(err)
		}
		var page struct {
			Items []StudentListItem `json:"items"`
		}
		if err = json.Unmarshal(encoded, &page); err != nil {
			t.Fatal(err)
		}
		if len(page.Items) != 1 || page.Items[0].StudentID != studentID || page.Items[0].NoteCount != want {
			t.Fatalf("note count for %s: %s, want %d", studentID, encoded, want)
		}
	}
	body := []json.RawMessage{json.RawMessage(`{"StudentID":"N1","ClassStudentID":"CTK47C","Note":"Ghi chú từ nguồn"}`), json.RawMessage(`{"StudentID":"N2","ClassStudentID":"CTK48C"}`)}
	imported, err := service.Import(ctx, "overview", body, true, "seed", 1)
	if err != nil || !imported.Confirmed {
		t.Fatalf("seed=%+v %v", imported, err)
	}
	first, err := service.SaveNote(ctx, "N1", 0, "  Gọi phụ huynh\nCần theo dõi.  ", "create-first", 1)
	if err != nil {
		t.Fatal(err)
	}
	second, err := service.SaveNote(ctx, "N1", 0, "Ghi chú mới hơn", "create-second", 1)
	if err != nil {
		t.Fatal(err)
	}
	if first.Content != "Gọi phụ huynh\nCần theo dõi." || first.CreatedBy != 1 || first.CreatedByName != "test" || !first.CreatedAt.Valid || first.UpdatedAt.Valid || first.DeletedAt.Valid {
		t.Fatalf("first=%+v", first)
	}
	assertNoteCount("N1", 2)
	assertNoteCount("N2", 0)
	page, err := service.ListNotes(ctx, "N1", 1, 20)
	if err != nil || page.Pagination.TotalCount != 2 || len(page.Items) != 2 || page.Items[0].ID != second.ID || page.Items[1].ID != first.ID {
		t.Fatalf("timeline=%+v %v", page, err)
	}
	other, err := service.ListNotes(ctx, "N2", 1, 20)
	if err != nil || len(other.Items) != 0 {
		t.Fatalf("cross-student notes: %+v %v", other, err)
	}
	if _, err = service.SaveNote(ctx, "N2", first.ID, "Wrong student", "cross-edit", 1); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("cross-student edit: %v", err)
	}
	if err = service.DeleteNote(ctx, "N2", first.ID, "cross-delete", 1); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("cross-student delete: %v", err)
	}
	edited, err := service.SaveNote(ctx, "N1", first.ID, "Nội dung đã sửa", "edit", 1)
	if err != nil {
		t.Fatal(err)
	}
	if edited.CreatedAt != first.CreatedAt || edited.CreatedBy != first.CreatedBy || !edited.UpdatedAt.Valid {
		t.Fatalf("edit changed creation metadata: %+v", edited)
	}
	// An unchanged edit does not change the edit timestamp or add another audit event.
	repeated, err := service.SaveNote(ctx, "N1", first.ID, "Nội dung đã sửa", "repeat", 1)
	if err != nil || repeated.UpdatedAt != edited.UpdatedAt {
		t.Fatalf("no-op edit=%+v %v", repeated, err)
	}
	// Reimport, class reassignment, custom contacts and roster absence preserve notes.
	imported, err = service.Import(ctx, "overview", []json.RawMessage{json.RawMessage(`{"StudentID":"N1","ClassStudentID":"CTK48C"}`)}, true, "reimport", 1)
	if err != nil || !imported.Confirmed {
		t.Fatal(err)
	}
	if _, err = service.Update(ctx, "N1", map[string]json.RawMessage{"custom_student_phone": json.RawMessage(`"0901234567"`)}, "contact", 1); err != nil {
		t.Fatal(err)
	}
	preview, err := service.Import(ctx, "overview", []json.RawMessage{}, false, "preview-absence", 1, ImportOptions{ClassCodes: []string{"CTK48C"}})
	if err != nil {
		t.Fatal(err)
	}
	imported, err = service.Import(ctx, "overview", []json.RawMessage{}, true, "absence", 1, ImportOptions{ClassCodes: []string{"CTK48C"}, ConfirmMissing: true, MissingToken: preview.MissingToken})
	if err != nil || !imported.Confirmed {
		t.Fatalf("absence=%+v %v", imported, err)
	}
	page, err = service.ListNotes(ctx, "N1", 1, 20)
	if err != nil || len(page.Items) != 2 || page.Items[0].ID != second.ID || page.Items[1].Content != "Nội dung đã sửa" {
		t.Fatalf("import changed notes: %+v %v", page, err)
	}
	third, err := service.SaveNote(ctx, "N1", 0, "Tiếp tục theo dõi khi không còn trong lớp", "after-absence", 1)
	if err != nil {
		t.Fatal(err)
	}
	// Audit failure must roll back an edit and a soft deletion.
	unknown := auth.WithActor(ctx, auth.Actor{AdminID: 99, Roles: []auth.Role{auth.RoleAdmin}})
	if _, err = service.SaveNote(unknown, "N1", first.ID, "Must roll back", "bad-actor", 99); err == nil {
		t.Fatal("expected edit audit failure")
	}
	if err = service.DeleteNote(unknown, "N1", first.ID, "bad-actor", 99); err == nil {
		t.Fatal("expected delete audit failure")
	}
	assertNoteCount("N1", 3)
	if err = service.DeleteNote(ctx, "N1", first.ID, "delete", 1); err != nil {
		t.Fatal(err)
	}
	page, err = service.ListNotes(ctx, "N1", 1, 20)
	if err != nil || len(page.Items) != 2 || page.Items[0].ID != third.ID || page.Items[1].ID != second.ID {
		t.Fatalf("deleted note still visible: %+v %v", page, err)
	}
	assertNoteCount("N1", 2)
	if _, err = service.SaveNote(ctx, "N1", first.ID, "Restore deleted note", "edit-deleted", 1); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("edited deleted note: %v", err)
	}
	var deleted bool
	var storedContent string
	if err = pool.QueryRow(ctx, "SELECT deleted_at IS NOT NULL,content FROM student_notes WHERE id=$1", first.ID).Scan(&deleted, &storedContent); err != nil || !deleted || storedContent != "Nội dung đã sửa" {
		t.Fatalf("soft deletion: %v %q %v", deleted, storedContent, err)
	}
	var count int
	if err = pool.QueryRow(ctx, "SELECT count(*) FROM audit_events WHERE entity_type='student_note'").Scan(&count); err != nil || count != 5 {
		t.Fatalf("note audit count=%d %v", count, err)
	}
	var before, after []byte
	if err = pool.QueryRow(ctx, "SELECT before_data,after_data FROM audit_events WHERE entity_type='student_note' AND entity_id=$1 AND action='delete'", first.ID).Scan(&before, &after); err != nil {
		t.Fatal(err)
	}
	var oldNote, newNote Note
	if err = json.Unmarshal(before, &oldNote); err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(after, &newNote); err != nil {
		t.Fatal(err)
	}
	if oldNote.DeletedAt.Valid || !newNote.DeletedAt.Valid || newNote.StudentID != "N1" || newNote.Content != "Nội dung đã sửa" {
		t.Fatalf("delete audit=%s -> %s", before, after)
	}
	student, err := service.Get(ctx, "N1")
	if err != nil || student.Overview["Note"] != "Ghi chú từ nguồn" || student.CustomStudentPhone != "0901234567" || student.IsInClass {
		t.Fatalf("notes changed student state: %+v %v", student, err)
	}
	for i := 0; i < 21; i++ {
		if _, err = service.SaveNote(ctx, "N2", 0, "Ghi chú phân trang", "pagination", 1); err != nil {
			t.Fatal(err)
		}
	}
	page, err = service.ListNotes(ctx, "N2", 2, 20)
	if err != nil || page.Pagination.TotalCount != 21 || len(page.Items) != 1 {
		t.Fatalf("pagination=%+v %v", page, err)
	}
	if _, err = service.ListNotes(ctx, "MISSING", 1, 20); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("missing student: %v", err)
	}
	if _, err = service.SaveNote(ctx, "MISSING", 0, "Note", "missing", 1); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatalf("create for missing student: %v", err)
	}
	if _, err = service.ListNotes(ctx, "N1", 0, 20); !errors.Is(err, ErrInvalid) {
		t.Fatalf("invalid page: %v", err)
	}
}
