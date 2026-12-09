package access

import (
	"context"
	"errors"
	"os"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
	"github.com/jackc/pgx/v5/pgxpool"
)

func accessTestPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("ACCESS_TEST_DSN")
	if dsn == "" {
		t.Skip("set ACCESS_TEST_DSN to run against academic360_access_verify")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	var name string
	if err = pool.QueryRow(ctx, "SELECT current_database()").Scan(&name); err != nil || name != "academic360_access_verify" {
		t.Fatalf("unsafe test database %q: %v", name, err)
	}
	// This database is dedicated to this suite and may be reset.
	for _, sql := range []string{
		"TRUNCATE audit_events, admin_auth_events, admin_sessions, account_roles, advisor_assignments, admin_accounts, student_classes, cohorts RESTART IDENTITY CASCADE",
		"INSERT INTO cohorts (code, name) VALUES ('DHCQ2025', 'Khóa 49')",
		"INSERT INTO student_classes (code, name, cohort_id) SELECT 'CTK49A', 'CTK49A', id FROM cohorts",
		"INSERT INTO academic_years (code) VALUES ('2025-2026'), ('2026-2027') ON CONFLICT (code) DO NOTHING",
	} {
		if _, err = pool.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	authService, err := auth.NewService(pool)
	if err != nil {
		t.Fatal(err)
	}
	if err = authService.Bootstrap(ctx, "admin", "bootstrap-password-1"); err != nil {
		t.Fatal(err)
	}
	return pool
}

func TestAccountLifecycle(t *testing.T) {
	ctx := context.Background()
	pool := accessTestPool(t)
	s := NewService(pool)
	authService, err := auth.NewService(pool)
	if err != nil {
		t.Fatal(err)
	}
	const admin int16 = 1

	created, err := s.CreateAccount(ctx, AccountInput{Username: "gvcn01", FullName: "Nguyễn Văn A", Roles: []string{"ADVISOR"}, Password: "temporary-pass-1"}, "r1", admin)
	if err != nil || !created.MustChangePassword || created.ID < 2 || len(created.Roles) != 1 {
		t.Fatalf("create = %+v %v", created, err)
	}
	if _, err = s.CreateAccount(ctx, AccountInput{Username: "GVCN01", FullName: "B", Roles: []string{"ADVISOR"}, Password: "temporary-pass-1"}, "r2", admin); !errors.Is(err, ErrConflict) {
		t.Fatalf("duplicate username: %v", err)
	}
	for _, in := range []AccountInput{
		{Username: "x", FullName: "X", Roles: []string{"ADVISOR"}, Password: "short"},
		{Username: "y", FullName: "Y", Password: "temporary-pass-1"},
		{Username: "z", FullName: "Z", Roles: []string{"ROOT"}, Password: "temporary-pass-1"},
	} {
		if _, err = s.CreateAccount(ctx, in, "r3", admin); !errors.Is(err, ErrInvalid) {
			t.Fatalf("invalid input %+v: %v", in, err)
		}
	}

	// Google sign-in finds the account by a unique, case-insensitive email and skips the forced
	// password change; the temporary password itself is untouched.
	email := "gvcn01@dlu.edu.vn"
	if _, err = s.UpdateAccount(ctx, created.ID, AccountUpdate{Email: &email}, "r3g", admin); err != nil {
		t.Fatal(err)
	}
	if _, err = s.CreateAccount(ctx, AccountInput{Username: "gvcn02", FullName: "B", Email: "GVCN01@dlu.edu.vn", Roles: []string{"ADVISOR"}, Password: "temporary-pass-1"}, "r3g", admin); !errors.Is(err, ErrConflict) {
		t.Fatalf("duplicate email: %v", err)
	}
	if _, err = s.UpdateAccount(ctx, created.ID, AccountUpdate{Email: &email}, "r3g", admin); err != nil {
		t.Fatalf("keeping own email: %v", err)
	}
	googleToken, _, err := authService.LoginWithGoogle(ctx, "r3g", "GVCN01@dlu.edu.vn")
	if err != nil {
		t.Fatal(err)
	}
	if actor, err := authService.Authenticate(ctx, googleToken); err != nil || actor.AdminID != created.ID || actor.MustChangePassword {
		t.Fatalf("google actor = %+v %v", actor, err)
	}
	if _, _, err = authService.LoginWithGoogle(ctx, "r3g", "unknown@dlu.edu.vn"); !errors.Is(err, auth.ErrAccountNotProvisioned) {
		t.Fatalf("unknown google email: %v", err)
	}

	// Temporary password: login works, the session must change it first.
	token, _, err := authService.Login(ctx, "r4", "gvcn01", "temporary-pass-1", "127.0.0.1:1")
	if err != nil {
		t.Fatal(err)
	}
	actor, err := authService.Authenticate(ctx, token)
	if err != nil || !actor.MustChangePassword || actor.FullScope() || !actor.Can(auth.PermWarningReview) {
		t.Fatalf("actor = %+v %v", actor, err)
	}
	if err = authService.ChangePassword(ctx, "r5", actor, "temporary-pass-1", "temporary-pass-1"); !errors.Is(err, auth.ErrPasswordInvalid) {
		t.Fatalf("same password: %v", err)
	}
	if err = authService.ChangePassword(ctx, "r5", actor, "wrong-current-pass", "advisor-password-2"); !errors.Is(err, auth.ErrInvalidCredentials) {
		t.Fatalf("wrong current password: %v", err)
	}
	if err = authService.ChangePassword(ctx, "r5", actor, "temporary-pass-1", "advisor-password-2"); err != nil {
		t.Fatal(err)
	}
	if actor, err = authService.Authenticate(ctx, token); err != nil || actor.MustChangePassword {
		t.Fatalf("after change = %+v %v", actor, err)
	}

	// Role changes apply to the open session; disabling ends it and blocks login.
	if _, err = s.UpdateAccount(ctx, created.ID, AccountUpdate{Roles: []string{"ADVISOR", "SPECIALIST"}}, "r6", admin); err != nil {
		t.Fatal(err)
	}
	if actor, err = authService.Authenticate(ctx, token); err != nil || !actor.FullScope() || !actor.Can(auth.PermCatalogWrite) {
		t.Fatalf("after role change = %+v %v", actor, err)
	}
	inactive := false
	if _, err = s.UpdateAccount(ctx, created.ID, AccountUpdate{IsActive: &inactive}, "r7", admin); err != nil {
		t.Fatal(err)
	}
	if _, err = authService.Authenticate(ctx, token); !errors.Is(err, auth.ErrSessionInvalid) {
		t.Fatalf("disabled session: %v", err)
	}
	if _, _, err = authService.Login(ctx, "r8", "gvcn01", "advisor-password-2", "127.0.0.1:2"); !errors.Is(err, auth.ErrInvalidCredentials) {
		t.Fatalf("disabled login: %v", err)
	}
	if _, _, err = authService.LoginWithGoogle(ctx, "r8", email); !errors.Is(err, auth.ErrAccountNotProvisioned) {
		t.Fatalf("disabled google login: %v", err)
	}

	// The last active administrator cannot be removed, and nobody disables themselves.
	if _, err = s.UpdateAccount(ctx, admin, AccountUpdate{IsActive: &inactive}, "r9", admin); !errors.Is(err, ErrInvalid) {
		t.Fatalf("self disable: %v", err)
	}
	second, err := s.CreateAccount(ctx, AccountInput{Username: "admin2", FullName: "Quản trị 2", Roles: []string{"ADMIN"}, Password: "temporary-pass-1"}, "r10", admin)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.UpdateAccount(ctx, admin, AccountUpdate{Roles: []string{"FACULTY_BOARD"}}, "r11", second.ID); !errors.Is(err, ErrInvalid) {
		t.Fatalf("bootstrap admin loses the role: %v", err)
	}
	if _, err = s.UpdateAccount(ctx, second.ID, AccountUpdate{Roles: []string{"FACULTY_BOARD"}}, "r12", admin); err != nil {
		t.Fatalf("demote a second admin: %v", err)
	}

	history, err := s.AccountHistory(ctx, created.ID)
	if err != nil || len(history) != 5 {
		t.Fatalf("history = %d %v", len(history), err)
	}

	// Reset password: temporary again and every session ends.
	reactivate := true
	if _, err = s.UpdateAccount(ctx, created.ID, AccountUpdate{IsActive: &reactivate}, "r13", admin); err != nil {
		t.Fatal(err)
	}
	token, _, err = authService.Login(ctx, "r14", "gvcn01", "advisor-password-2", "127.0.0.1:3")
	if err != nil {
		t.Fatal(err)
	}
	if err = s.ResetPassword(ctx, created.ID, "temporary-pass-3", "r15", admin); err != nil {
		t.Fatal(err)
	}
	if _, err = authService.Authenticate(ctx, token); !errors.Is(err, auth.ErrSessionInvalid) {
		t.Fatalf("session after reset: %v", err)
	}
}

func TestAdvisorAssignments(t *testing.T) {
	ctx := context.Background()
	pool := accessTestPool(t)
	s := NewService(pool)
	const admin int16 = 1
	var classID, year1, year2 int64
	if err := pool.QueryRow(ctx, "SELECT id FROM student_classes WHERE code = 'CTK49A'").Scan(&classID); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, "SELECT (SELECT id FROM academic_years WHERE code = '2025-2026'), (SELECT id FROM academic_years WHERE code = '2026-2027')").Scan(&year1, &year2); err != nil {
		t.Fatal(err)
	}
	advisor, err := s.CreateAccount(ctx, AccountInput{Username: "gv1", FullName: "GV 1", Roles: []string{"ADVISOR"}, Password: "temporary-pass-1"}, "r1", admin)
	if err != nil {
		t.Fatal(err)
	}
	second, err := s.CreateAccount(ctx, AccountInput{Username: "gv2", FullName: "GV 2", Roles: []string{"ADVISOR"}, Password: "temporary-pass-1"}, "r2", admin)
	if err != nil {
		t.Fatal(err)
	}
	board, err := s.CreateAccount(ctx, AccountInput{Username: "bcn", FullName: "BCN", Roles: []string{"FACULTY_BOARD"}, Password: "temporary-pass-1"}, "r3", admin)
	if err != nil {
		t.Fatal(err)
	}

	rows, err := s.CreateAssignments(ctx, AssignmentInput{AcademicYearID: year1, StudentClassID: classID, AccountIDs: []int16{advisor.ID, second.ID}}, "r4", admin)
	if err != nil || len(rows) != 2 {
		t.Fatalf("assign two advisors = %v %v", rows, err)
	}
	if _, err = s.CreateAssignments(ctx, AssignmentInput{AcademicYearID: year1, StudentClassID: classID, AccountIDs: []int16{advisor.ID}}, "r5", admin); !errors.Is(err, ErrConflict) {
		t.Fatalf("duplicate assignment: %v", err)
	}
	if _, err = s.CreateAssignments(ctx, AssignmentInput{AcademicYearID: year1, StudentClassID: classID, AccountIDs: []int16{board.ID}}, "r6", admin); !errors.Is(err, ErrInvalid) {
		t.Fatalf("assign a non-advisor: %v", err)
	}

	// Copying skips advisors who lost the role and pairs that already exist.
	if _, err = s.UpdateAccount(ctx, second.ID, AccountUpdate{Roles: []string{"FACULTY_BOARD"}}, "r7", admin); err != nil {
		t.Fatal(err)
	}
	copied, err := s.CopyAssignments(ctx, CopyInput{FromAcademicYearID: year1, ToAcademicYearID: year2}, "r8", admin)
	if err != nil || copied.Copied != 1 {
		t.Fatalf("copy = %+v %v", copied, err)
	}
	if copied, err = s.CopyAssignments(ctx, CopyInput{FromAcademicYearID: year1, ToAcademicYearID: year2}, "r9", admin); err != nil || copied.Copied != 0 {
		t.Fatalf("copy again = %+v %v", copied, err)
	}
	list, err := s.ListAssignments(ctx, AssignmentFilter{AccountID: advisor.ID})
	if err != nil || len(list) != 2 {
		t.Fatalf("advisor assignments = %v %v", list, err)
	}
	if err = s.DeleteAssignment(ctx, list[0].ID, "r10", admin); err != nil {
		t.Fatal(err)
	}
	if list, err = s.ListAssignments(ctx, AssignmentFilter{AcademicYearID: year2}); err != nil || len(list) != 0 {
		t.Fatalf("after delete = %v %v", list, err)
	}
}
