import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { InterventionCasesService } from "@/lib/services/intervention-cases";
import { apiErrorResponse, readJsonObject } from "@/lib/utils/api-error";
import { errorResponse, jsonResponse } from "@/lib/utils/api-response";
import { isUUID } from "@/lib/utils/is-uuid";

export async function POST(req: NextRequest) {
  try {
    const auth = await requirePermission("academic_warning.action.update", req);
    if (!auth.authorized) return auth.response;
    const { caseIds } = await readJsonObject<{ caseIds?: unknown }>(req, 16 * 1024);
    if (!Array.isArray(caseIds) || !caseIds.length || caseIds.length > 200
      || !caseIds.every((id): id is string => typeof id === "string" && isUUID(id))) {
      return errorResponse("Cần chọn từ 1 đến 200 hồ sơ can thiệp.", "INVALID_REQUEST", 400);
    }
    return jsonResponse(await InterventionCasesService.closeBackToNormal(caseIds, auth.actor));
  } catch (error) {
    return apiErrorResponse(error, "Không thể đóng các hồ sơ đã chọn.");
  }
}
