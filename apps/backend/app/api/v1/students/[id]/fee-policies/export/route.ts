import { NextRequest } from "next/server";
import { FeePoliciesService } from "@/lib/services/fee-policies";
import { feePolicyExportTable, studentRecordResponse, studentRecordSubject } from "@/lib/services/student-record-export";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { errorResponse } from "@/lib/utils/api-response";
import { requireStudentPermission } from "@/lib/auth/data-scope";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const auth = await requireStudentPermission(req, id, "fee_policy.export");
    if (!auth.authorized) return auth.response;
    const student = await studentRecordSubject(id);
    if (!student) return errorResponse("Không tìm thấy sinh viên.", "NOT_FOUND", 404);
    return await studentRecordResponse(req, {
      action: "student_fee_policy.export",
      stem: "mien_giam_hoc_phi",
      student,
      table: feePolicyExportTable(student, await FeePoliciesService.list(id)),
    });
  } catch (error) {
    return apiErrorResponse(error, "Không thể xuất chính sách miễn giảm học phí.");
  }
}
