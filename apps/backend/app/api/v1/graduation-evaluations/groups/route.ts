import { NextRequest } from "next/server";
import { GraduationEvaluationsService } from "@/lib/services/graduation-evaluations";
import { progressScopeFilter } from "@/lib/auth/data-scope";
import { requirePermission } from "@/lib/auth/authorize";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { errorResponse, jsonResponse } from "@/lib/utils/api-response";
import { isUUID } from "@/lib/utils/is-uuid";

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePermission("graduation.evaluate", request);
    if (!auth.authorized) return auth.response;
    const academicTermId = new URL(request.url).searchParams.get("assessmentAcademicTermId") || "";
    if (!isUUID(academicTermId)) return errorResponse("assessmentAcademicTermId is required", "INVALID_REQUEST", 400);
    const allowed = await progressScopeFilter(auth.actor);
    const groups = await GraduationEvaluationsService.listGroups(academicTermId);
    return jsonResponse({ items: groups.filter((group) => allowed({ ...group, academicTermId })) });
  } catch (error) {
    return apiErrorResponse(error, "Failed to list graduation evaluation groups");
  }
}
