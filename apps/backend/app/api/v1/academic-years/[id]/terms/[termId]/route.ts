import { requireApiPermission } from "@/lib/auth/authorize";
import { NextRequest } from "next/server";
import { TrainingProgramsService } from "@/lib/services/training-programs";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { errorResponse, jsonResponse } from "@/lib/utils/api-response";

interface Params { params: Promise<{ id: string; termId: string }> }

export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const access = await requireApiPermission(_request);
    if (!access.authorized) return access.response;
    const { id, termId } = await params;
    const term = await TrainingProgramsService.getTermById(id, termId);
    if (!term) return errorResponse("Academic term not found", "NOT_FOUND", 404);
    return jsonResponse(term);
  } catch (error) {
    return apiErrorResponse(error, "Failed to load academic term");
  }
}
