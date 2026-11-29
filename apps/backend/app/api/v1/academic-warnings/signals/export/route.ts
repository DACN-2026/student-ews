import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { recordAudit } from "@/lib/services/audit";
import { reportPdfBuffer, safeExportStem, workbookBuffer } from "@/lib/services/export";
import { listSignals, parseSignalFilters, signalExportTable } from "@/lib/services/term-signals";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { errorResponse } from "@/lib/utils/api-response";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePermission("report.export", request);
    if (!auth.authorized) return auth.response;
    const reader = await requirePermission("academic_warning.read", request);
    if (!reader.authorized) return reader.response;
    const { searchParams } = request.nextUrl;
    const format = searchParams.get("format") || "xlsx";
    if (format !== "xlsx" && format !== "pdf") {
      return errorResponse("Định dạng tệp chỉ nhận xlsx hoặc pdf.", "INVALID_FILTER", 400);
    }
    const filters = parseSignalFilters(searchParams);
    const list = await listSignals(auth.actor, filters, 1, 10_000);
    if (!list.term || !list.total) return errorResponse("Không có tín hiệu theo bộ lọc này để xuất.", "NOT_FOUND", 404);
    const table = signalExportTable({ label: list.term.label, dataUpdatedAt: list.dataUpdatedAt }, list.items);
    const body = format === "xlsx" ? await workbookBuffer(table) : await reportPdfBuffer(table);
    const fileName = `${safeExportStem(`tin_hieu_can_chu_y_${list.term.label}`)}.${format}`;
    await recordAudit(request, {
      action: "academic_signals.export",
      resourceType: "academic_term",
      resourceId: list.term.id,
      details: { format, filters, rowCount: list.items.length },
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
    return apiErrorResponse(error, "Không thể xuất danh sách tín hiệu.");
  }
}
