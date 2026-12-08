import { NextRequest } from "next/server";
import { requireStudentPermission } from "@/lib/auth/data-scope";
import { prisma } from "@/lib/prisma";
import { studentIdWhere } from "@/lib/utils/is-uuid";
import { loadStudentWarningSequence } from "@/lib/services/student-warning-sequence";
import { apiErrorResponse, ApiError } from "@/lib/utils/api-error";
import { jsonResponse } from "@/lib/utils/api-response";

export async function GET(request: NextRequest, { params }: { params: Promise<{ studentId: string }> }) {
  try {
    const { studentId } = await params;
    const auth = await requireStudentPermission(request, studentId, "academic_warning.read");
    if (!auth.authorized) return auth.response;
    const student = await prisma.student.findFirst({ where: { ...studentIdWhere(studentId), deletedAt: null }, select: { id: true } });
    if (!student) throw new ApiError("Không tìm thấy sinh viên.", "NOT_FOUND", 404);
    return jsonResponse(await loadStudentWarningSequence(student.id));
  } catch (error) { return apiErrorResponse(error, "Không thể tải chuỗi cảnh báo."); }
}
