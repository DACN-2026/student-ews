import { requireApiPermission } from "@/lib/auth/authorize";
import { NextRequest } from "next/server";
import { TrainingProgramsService } from "@/lib/services/training-programs";
import { jsonResponse, errorResponse } from "@/lib/utils/api-response";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const access = await requireApiPermission(req);
    if (!access.authorized) return access.response;
    const { id } = await params;
    const program = await TrainingProgramsService.getProgramById(id);
    if (!program) return errorResponse("Không tìm thấy chương trình đào tạo.", "NOT_FOUND", 404);
    return jsonResponse(program);
  } catch (err) {
    console.error("Get training program error:", err);
    return errorResponse("Internal server error", "INTERNAL_ERROR", 500);
  }
}
