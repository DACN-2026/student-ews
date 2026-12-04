import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { recordAudit } from "@/lib/services/audit";
import { safeExportStem, workbookBuffer } from "@/lib/services/export";
import { stuckExportTable } from "@/lib/services/progress-stuck-courses";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { loadStuckCourses } from "../scope";

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePermission("student.export", request);
    if (!auth.authorized) return auth.response;
    const { searchParams } = new URL(request.url);
    const result = await loadStuckCourses(auth.actor, searchParams);
    const termLabel = result.termLabel ?? "Tính đến hôm nay";
    const table = stuckExportTable(termLabel, searchParams.get("scopeLabel")?.slice(0, 80) || "Mọi khóa trong phạm vi được xem", result.rows);
    const body = await workbookBuffer(table);
    await recordAudit(request, {
      action: "progress_stuck.export",
      resourceType: "academic_term",
      resourceId: result.termId,
      details: { rowCount: [table, ...(table.extraSheets ?? [])].reduce((sum, sheet) => sum + sheet.rows.length, 0) },
    });
    return new Response(new Uint8Array(body), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${safeExportStem(`mon_dang_ket_${termLabel}`)}.xlsx"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return apiErrorResponse(error, "Không thể xuất danh sách môn đang kẹt.");
  }
}
