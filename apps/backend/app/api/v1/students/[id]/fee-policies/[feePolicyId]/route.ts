import { NextRequest } from "next/server";
import { FeePoliciesService } from "@/lib/services/fee-policies";
import { jsonResponse, errorResponse } from "@/lib/utils/api-response";
import { requireStudentPermission } from "@/lib/auth/data-scope";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; feePolicyId: string }> }
) {
  try {
    const { id, feePolicyId } = await params;
    const auth = await requireStudentPermission(req, id, "fee_policy.read");
    if (!auth.authorized) return auth.response;
    const item = await FeePoliciesService.getById(feePolicyId, id);
    if (!item) return errorResponse("Không tìm thấy chính sách học phí.", "NOT_FOUND", 404);
    return jsonResponse(item);
  } catch (err) {
    console.error("Get fee policy error:", err);
    return errorResponse("Internal server error", "INTERNAL_ERROR", 500);
  }
}
