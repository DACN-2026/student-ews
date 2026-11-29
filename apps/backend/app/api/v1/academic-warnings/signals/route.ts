import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { canViewStudentPhones, loadStudentPhones } from "@/lib/services/student-contact";
import { listSignals, parseSignalFilters } from "@/lib/services/term-signals";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { jsonResponse, parsePagination } from "@/lib/utils/api-response";

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePermission("academic_warning.read", request);
    if (!auth.authorized) return auth.response;
    const { searchParams } = request.nextUrl;
    const filters = parseSignalFilters(searchParams);
    const { page, pageSize } = parsePagination(searchParams, 100);
    const list = await listSignals(auth.actor, filters, page, pageSize);
    const phones = await loadStudentPhones(auth.actor, list.items);
    return jsonResponse({ ...list, canViewPhone: canViewStudentPhones(auth.actor),
      items: list.items.map(item => phones.has(item.studentId) ? { ...item, phone: phones.get(item.studentId) } : item) });
  } catch (error) { return apiErrorResponse(error, "Không thể tải tín hiệu cần chú ý."); }
}
