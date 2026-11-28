import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { studentScopeWhere } from "@/lib/auth/data-scope";
import { prisma } from "@/lib/prisma";
import { SIGNAL_CODES, SIGNAL_LEVELS, type SignalCode, type SignalLevel } from "@/lib/academic-timeline/term-signals";
import { canViewStudentPhones, loadStudentPhones } from "@/lib/services/student-contact";
import { loadSignalSnapshot, selectSignalPage, signalStudentWhere } from "@/lib/services/term-signals";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { errorResponse, jsonResponse, parsePagination } from "@/lib/utils/api-response";

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePermission("academic_warning.read", request);
    if (!auth.authorized) return auth.response;
    const { searchParams } = request.nextUrl;
    const level = searchParams.get("level") || undefined, code = searchParams.get("code") || undefined;
    if (level && level !== "ALL" && !SIGNAL_LEVELS.includes(level as SignalLevel) || code && code !== "CHAIN" && !SIGNAL_CODES.includes(code as SignalCode)) {
      return errorResponse("Bộ lọc tín hiệu không hợp lệ.", "INVALID_FILTER", 400);
    }
    const { page, pageSize } = parsePagination(searchParams, 100);
    // The snapshot covers the whole School; the actor's scope is applied to every request.
    const [snapshot, scope] = await Promise.all([loadSignalSnapshot(), studentScopeWhere(auth.actor)]);
    const visible = await prisma.student.findMany({ where: { AND: [{ deletedAt: null }, signalStudentWhere(), scope] }, select: { id: true } });
    const selected = selectSignalPage(visible.flatMap(student => snapshot.students.get(student.id) ?? []), {
      level: level as SignalLevel | "ALL" | undefined, code: code as SignalCode | "CHAIN" | undefined,
      classId: searchParams.get("classId") || undefined, search: searchParams.get("search") || undefined, page, pageSize,
    });
    const phones = await loadStudentPhones(auth.actor, selected.items);
    return jsonResponse({ term: snapshot.term, dataUpdatedAt: snapshot.dataUpdatedAt, canViewPhone: canViewStudentPhones(auth.actor), ...selected,
      items: selected.items.map(item => phones.has(item.studentId) ? { ...item, phone: phones.get(item.studentId) } : item) });
  } catch (error) { return apiErrorResponse(error, "Không thể tải tín hiệu cần chú ý."); }
}
