import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { recordAudit } from "@/lib/services/audit";
import { reportPdfBuffer, safeExportStem, workbookBuffer } from "@/lib/services/export";
import { listThesisCandidates, thesisExportTable } from "@/lib/services/thesis-eligibility";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { errorResponse } from "@/lib/utils/api-response";
import { thesisFilters } from "../filters";

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePermission("graduation.export", request);
    if (!auth.authorized) return auth.response;
    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format") || "xlsx";
    if (format !== "xlsx" && format !== "pdf") {
      return errorResponse("Định dạng tệp chỉ nhận xlsx hoặc pdf.", "INVALID_FILTER", 400);
    }
    const { filters, response } = thesisFilters(searchParams);
    if (!filters) return response;
    const result = await listThesisCandidates(auth.actor, filters, 1, 10_000);
    if (!result.hasRuns || !result.termLabel) return errorResponse("Chưa có đợt xét tốt nghiệp ở học kỳ này.", "NOT_FOUND", 404);
    const table = thesisExportTable(result.termLabel, result.items, result.counts);
    const body = format === "xlsx" ? await workbookBuffer(table) : await reportPdfBuffer(table);
    const fileName = `${safeExportStem(`xet_lam_do_an_${result.termLabel}`)}.${format}`;
    await recordAudit(request, {
      action: "graduation_thesis.export",
      resourceType: "academic_term",
      resourceId: result.termId!,
      details: { format, rowCount: result.items.length },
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
    return apiErrorResponse(error, "Không thể xuất danh sách xét làm đồ án.");
  }
}
