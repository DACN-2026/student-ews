import { requireApiPermission } from "@/lib/auth/authorize";
import { NextRequest } from "next/server";
import { CohortsService } from "@/lib/services/cohorts";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { errorResponse, jsonResponse } from "@/lib/utils/api-response";

interface Params { params: Promise<{ id: string }> }

export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const access = await requireApiPermission(_request);
    if (!access.authorized) return access.response;
    const { id } = await params;
    const cohort = await CohortsService.getById(id);
    if (!cohort) return errorResponse("Không tìm thấy khóa sinh viên.", "NOT_FOUND", 404);
    return jsonResponse(cohort);
  } catch (error) {
    return apiErrorResponse(error, "Failed to load cohort");
  }
}
