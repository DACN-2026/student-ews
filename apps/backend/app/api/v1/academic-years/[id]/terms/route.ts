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
    const terms = await TrainingProgramsService.listTerms(id);
    return jsonResponse({ items: terms, total: terms.length });
  } catch (err) {
    console.error("List terms error:", err);
    return errorResponse("Internal server error", "INTERNAL_ERROR", 500);
  }
}
