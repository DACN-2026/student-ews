package students

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"unicode/utf8"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

type Note struct {
	ID            int64              `json:"id"`
	StudentID     string             `json:"student_id"`
	Content       string             `json:"content"`
	CreatedBy     int16              `json:"created_by"`
	CreatedByName string             `json:"created_by_name"`
	CreatedAt     pgtype.Timestamptz `json:"created_at"`
	UpdatedAt     pgtype.Timestamptz `json:"updated_at"`
	DeletedAt     pgtype.Timestamptz `json:"deleted_at"`
}

type NotePage struct {
	Items      []Note `json:"items"`
	Pagination struct {
		Page       int32 `json:"page"`
		PageSize   int32 `json:"page_size"`
		TotalCount int64 `json:"total_count"`
	} `json:"pagination"`
}

func noteProfile(row db.StudentNote, studentID, author string) Note {
	return Note{ID: row.ID, StudentID: studentID, Content: row.Content, CreatedBy: row.CreatedBy, CreatedByName: author, CreatedAt: row.CreatedAt, UpdatedAt: row.UpdatedAt, DeletedAt: row.DeletedAt}
}

func validateNoteContent(content string) (string, error) {
	content = strings.TrimSpace(content)
	if !utf8.ValidString(content) || utf8.RuneCountInString(content) < 1 || utf8.RuneCountInString(content) > 5000 {
		return "", invalid("Nội dung ghi chú cần từ 1 đến 5.000 ký tự sau khi bỏ khoảng trắng hai đầu.")
	}
	return content, nil
}

func (s *Service) ListNotes(ctx context.Context, studentID string, page, pageSize int32) (NotePage, error) {
	result := NotePage{Items: []Note{}}
	offset := (int64(page) - 1) * int64(pageSize)
	if page < 1 || pageSize < 1 || pageSize > 100 || offset > 2147483647 {
		return result, invalid("Phân trang ghi chú không hợp lệ.")
	}
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return result, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	student, err := q.GetStudent(ctx, studentID)
	if err != nil {
		return result, err
	}
	rows, err := q.ListStudentNotes(ctx, db.ListStudentNotesParams{StudentID: student.ID, Limit: pageSize, Offset: int32(offset)})
	if err != nil {
		return result, err
	}
	total, err := q.CountStudentNotes(ctx, student.ID)
	if err != nil {
		return result, err
	}
	for _, row := range rows {
		result.Items = append(result.Items, noteProfile(row.StudentNote, studentID, row.CreatedByName))
	}
	result.Pagination.Page = page
	result.Pagination.PageSize = pageSize
	result.Pagination.TotalCount = total
	return result, tx.Commit(ctx)
}

// ErrNoteOwner refuses a change to a note written by another account.
var ErrNoteOwner = errors.New("note written by another account")

// canChangeNote: only the author of a note, or the administrator, edits or deletes it.
func canChangeNote(ctx context.Context, author, actor int16) bool {
	current, ok := auth.ActorFromContext(ctx)
	return author == actor || (ok && current.Can(auth.PermAccountsManage))
}

// A zero note ID creates a note; a positive ID edits a note belonging to this student.
func (s *Service) SaveNote(ctx context.Context, studentID string, noteID int64, content, request string, actor int16) (Note, error) {
	content, err := validateNoteContent(content)
	if err != nil {
		return Note{}, err
	}
	if noteID < 0 {
		return Note{}, invalid("Mã ghi chú không hợp lệ.")
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Note{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	student, err := q.GetStudent(ctx, studentID)
	if err != nil {
		return Note{}, err
	}
	var before *db.StudentNote
	authorID := actor
	if noteID > 0 {
		row, err := q.LockStudentNote(ctx, db.LockStudentNoteParams{ID: noteID, StudentID: student.ID})
		if err != nil {
			return Note{}, err
		}
		if !canChangeNote(ctx, row.CreatedBy, actor) {
			return Note{}, ErrNoteOwner
		}
		before = &row
		authorID = row.CreatedBy
	}
	author, err := q.StudentNoteAuthor(ctx, authorID)
	if err != nil {
		return Note{}, err
	}
	if before != nil && before.Content == content {
		return noteProfile(*before, studentID, author), nil
	}
	var row db.StudentNote
	action := "create"
	if before == nil {
		row, err = q.CreateStudentNote(ctx, db.CreateStudentNoteParams{StudentID: student.ID, Content: content, CreatedBy: actor})
	} else {
		action = "update"
		row, err = q.UpdateStudentNote(ctx, db.UpdateStudentNoteParams{ID: noteID, Content: content})
	}
	if err != nil {
		return Note{}, err
	}
	result := noteProfile(row, studentID, author)
	if err = recordNoteAudit(ctx, q, before, result, action, request, actor); err != nil {
		return Note{}, err
	}
	return result, tx.Commit(ctx)
}

func (s *Service) DeleteNote(ctx context.Context, studentID string, noteID int64, request string, actor int16) error {
	if noteID < 1 {
		return invalid("Mã ghi chú không hợp lệ.")
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	q := s.q.WithTx(tx)
	student, err := q.GetStudent(ctx, studentID)
	if err != nil {
		return err
	}
	before, err := q.LockStudentNote(ctx, db.LockStudentNoteParams{ID: noteID, StudentID: student.ID})
	if err != nil {
		return err
	}
	if !canChangeNote(ctx, before.CreatedBy, actor) {
		return ErrNoteOwner
	}
	author, err := q.StudentNoteAuthor(ctx, before.CreatedBy)
	if err != nil {
		return err
	}
	row, err := q.DeleteStudentNote(ctx, noteID)
	if err != nil {
		return err
	}
	if err = recordNoteAudit(ctx, q, &before, noteProfile(row, studentID, author), "delete", request, actor); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func recordNoteAudit(ctx context.Context, q *db.Queries, before *db.StudentNote, after Note, action, request string, actor int16) error {
	var b []byte
	var err error
	if before != nil {
		b, err = json.Marshal(noteProfile(*before, after.StudentID, after.CreatedByName))
		if err != nil {
			return err
		}
	}
	a, err := json.Marshal(after)
	if err != nil {
		return err
	}
	return q.RecordStudentNoteAudit(ctx, db.RecordStudentNoteAuditParams{EntityID: after.ID, Action: action, BeforeData: b, AfterData: a, AdminID: actor, RequestID: pgtype.Text{String: request, Valid: request != ""}})
}
