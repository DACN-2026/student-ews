import { NextRequest } from "next/server";
import { requireStudentPermission } from "@/lib/auth/data-scope";
import { prisma } from "@/lib/prisma";
import { loadStudentPhones } from "@/lib/services/student-contact";
import { computeTermSignals, signalStudentWhere } from "@/lib/services/term-signals";
import { studentIdWhere } from "@/lib/utils/is-uuid";
import { apiErrorResponse, ApiError } from "@/lib/utils/api-error";
import { jsonResponse } from "@/lib/utils/api-response";

export async function GET(request: NextRequest, { params }: { params: Promise<{ studentId: string }> }) {
  try {
    const { studentId } = await params;
    const auth = await requireStudentPermission(request, studentId, "academic_warning.read");
    if (!auth.authorized) return auth.response;
    const student = await prisma.student.findFirst({ where: { ...studentIdWhere(studentId), deletedAt: null }, select: { id: true } });
    if (!student) throw new ApiError("Không tìm thấy sinh viên.", "NOT_FOUND", 404);
    const watched = Boolean(await prisma.student.findFirst({ where: { AND: [{ id: student.id }, signalStudentWhere()] }, select: { id: true } }));
    const snapshot = await computeTermSignals([student.id]);
    const found = watched ? snapshot.students.get(student.id) : undefined;
    const phone = found ? (await loadStudentPhones(auth.actor, [found])).get(student.id) : undefined;
    return jsonResponse({ term: snapshot.term, dataUpdatedAt: snapshot.dataUpdatedAt, watched,
      level: found?.level ?? null, signals: found?.signals ?? [], forecast: found?.forecast ?? null, ...(phone ? { phone } : {}) });
  } catch (error) { return apiErrorResponse(error, "Không thể tải tín hiệu của sinh viên."); }
}
