import { createContext, useContext } from "react";
import type { AdminSession, Permission } from "../../shared/api/client";

export const adminSessionQueryKey = ["auth", "me"] as const;

export const SessionContext = createContext<AdminSession | null>(null);

export function useSession(): AdminSession | null {
  return useContext(SessionContext);
}

export function hasPermission(session: AdminSession | null, permission: Permission | null): boolean {
  return session === null || permission === null || session.permissions.includes(permission);
}

// Hides actions the signed-in role cannot perform; the API enforces the same matrix. Without a
// session (isolated renders) every action stays visible.
export function useCan(permission: Permission): boolean {
  return hasPermission(useSession(), permission);
}
