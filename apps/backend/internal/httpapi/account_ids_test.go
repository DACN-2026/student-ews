package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/DalatCoder/cntt-academic-360/apps/backend/internal/auth"
)

// Which account wrote or imported a record is part of the system log, for the administrator only.
func TestAccountIDsOnlyForLogReaders(t *testing.T) {
	body := map[string]any{
		"items":    []any{map[string]any{"id": int64(9007199254740993), "imported_by": 1}},
		"snapshot": json.RawMessage(`{"mappings":[{"item_index":2,"admin_id":1}]}`),
	}
	response := func(role auth.Role) string {
		recorder := httptest.NewRecorder()
		writeJSON(forActor(recorder, auth.Actor{AdminID: 2, Roles: []auth.Role{role}}), http.StatusOK, body)
		return recorder.Body.String()
	}
	for _, role := range []auth.Role{auth.RoleFacultyBoard, auth.RoleSpecialist, auth.RoleStudentAffairs, auth.RoleAdvisor} {
		got := response(role)
		if strings.Contains(got, "imported_by") || strings.Contains(got, "admin_id") {
			t.Errorf("%s sees account ids: %s", role, got)
		}
		if !strings.Contains(got, `"item_index":2`) || !strings.Contains(got, `"id":9007199254740993`) {
			t.Errorf("%s lost other fields: %s", role, got)
		}
	}
	if got := response(auth.RoleAdmin); !strings.Contains(got, `"imported_by":1`) || !strings.Contains(got, `"admin_id":1`) {
		t.Errorf("administrator response: %s", got)
	}
}
