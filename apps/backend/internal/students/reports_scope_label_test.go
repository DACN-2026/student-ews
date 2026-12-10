package students

import (
	"context"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
)

// An advisor's report covers the assigned classes, so its files never claim the whole faculty.
func TestScopeLabel(t *testing.T) {
	admin := auth.WithActor(context.Background(), auth.Actor{AdminID: 1, Roles: []auth.Role{auth.RoleAdmin}})
	advisor := auth.WithActor(context.Background(), auth.Actor{AdminID: 2, Roles: []auth.Role{auth.RoleAdvisor}})
	for _, test := range []struct {
		ctx   context.Context
		scope StatisticsScope
		want  string
	}{
		{admin, StatisticsScope{}, "Toàn Khoa"},
		{advisor, StatisticsScope{}, "Lớp được phân công"},
		{advisor, StatisticsScope{CohortCode: "K45"}, "Khóa K45 · Lớp được phân công"},
		{advisor, StatisticsScope{ClassCode: "CTK45A"}, "Lớp CTK45A"},
	} {
		if got := scopeLabel(test.ctx, test.scope); got != test.want {
			t.Errorf("scopeLabel(%+v) = %q, want %q", test.scope, got, test.want)
		}
	}
}
