import { NextRequest } from "next/server";
import { DecisionsService } from "@/lib/services/decisions";
import { decisionExportTable, studentRecordResponse, studentRecordSubject } from "@/lib/services/student-record-export";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { errorResponse } from "@/lib/utils/api-response";
import { requireStudentPermission } from "@/lib/auth/data-scope";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const auth = await requireStudentPermission(req, id, "decision.export");
    if (!auth.authorized) return auth.response;
    const student = await studentRecordSubject(id);
    if (!student) return errorResponse("Không tìm thấy sinh viên.", "NOT_FOUND", 404);
    return await studentRecordResponse(req, {
      action: "student_decision.export",
      stem: "quyet_dinh",
      student,
      table: decisionExportTable(student, await DecisionsService.list(id)),
    });
  } catch (error) {
    return apiErrorResponse(error, "Không thể xuất danh sách quyết định.");
  }
}
