import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { listBlocking } from "@/lib/services/graduation-blocking";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { jsonResponse } from "@/lib/utils/api-response";
import { thesisFilters } from "../thesis/filters";

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePermission("graduation.read", request);
    if (!auth.authorized) return auth.response;
    const { filters, response } = thesisFilters(new URL(request.url).searchParams);
    if (!filters) return response;
    return jsonResponse(await listBlocking(auth.actor, { termId: filters.termId, classId: filters.classId }));
  } catch (error) {
    return apiErrorResponse(error, "Không thể tải danh sách môn còn vướng.");
  }
}
