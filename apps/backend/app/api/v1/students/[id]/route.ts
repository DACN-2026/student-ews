import { NextRequest } from "next/server";
import { StudentsService } from "@/lib/services/students";
import { jsonResponse, errorResponse } from "@/lib/utils/api-response";
import { requireStudentPermission } from "@/lib/auth/data-scope";
import { hasPermission } from "@/lib/auth/types";
import { loadAwaitingTransferCredits } from "@/lib/services/transfer-credit";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const auth = await requireStudentPermission(req, id, "student.read");
    if (!auth.authorized) return auth.response;
    const student = await StudentsService.getById(id);
    if (!student) {
      return errorResponse("Không tìm thấy sinh viên.", "NOT_FOUND", 404);
    }
    const { cumulative, termSummaries, ...profile } = student;
    if (!hasPermission(auth.actor, "grade.read")) return jsonResponse(profile);
    const awaitingTransferCredit = hasPermission(auth.actor, "decision.read")
      ? (await loadAwaitingTransferCredits([student.id])).get(student.id) ?? null : null;
    return jsonResponse({ ...profile, cumulative, termSummaries, awaitingTransferCredit });
  } catch (err) {
    console.error("Get student error:", err);
    return errorResponse("Internal server error", "INTERNAL_ERROR", 500);
  }
}
