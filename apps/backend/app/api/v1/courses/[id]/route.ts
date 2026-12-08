import { requireApiPermission } from "@/lib/auth/authorize";
import { NextRequest } from "next/server";
import { TrainingProgramsService } from "@/lib/services/training-programs";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { errorResponse, jsonResponse } from "@/lib/utils/api-response";

interface Params { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const access = await requireApiPermission(_request);
    if (!access.authorized) return access.response;
    const { id } = await params;
    const course = await TrainingProgramsService.getCourseById(id);
    if (!course) return errorResponse("Không tìm thấy học phần.", "NOT_FOUND", 404);
    return jsonResponse(course);
  } catch (error) {
    return apiErrorResponse(error, "Failed to load course");
  }
}
