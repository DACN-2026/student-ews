import { NextRequest } from "next/server";
import { GraduationEvaluationsService } from "@/lib/services/graduation-evaluations";
import { requireGraduationEvaluationPermission, requireStudentPermission } from "@/lib/auth/data-scope";
import { studentWithRank } from "@/lib/services/graduation-standing";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { errorResponse, jsonResponse } from "@/lib/utils/api-response";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ evaluationId: string; studentId: string }> },
) {
  try {
    const { evaluationId, studentId } = await params;
    const evaluationAuth = await requireGraduationEvaluationPermission(request, evaluationId, "graduation.read");
    if (!evaluationAuth.authorized) return evaluationAuth.response;
    const studentAuth = await requireStudentPermission(request, studentId, "graduation.read");
    if (!studentAuth.authorized) return studentAuth.response;
    const result = await GraduationEvaluationsService.getStudent(evaluationId, studentId);
    if (!result) return errorResponse("Không tìm thấy kết quả xét của sinh viên.", "NOT_FOUND", 404);
    return jsonResponse(await studentWithRank(evaluationId, result));
  } catch (error) {
    return apiErrorResponse(error, "Failed to load graduation student evaluation");
  }
}
