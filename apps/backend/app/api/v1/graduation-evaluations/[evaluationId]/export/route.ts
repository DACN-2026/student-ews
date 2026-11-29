import { NextRequest } from "next/server";
import { GraduationEvaluationsService } from "@/lib/services/graduation-evaluations";
import { graduationEvaluationClassScope, requireGraduationEvaluationPermission } from "@/lib/auth/data-scope";
import { reportPdfBuffer, safeExportStem, workbookBuffer } from "@/lib/services/export";
import { graduationExportName, graduationExportTable } from "@/lib/services/graduation-export";
import { listStudentsWithRank, loadStandingTerms } from "@/lib/services/graduation-standing";
import { recordAudit } from "@/lib/services/audit";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { errorResponse } from "@/lib/utils/api-response";

export async function GET(request: NextRequest, { params }: { params: Promise<{ evaluationId: string }> }) {
  try {
    const { evaluationId } = await params;
    const auth = await requireGraduationEvaluationPermission(request, evaluationId, "graduation.export");
    if (!auth.authorized) return auth.response;
    const format = new URL(request.url).searchParams.get("format") || "xlsx";
    if (format !== "xlsx" && format !== "pdf") {
      return errorResponse("Định dạng tệp chỉ nhận xlsx hoặc pdf.", "INVALID_FILTER", 400);
    }
    const [evaluation, students] = await Promise.all([
      GraduationEvaluationsService.getEvaluation(evaluationId, auth.actor),
      listStudentsWithRank(
        evaluationId,
        {},
        1,
        10_000,
        await graduationEvaluationClassScope(auth.actor, evaluationId),
      ),
    ]);
    if (!evaluation) return errorResponse("Không tìm thấy đợt đánh giá tốt nghiệp.", "NOT_FOUND", 404);
    const termLabel = (await loadStandingTerms(evaluation.assessmentAcademicTermId)).labels.get(evaluation.assessmentAcademicTermId);
    const table = graduationExportTable(evaluation, students.items, { showRank: students.showRank, termLabel });
    const body = format === "xlsx" ? await workbookBuffer(table) : await reportPdfBuffer(table);
    const fileName = `${safeExportStem(graduationExportName(evaluation, termLabel))}.${format}`;
    await recordAudit(request, {
      action: "graduation_evaluation.export",
      resourceType: "graduation_evaluation",
      resourceId: evaluationId,
      details: { format, rowCount: students.items.length },
    });
    return new Response(new Uint8Array(body), {
      headers: {
        "content-type": format === "xlsx"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : "application/pdf",
        "content-disposition": `attachment; filename="${fileName}"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return apiErrorResponse(error, "Không thể xuất tệp xét tốt nghiệp.");
  }
}
