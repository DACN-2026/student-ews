// Package access manages accounts, their roles and advisor class assignments (SPEC 13).
package access

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/mail"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	db "github.com/DalatCoder/cntt-academic-360/apps/backend/internal/database/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

var (
	ErrInvalid  = errors.New("invalid access data")
	ErrConflict = errors.New("access conflict")
)

func invalid(message string) error  { return fmt.Errorf("%w: %s", ErrInvalid, message) }
func conflict(message string) error { return fmt.Errorf("%w: %s", ErrConflict, message) }

type Service struct {
	pool *pgxpool.Pool
	q    *db.Queries
}

func NewService(pool *pgxpool.Pool) *Service { return &Service{pool, db.New(pool)} }

type RoleInfo struct {
	Code        auth.Role         `json:"code"`
	Name        string            `json:"name"`
	FullScope   bool              `json:"full_scope"`
	Permissions []auth.Permission `json:"permissions"`
}

// Roles describes the fixed roles and their permissions.
func Roles() []RoleInfo {
	result := []RoleInfo{}
	for _, role := range auth.Roles {
		result = append(result, RoleInfo{Code: role, Name: role.Name(), FullScope: role != auth.RoleAdvisor, Permissions: auth.RolePermissions[role]})
	}
	return result
}

type AccountFilter struct {
	Search   string
	Role     string
	IsActive pgtype.Bool
}

func (s *Service) ListAccounts(ctx context.Context, f AccountFilter) ([]db.ListAccountsRow, error) {
	if f.Role != "" && !auth.ValidRole(f.Role) {
		return nil, invalid("Vai trò không hợp lệ.")
	}
	rows, err := s.q.ListAccounts(ctx, db.ListAccountsParams{Search: strings.TrimSpace(f.Search), Role: f.Role, IsActive: f.IsActive})
	if rows == nil {
		rows = []db.ListAccountsRow{}
	}
	return rows, err
}

type AccountDetail struct {
	db.GetAccountRow
	Assignments []db.ListAdvisorAssignmentsRow `json:"assignments"`
}

func (s *Service) GetAccount(ctx context.Context, id int16) (AccountDetail, error) {
	row, err := s.q.GetAccount(ctx, id)
	if err != nil {
		return AccountDetail{}, err
	}
	assignments, err := s.q.ListAdvisorAssignments(ctx, db.ListAdvisorAssignmentsParams{AccountID: id})
	if assignments == nil {
		assignments = []db.ListAdvisorAssignmentsRow{}
	}
	return AccountDetail{row, assignments}, err
}

type AccountInput struct {
	Username string   `json:"username"`
	FullName string   `json:"full_name"`
	Email    string   `json:"email"`
	Roles    []string `json:"roles"`
	Password string   `json:"password"`
}

type AccountUpdate struct {
	FullName *string  `json:"full_name"`
	Email    *string  `json:"email"`
	Roles    []string `json:"roles"`
	IsActive *bool    `json:"is_active"`
}

func normalizeRoles(roles []string) ([]string, error) {
	result := []string{}
	for _, role := range roles {
		if !auth.ValidRole(role) {
			return nil, invalid("Vai trò không hợp lệ: " + role + ".")
		}
		if !slices.Contains(result, role) {
			result = append(result, role)
		}
	}
	if len(result) == 0 {
		return nil, invalid("Cần chọn ít nhất một vai trò.")
	}
	slices.Sort(result)
	return result, nil
}

func normalizeProfile(fullName, email string) (string, string, error) {
	fullName, email = strings.TrimSpace(fullName), strings.TrimSpace(email)
	if fullName == "" || utf8.RuneCountInString(fullName) > 200 {
		return "", "", invalid("Họ tên cần từ 1 đến 200 ký tự.")
	}
	if email != "" {
		if address, err := mail.ParseAddress(email); err != nil || address.Address != email || len(email) > 200 {
			return "", "", invalid("Email không hợp lệ.")
		}
	}
	return fullName, email, nil
}

// ensureEmailFree keeps emails unique because Google sign-in finds the account by email.
func ensureEmailFree(ctx context.Context, q *db.Queries, email string, exceptID int16) error {
	if email == "" {
		return nil
	}
	inUse, err := q.AccountEmailInUse(ctx, db.AccountEmailInUseParams{Email: email, ExcludeID: exceptID})
	if err != nil {
		return err
	}
	if inUse {
		return conflict("Email đã được dùng cho tài khoản khác.")
	}
	return nil
}

func hashPassword(password string) (string, error) {
	if utf8.RuneCountInString(password) < auth.MinPasswordLength || !utf8.ValidString(password) || len(password) > 72 {
		return "", invalid(fmt.Sprintf("Mật khẩu cần từ %d ký tự (tối đa 72 byte).", auth.MinPasswordLength))
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	return string(hash), err
}

func (s *Service) CreateAccount(ctx context.Context, in AccountInput, request string, actor int16) (AccountDetail, error) {
	username := strings.TrimSpace(in.Username)
	if username == "" || utf8.RuneCountInString(username) > 100 || strings.ContainsAny(username, " \t\r\n") {
		return AccountDetail{}, invalid("Tên đăng nhập cần từ 1 đến 100 ký tự, không có khoảng trắng.")
	}
	fullName, email, err := normalizeProfile(in.FullName, in.Email)
	if err != nil {
		return AccountDetail{}, err
	}
	roles, err := normalizeRoles(in.Roles)
	if err != nil {
		return AccountDetail{}, err
	}
	hash, err := hashPassword(in.Password)
	if err != nil {
		return AccountDetail{}, err
	}
	var id int16
	err = s.tx(ctx, func(q *db.Queries) error {
		if exists, err := q.AccountUsernameExists(ctx, username); err != nil {
			return err
		} else if exists {
			return conflict("Tên đăng nhập đã tồn tại.")
		}
		if err := ensureEmailFree(ctx, q, email, 0); err != nil {
			return err
		}
		if id, err = q.CreateAccount(ctx, db.CreateAccountParams{Username: username, PasswordHash: hash, FullName: fullName, Email: email}); err != nil {
			return err
		}
		if err := setRoles(ctx, q, id, roles); err != nil {
			return err
		}
		after := map[string]any{"username": username, "full_name": fullName, "email": email, "roles": roles, "is_active": true}
		return recordAudit(ctx, q, "account", int64(id), "create", nil, after, request, actor)
	})
	if err != nil {
		return AccountDetail{}, err
	}
	return s.GetAccount(ctx, id)
}

func (s *Service) UpdateAccount(ctx context.Context, id int16, in AccountUpdate, request string, actor int16) (AccountDetail, error) {
	err := s.tx(ctx, func(q *db.Queries) error {
		if err := q.SerializeAccountChanges(ctx); err != nil {
			return err
		}
		if _, err := q.LockAccount(ctx, id); err != nil {
			return err
		}
		before, err := q.GetAccount(ctx, id)
		if err != nil {
			return err
		}
		fullName, email, isActive, roles := before.FullName, before.Email, before.IsActive, before.Roles
		if in.FullName != nil {
			fullName = *in.FullName
		}
		if in.Email != nil {
			email = *in.Email
		}
		if fullName, email, err = normalizeProfile(fullName, email); err != nil {
			return err
		}
		if err := ensureEmailFree(ctx, q, email, id); err != nil {
			return err
		}
		if in.IsActive != nil {
			isActive = *in.IsActive
		}
		if in.Roles != nil {
			if roles, err = normalizeRoles(in.Roles); err != nil {
				return err
			}
		}
		wasAdmin, isAdmin := slices.Contains(before.Roles, string(auth.RoleAdmin)), slices.Contains(roles, string(auth.RoleAdmin))
		if id == actor && (!isActive || (wasAdmin && !isAdmin)) {
			return invalid("Không thể tự khóa tài khoản hoặc tự bỏ vai trò Quản trị của mình.")
		}
		if id == 1 && (!isActive || !isAdmin) {
			return invalid("Tài khoản khởi tạo luôn là Quản trị và đang hoạt động.")
		}
		if err := q.UpdateAccountProfile(ctx, db.UpdateAccountProfileParams{ID: id, FullName: fullName, Email: email, IsActive: isActive}); err != nil {
			return err
		}
		if in.Roles != nil {
			if err := setRoles(ctx, q, id, roles); err != nil {
				return err
			}
		}
		if before.IsActive && !isActive {
			if err := q.RevokeAllAccountSessions(ctx, id); err != nil {
				return err
			}
		}
		if count, err := q.CountActiveAdmins(ctx); err != nil {
			return err
		} else if count == 0 {
			return invalid("Hệ thống cần ít nhất một tài khoản Quản trị đang hoạt động.")
		}
		after := map[string]any{"username": before.Username, "full_name": fullName, "email": email, "roles": roles, "is_active": isActive}
		beforeData := map[string]any{"username": before.Username, "full_name": before.FullName, "email": before.Email, "roles": before.Roles, "is_active": before.IsActive}
		return recordAudit(ctx, q, "account", int64(id), "update", beforeData, after, request, actor)
	})
	if err != nil {
		return AccountDetail{}, err
	}
	return s.GetAccount(ctx, id)
}

// ResetPassword sets a temporary password the user must change and ends the user's sessions.
func (s *Service) ResetPassword(ctx context.Context, id int16, password, request string, actor int16) error {
	hash, err := hashPassword(password)
	if err != nil {
		return err
	}
	return s.tx(ctx, func(q *db.Queries) error {
		if _, err := q.LockAccount(ctx, id); err != nil {
			return err
		}
		if err := q.ResetAccountPassword(ctx, db.ResetAccountPasswordParams{ID: id, PasswordHash: hash}); err != nil {
			return err
		}
		if err := q.RevokeAllAccountSessions(ctx, id); err != nil {
			return err
		}
		if err := q.RecordAccountAuthEvent(ctx, db.RecordAccountAuthEventParams{EventType: "password_reset", AdminID: pgtype.Int2{Int16: id, Valid: true}, RequestID: pgtype.Text{String: request, Valid: request != ""}}); err != nil {
			return err
		}
		return recordAudit(ctx, q, "account", int64(id), "reset_password", nil, map[string]any{"must_change_password": true}, request, actor)
	})
}

func (s *Service) AccountHistory(ctx context.Context, id int16) ([]db.AccountHistoryRow, error) {
	if _, err := s.q.GetAccount(ctx, id); err != nil {
		return nil, err
	}
	rows, err := s.q.AccountHistory(ctx, int64(id))
	if rows == nil {
		rows = []db.AccountHistoryRow{}
	}
	return rows, err
}

type AssignmentFilter struct {
	AcademicYearID int64
	StudentClassID int64
	AccountID      int16
}

func (s *Service) ListAssignments(ctx context.Context, f AssignmentFilter) ([]db.ListAdvisorAssignmentsRow, error) {
	rows, err := s.q.ListAdvisorAssignments(ctx, db.ListAdvisorAssignmentsParams{AcademicYearID: f.AcademicYearID, StudentClassID: f.StudentClassID, AccountID: f.AccountID})
	if rows == nil {
		rows = []db.ListAdvisorAssignmentsRow{}
	}
	return rows, err
}

type AssignmentInput struct {
	AcademicYearID int64   `json:"academic_year_id"`
	StudentClassID int64   `json:"student_class_id"`
	AccountIDs     []int16 `json:"account_ids"`
}

// CreateAssignments assigns advisors to a class for an academic year; existing pairs are a conflict.
func (s *Service) CreateAssignments(ctx context.Context, in AssignmentInput, request string, actor int16) ([]db.AdvisorAssignment, error) {
	if len(in.AccountIDs) == 0 {
		return nil, invalid("Cần chọn ít nhất một GVCN.")
	}
	created := []db.AdvisorAssignment{}
	err := s.tx(ctx, func(q *db.Queries) error {
		if ok, err := q.AcademicYearExists(ctx, in.AcademicYearID); err != nil {
			return err
		} else if !ok {
			return invalid("Không tìm thấy năm học.")
		}
		if ok, err := q.StudentClassExists(ctx, in.StudentClassID); err != nil {
			return err
		} else if !ok {
			return invalid("Không tìm thấy lớp.")
		}
		for _, accountID := range in.AccountIDs {
			ok, err := q.AccountHasRole(ctx, db.AccountHasRoleParams{AccountID: accountID, Role: string(auth.RoleAdvisor)})
			if err != nil {
				return err
			}
			if !ok {
				return invalid("Chỉ phân công được tài khoản có vai trò GVCN.")
			}
			row, err := q.InsertAdvisorAssignment(ctx, db.InsertAdvisorAssignmentParams{AccountID: accountID, StudentClassID: in.StudentClassID, AcademicYearID: in.AcademicYearID, CreatedBy: actor})
			if errors.Is(err, pgx.ErrNoRows) {
				return conflict("GVCN đã được phân công lớp này trong năm học.")
			}
			if err != nil {
				return err
			}
			if err := recordAudit(ctx, q, "advisor_assignment", row.ID, "create", nil, row, request, actor); err != nil {
				return err
			}
			created = append(created, row)
		}
		return nil
	})
	return created, err
}

func (s *Service) DeleteAssignment(ctx context.Context, id int64, request string, actor int16) error {
	return s.tx(ctx, func(q *db.Queries) error {
		row, err := q.DeleteAdvisorAssignment(ctx, id)
		if err != nil {
			return err
		}
		return recordAudit(ctx, q, "advisor_assignment", id, "delete", row, map[string]any{}, request, actor)
	})
}

type CopyInput struct {
	FromAcademicYearID int64 `json:"from_academic_year_id"`
	ToAcademicYearID   int64 `json:"to_academic_year_id"`
}

type CopyResult struct {
	Copied int `json:"copied"`
}

// CopyAssignments copies the advisor assignments of one academic year to another, skipping existing ones.
func (s *Service) CopyAssignments(ctx context.Context, in CopyInput, request string, actor int16) (CopyResult, error) {
	if in.FromAcademicYearID == in.ToAcademicYearID {
		return CopyResult{}, invalid("Năm học chép từ và chép sang phải khác nhau.")
	}
	var result CopyResult
	err := s.tx(ctx, func(q *db.Queries) error {
		for _, id := range []int64{in.FromAcademicYearID, in.ToAcademicYearID} {
			if ok, err := q.AcademicYearExists(ctx, id); err != nil {
				return err
			} else if !ok {
				return invalid("Không tìm thấy năm học.")
			}
		}
		rows, err := q.CopyAdvisorAssignments(ctx, db.CopyAdvisorAssignmentsParams{FromAcademicYearID: in.FromAcademicYearID, ToAcademicYearID: in.ToAcademicYearID, CreatedBy: actor})
		if err != nil {
			return err
		}
		for _, row := range rows {
			if err := recordAudit(ctx, q, "advisor_assignment", row.ID, "copy", nil, row, request, actor); err != nil {
				return err
			}
		}
		result.Copied = len(rows)
		return nil
	})
	return result, err
}

func setRoles(ctx context.Context, q *db.Queries, id int16, roles []string) error {
	if err := q.DeleteAccountRoles(ctx, id); err != nil {
		return err
	}
	for _, role := range roles {
		if err := q.InsertAccountRole(ctx, db.InsertAccountRoleParams{AccountID: id, Role: role}); err != nil {
			return err
		}
	}
	return nil
}

func (s *Service) tx(ctx context.Context, fn func(*db.Queries) error) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := fn(s.q.WithTx(tx)); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func recordAudit(ctx context.Context, q *db.Queries, entity string, id int64, action string, before, after any, request string, actor int16) error {
	var b []byte
	var err error
	if before != nil {
		if b, err = json.Marshal(before); err != nil {
			return err
		}
	}
	a, err := json.Marshal(after)
	if err != nil {
		return err
	}
	return q.RecordAccessAudit(ctx, db.RecordAccessAuditParams{EntityType: entity, EntityID: id, Action: action, BeforeData: b, AfterData: a, AdminID: actor, RequestID: pgtype.Text{String: request, Valid: request != ""}})
}
