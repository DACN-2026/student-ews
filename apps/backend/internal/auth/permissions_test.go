package auth

import (
	"context"
	"slices"
	"testing"
)

// The matrix must match docs/specs/13-SPEC-Access-Control-Permission-Matrix.md §2.1.
func TestRolePermissionMatrix(t *testing.T) {
	want := map[Permission][]Role{
		PermCatalogWrite:         {RoleAdmin, RoleSpecialist},
		PermCurriculumWrite:      {RoleAdmin, RoleSpecialist},
		PermStudentsImport:       {RoleAdmin, RoleSpecialist, RoleStudentAffairs},
		PermStudentContactsWrite: {RoleAdmin, RoleSpecialist, RoleStudentAffairs, RoleAdvisor},
		PermStudentNotesWrite:    {RoleAdmin, RoleFacultyBoard, RoleSpecialist, RoleStudentAffairs, RoleAdvisor},
		PermDecisionsImport:      {RoleAdmin, RoleSpecialist, RoleStudentAffairs},
		PermTuitionImport:        {RoleAdmin, RoleStudentAffairs},
		PermConductImport:        {RoleAdmin, RoleStudentAffairs},
		PermActivitiesImport:     {RoleAdmin, RoleStudentAffairs},
		PermRegistrationsImport:  {RoleAdmin, RoleSpecialist},
		PermScoresImport:         {RoleAdmin, RoleSpecialist},
		PermWarningCriteriaWrite: {RoleAdmin, RoleSpecialist},
		PermWarningRun:           {RoleAdmin, RoleSpecialist, RoleStudentAffairs},
		PermWarningReview:        {RoleAdmin, RoleSpecialist, RoleStudentAffairs, RoleAdvisor},
		PermProgressRun:          {RoleAdmin, RoleSpecialist, RoleStudentAffairs},
		PermAccountsManage:       {RoleAdmin},
	}
	if len(want) != len(Permissions) {
		t.Fatalf("matrix covers %d permissions, want %d", len(want), len(Permissions))
	}
	for permission, roles := range want {
		for _, role := range Roles {
			if got := (Actor{Roles: []Role{role}}).Can(permission); got != slices.Contains(roles, role) {
				t.Errorf("%s can %s = %v", role, permission, got)
			}
		}
	}
}

func TestScope(t *testing.T) {
	cases := []struct {
		roles []Role
		full  bool
	}{
		{[]Role{RoleAdvisor}, false},
		{nil, false},
		{[]Role{RoleFacultyBoard}, true},
		{[]Role{RoleAdvisor, RoleStudentAffairs}, true},
	}
	for _, c := range cases {
		actor := Actor{AdminID: 7, Roles: c.roles}
		scope := ScopeAccountID(WithActor(context.Background(), actor))
		if actor.FullScope() != c.full || scope.Valid == c.full || (scope.Valid && scope.Int16 != 7) {
			t.Errorf("roles %v: full=%v scope=%+v", c.roles, actor.FullScope(), scope)
		}
	}
	if ScopeAccountID(context.Background()).Valid {
		t.Error("calls without an actor are unscoped")
	}
	multi := Actor{Roles: []Role{RoleAdvisor, RoleSpecialist}}
	if !multi.Can(PermCatalogWrite) || !multi.Can(PermWarningReview) || multi.Can(PermTuitionImport) {
		t.Error("permissions of several roles are their union")
	}
}
