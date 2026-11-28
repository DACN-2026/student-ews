import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { recordAudit } from "@/lib/services/audit";
import { safeExportStem, workbookBuffer } from "@/lib/services/export";
import { blockingExportTable, listBlocking } from "@/lib/services/graduation-blocking";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { errorResponse } from "@/lib/utils/api-response";
import { thesisFilters } from "../../thesis/filters";

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePermission("graduation.export", request);
    if (!auth.authorized) return auth.response;
    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format") || "xlsx";
    if (format !== "xlsx") return errorResponse("Định dạng tệp chỉ nhận xlsx.", "INVALID_FILTER", 400);
    const { filters, response } = thesisFilters(searchParams);
    if (!filters) return response;
    const result = await listBlocking(auth.actor, { termId: filters.termId, classId: filters.classId });
    if (!result.hasFinalCohort || !result.termLabel) {
      return errorResponse("Chưa có khóa năm cuối ở học kỳ này.", "NOT_FOUND", 404);
    }
    const table = blockingExportTable(result.termLabel, result.rows);
    const body = await workbookBuffer(table);
    const fileName = `${safeExportStem(`mon_con_vuong_${result.termLabel}`)}.xlsx`;
    await recordAudit(request, {
      action: "graduation_blocking.export",
      resourceType: "academic_term",
      resourceId: result.termId!,
      details: { format, rowCount: table.rows.length },
    });
    return new Response(new Uint8Array(body), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${fileName}"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return apiErrorResponse(error, "Không thể xuất danh sách môn còn vướng.");
  }
}
