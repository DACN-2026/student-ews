import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { GraduationEvaluationsService } from "@/lib/services/graduation-evaluations";
import { requireProgressScopePermission } from "@/lib/auth/data-scope";
import { apiErrorResponse, readJsonBody } from "@/lib/utils/api-error";
import { errorResponse, jsonResponse } from "@/lib/utils/api-response";

export async function POST(request: NextRequest) {
  try {
    const permitted = await requirePermission("graduation.read", request);
    if (!permitted.authorized) return permitted.response;
    const body = await readJsonBody<{
      cohortId?: unknown;
      trainingProgramId?: unknown;
      assessmentAcademicTermId?: unknown;
      specialization?: unknown;
      targetType?: unknown;
    }>(request, 256 * 1024);
    if (
      typeof body.cohortId !== "string" ||
      typeof body.trainingProgramId !== "string" ||
      typeof body.assessmentAcademicTermId !== "string"
    ) {
      return errorResponse("Cần chọn khóa, chương trình đào tạo và học kỳ xét.", "INVALID_REQUEST", 400);
    }
    const auth = await requireProgressScopePermission(request, {
      cohortId: body.cohortId,
      trainingProgramId: body.trainingProgramId,
      academicTermId: body.assessmentAcademicTermId,
    }, "graduation.read");
    if (!auth.authorized) return auth.response;
    return jsonResponse(await GraduationEvaluationsService.preview({
      cohortId: body.cohortId,
      trainingProgramId: body.trainingProgramId,
      assessmentAcademicTermId: body.assessmentAcademicTermId,
      specialization: typeof body.specialization === "string" ? body.specialization : null,
      targetType: typeof body.targetType === "string" ? body.targetType : undefined,
    }));
  } catch (error) {
    return apiErrorResponse(error, "Graduation evaluation preview failed");
  }
}
