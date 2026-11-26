import { parseStudentFilter } from "@/lib/services/student-filters";
import { NextRequest } from "next/server";
import { StudentsService } from "@/lib/services/students";
import { jsonResponse, parsePagination } from "@/lib/utils/api-response";
import { requirePermission } from "@/lib/auth/authorize";
import { studentScopeWhere } from "@/lib/auth/data-scope";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { hasPermission } from "@/lib/auth/types";

export async function GET(req: NextRequest) {
  try {
    const auth = await requirePermission("student.read", req);
    if (!auth.authorized) return auth.response;
    const { searchParams } = new URL(req.url);
    const { page, pageSize } = parsePagination(searchParams);
    const canReadWarnings = hasPermission(auth.actor, "academic_warning.read");
    const filter = parseStudentFilter(searchParams, auth.actor);

    const result = await StudentsService.list(
      filter,
      page,
      pageSize,
      await studentScopeWhere(auth.actor),
      canReadWarnings,
    );
    return jsonResponse(result);
  } catch (err) {
    return apiErrorResponse(err, "Không thể tải danh sách sinh viên.");
  }
}
