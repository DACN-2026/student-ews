import { NextRequest } from "next/server";
import { StudentsService } from "@/lib/services/students";
import { errorResponse, jsonResponse } from "@/lib/utils/api-response";
import { workbookBuffer } from "@/lib/services/export";
import { requirePermission } from "@/lib/auth/authorize";
import { studentScopeWhere } from "@/lib/auth/data-scope";
import { parseStudentFilter } from "@/lib/services/student-filters";
import { hasPermission } from "@/lib/auth/types";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { vietnamDate } from "@/lib/utils/local-date";

export async function GET(req: NextRequest) {
  try {
    const auth = await requirePermission("student.export", req);
    if (!auth.authorized) return auth.response;
    const format = req.nextUrl.searchParams.get("format") || "json";
    if (format !== "json" && format !== "xlsx") return errorResponse("Định dạng xuất chỉ nhận json hoặc xlsx.", "INVALID_FORMAT", 400);
    const scope = await studentScopeWhere(auth.actor);
    const filter = parseStudentFilter(req.nextUrl.searchParams, auth.actor);
    const includeWarnings = hasPermission(auth.actor, "academic_warning.read");
    if (format === "json") return jsonResponse(await StudentsService.exportAll(scope, filter, includeWarnings));
    const body = await workbookBuffer(await StudentsService.exportTable(scope, filter, includeWarnings));
    const fileName = `danh_sach_sinh_vien_${vietnamDate()}.xlsx`;
    return new Response(new Uint8Array(body), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${fileName}"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (err) {
    return apiErrorResponse(err, "Không thể xuất danh sách sinh viên.");
  }
}
