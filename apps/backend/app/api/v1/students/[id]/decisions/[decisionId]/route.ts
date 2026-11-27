import { NextRequest } from "next/server";
import { DecisionsService } from "@/lib/services/decisions";
import { jsonResponse, errorResponse } from "@/lib/utils/api-response";
import { requireStudentPermission } from "@/lib/auth/data-scope";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; decisionId: string }> }
) {
  try {
    const { id, decisionId } = await params;
    const auth = await requireStudentPermission(req, id, "decision.read");
    if (!auth.authorized) return auth.response;
    const item = await DecisionsService.getById(decisionId, id);
    if (!item) return errorResponse("Không tìm thấy quyết định.", "NOT_FOUND", 404);
    return jsonResponse(item);
  } catch (err) {
    console.error("Get decision error:", err);
    return errorResponse("Internal server error", "INTERNAL_ERROR", 500);
  }
}
