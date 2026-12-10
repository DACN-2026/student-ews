import type { AdminSession } from "../../shared/api/client";

// A signed-in account that is not the administrator, for tests of what it must not see.
export const nonAdminSession: AdminSession = {
  id: 2, username: "u", full_name: "U", roles: ["ADVISOR"], permissions: [], full_scope: false, must_change_password: false, expires_at: "2099-01-01T00:00:00Z",
};
