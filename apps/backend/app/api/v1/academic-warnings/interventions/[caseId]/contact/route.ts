import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { InterventionCasesService } from "@/lib/services/intervention-cases";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { errorResponse, jsonResponse } from "@/lib/utils/api-response";
import { isUUID } from "@/lib/utils/is-uuid";

interface Params {
  params: Promise<{ caseId: string }>;
}

async function setContacted(req: NextRequest, { params }: Params, contacted: boolean) {
  try {
    const auth = await requirePermission("academic_warning.action.update", req);
    if (!auth.authorized) return auth.response;
    const { caseId } = await params;
    if (!isUUID(caseId)) return errorResponse("Mã hồ sơ can thiệp không hợp lệ.", "INVALID_ID", 400);
    return jsonResponse(await InterventionCasesService.setContacted(caseId, contacted, auth.actor));
  } catch (error) {
    return apiErrorResponse(error, "Failed to record the contact");
  }
}

/** The advisor has contacted the student. */
export const POST = (req: NextRequest, context: Params) => setContacted(req, context, true);
/** Takes the mark back. */
export const DELETE = (req: NextRequest, context: Params) => setContacted(req, context, false);
