import { getActorFromHeaders } from "./get-actor";
import { hasPermission, hasScope, type Actor } from "./types";
import { errorResponse } from "@/lib/utils/api-response";
import { requiredPermission } from "./api-permissions";

/** Evaluate current grants at the handler, never the stale permission claims in a JWT. */
export async function requireApiPermission(request: Request): Promise<AuthResult> {
  const permission = requiredPermission(new URL(request.url).pathname, request.method);
  return permission ? requirePermission(permission, request) : requireAuth(request);
}

export type AuthResult = {
  authorized: true;
  actor: Actor;
} | {
  authorized: false;
  response: Response;
};

export async function requireAuth(request?: Request): Promise<AuthResult> {
  const actor = await getActorFromHeaders(request);
  if (!actor) {
    return {
      authorized: false,
      response: errorResponse("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.", "UNAUTHORIZED", 401),
    };
  }
  return { authorized: true, actor };
}

export async function requirePermission(permission: string | string[], request?: Request): Promise<AuthResult> {
  const auth = await requireAuth(request);
  if (!auth.authorized) return auth;

  if (!hasPermission(auth.actor, permission)) {
    return {
      authorized: false,
      response: errorResponse("Bạn không có quyền thực hiện thao tác này.", "FORBIDDEN", 403),
    };
  }
  return auth;
}

export async function requireScope(scope: string, request?: Request): Promise<AuthResult> {
  const auth = await requireAuth(request);
  if (!auth.authorized) return auth;

  if (!hasScope(auth.actor, scope)) {
    return {
      authorized: false,
      response: errorResponse("Dữ liệu này nằm ngoài phạm vi phụ trách của bạn.", "FORBIDDEN", 403),
    };
  }
  return auth;
}
