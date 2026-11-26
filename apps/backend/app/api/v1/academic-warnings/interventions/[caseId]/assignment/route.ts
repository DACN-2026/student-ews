import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { InterventionCasesService } from "@/lib/services/intervention-cases";
import { apiErrorResponse, readJsonBody } from "@/lib/utils/api-error";
import { errorResponse, jsonResponse } from "@/lib/utils/api-response";
import { isUUID } from "@/lib/utils/is-uuid";

interface Params {
  params: Promise<{ caseId: string }>;
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const auth = await requirePermission("academic_warning.case.assign", req);
    if (!auth.authorized) return auth.response;
    const { caseId } = await params;
    if (!isUUID(caseId)) return errorResponse("Mã hồ sơ can thiệp không hợp lệ.", "INVALID_ID", 400);
    const body = await readJsonBody<{ assignedUserId?: string }>(req, 16 * 1024);
    if (typeof body.assignedUserId !== "string" || !isUUID(body.assignedUserId)) {
      return errorResponse("Mã người được phân công không hợp lệ.", "INVALID_ID", 400);
    }
    const updated = await InterventionCasesService.assign(caseId, body.assignedUserId, auth.actor);
    return jsonResponse({ id: updated.id, assignedUserId: updated.assignedUserId, updatedAt: updated.updatedAt });
  } catch (error) {
    return apiErrorResponse(error, "Failed to assign intervention case");
  }
}
