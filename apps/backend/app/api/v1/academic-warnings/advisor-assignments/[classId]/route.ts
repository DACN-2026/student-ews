import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { recordAudit } from "@/lib/services/audit";
import { setClassAdvisor } from "@/lib/services/advisor-assignment";
import { apiErrorResponse, readJsonObject } from "@/lib/utils/api-error";
import { errorResponse, jsonResponse } from "@/lib/utils/api-response";
import { isUUID } from "@/lib/utils/is-uuid";

interface Params {
  params: Promise<{ classId: string }>;
}

/** Makes one account the advisor of the class (userId), or leaves it without one (userId null). */
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const auth = await requirePermission("academic_warning.case.assign", req);
    if (!auth.authorized) return auth.response;
    const { classId } = await params;
    if (!isUUID(classId)) return errorResponse("Mã lớp không hợp lệ.", "INVALID_ID", 400);
    const body = await readJsonObject<{ userId?: string | null; academicTermId?: string }>(req);
    if (body.userId !== null && (typeof body.userId !== "string" || !isUUID(body.userId))) {
      return errorResponse("Cần chọn tài khoản cố vấn, hoặc null để bỏ cố vấn.", "INVALID_REQUEST", 400);
    }
    if (!body.academicTermId || !isUUID(body.academicTermId)) return errorResponse("Cần chọn học kỳ.", "INVALID_REQUEST", 400);
    const result = await setClassAdvisor(auth.actor, { classId, userId: body.userId, academicTermId: body.academicTermId });
    await recordAudit(req, {
      action: body.userId ? "advisor_assignment.set" : "advisor_assignment.clear",
      resourceType: "ClassAdvisorAssignment",
      details: { classId, userId: body.userId, academicTermId: body.academicTermId, revoked: result.revoked },
    });
    return jsonResponse(result);
  } catch (error) {
    return apiErrorResponse(error, "Failed to set the class advisor");
  }
}
