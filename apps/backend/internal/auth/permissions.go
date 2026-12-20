package auth

import (
	"context"
	"slices"

	"github.com/jackc/pgx/v5/pgtype"
)

// Role is one of the fixed roles of SPEC 13 §3.
type Role string

const (
	RoleAdmin          Role = "ADMIN"
	RoleFacultyBoard   Role = "FACULTY_BOARD"
	RoleSpecialist     Role = "SPECIALIST"
	RoleStudentAffairs Role = "STUDENT_AFFAIRS"
	RoleAdvisor        Role = "ADVISOR"
)

// Roles lists every role in display order.
var Roles = []Role{RoleAdmin, RoleFacultyBoard, RoleSpecialist, RoleStudentAffairs, RoleAdvisor}

var roleNames = map[Role]string{
	RoleAdmin:          "Quản trị hệ thống",
	RoleFacultyBoard:   "Ban chủ nhiệm Khoa",
	RoleSpecialist:     "Chuyên viên",
	RoleStudentAffairs: "Trợ lý CTSV",
	RoleAdvisor:        "GVCN",
}

func (r Role) Name() string { return roleNames[r] }

func ValidRole(value string) bool {
	_, ok := roleNames[Role(value)]
	return ok
}

// Permission guards a write operation; reads only need a session (SPEC 13 matrix §2).
type Permission string

const (
	PermCatalogWrite         Permission = "catalog.write"
	PermCurriculumWrite      Permission = "curriculum.write"
	PermStudentsImport       Permission = "students.import"
	PermStudentContactsWrite Permission = "students.contacts.write"
	PermStudentNotesWrite    Permission = "students.notes.write"
	PermDecisionsImport      Permission = "decisions.import"
	PermTuitionImport        Permission = "tuition.import"
	PermConductImport        Permission = "conduct.import"
	PermActivitiesImport     Permission = "activities.import"
	PermRegistrationsImport  Permission = "registrations.import"
	PermScoresImport         Permission = "scores.import"
	PermWarningCriteriaWrite Permission = "warnings.criteria.write"
	PermWarningRun           Permission = "warnings.run"
	PermWarningReview        Permission = "warnings.review"
	PermProgressRun          Permission = "curriculum_progress.run"
	PermAccountsManage       Permission = "accounts.manage"
)

// Permissions lists every permission in matrix order.
var Permissions = []Permission{
	PermCatalogWrite, PermCurriculumWrite, PermStudentsImport, PermStudentContactsWrite, PermStudentNotesWrite,
	PermDecisionsImport, PermTuitionImport, PermConductImport, PermActivitiesImport, PermRegistrationsImport,
	PermScoresImport,
	PermWarningCriteriaWrite, PermWarningRun, PermWarningReview, PermProgressRun, PermAccountsManage,
}

// RolePermissions is the permission matrix of docs/specs/13-SPEC-Access-Control-Permission-Matrix.md §2.1.
var RolePermissions = map[Role][]Permission{
	RoleAdmin:        Permissions,
	RoleFacultyBoard: {PermStudentNotesWrite},
	RoleSpecialist: {
		PermCatalogWrite, PermCurriculumWrite, PermStudentsImport, PermStudentContactsWrite, PermStudentNotesWrite,
		PermDecisionsImport, PermRegistrationsImport, PermScoresImport, PermWarningCriteriaWrite, PermWarningRun, PermWarningReview, PermProgressRun,
	},
	RoleStudentAffairs: {
		PermStudentsImport, PermStudentContactsWrite, PermStudentNotesWrite, PermDecisionsImport, PermTuitionImport,
		PermConductImport, PermActivitiesImport, PermWarningRun, PermWarningReview, PermProgressRun,
	},
	RoleAdvisor: {PermStudentContactsWrite, PermStudentNotesWrite, PermWarningReview},
}

func (a Actor) Can(permission Permission) bool {
	for _, role := range a.Roles {
		if slices.Contains(RolePermissions[role], permission) {
			return true
		}
	}
	return false
}

// PermissionList returns the actor's permissions in matrix order.
func (a Actor) PermissionList() []Permission {
	result := []Permission{}
	for _, permission := range Permissions {
		if a.Can(permission) {
			result = append(result, permission)
		}
	}
	return result
}

// FullScope reports whether the actor sees the whole faculty: any role other than advisor does.
func (a Actor) FullScope() bool {
	for _, role := range a.Roles {
		if role != RoleAdvisor {
			return true
		}
	}
	return false
}

// ScopeAccountID is the account whose advisor assignments limit the student data of the
// request, or NULL for the whole faculty. Calls without an actor (jobs, tests) are unscoped.
func ScopeAccountID(ctx context.Context) pgtype.Int2 {
	actor, ok := ActorFromContext(ctx)
	if !ok || actor.FullScope() {
		return pgtype.Int2{}
	}
	return pgtype.Int2{Int16: actor.AdminID, Valid: true}
}
