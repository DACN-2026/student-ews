import { requireApiPermission } from "@/lib/auth/authorize";
import { NextRequest } from "next/server";
import { TrainingProgramsService } from "@/lib/services/training-programs";
import { jsonResponse, errorResponse, parsePagination } from "@/lib/utils/api-response";

export async function GET(req: NextRequest) {
  try {
    const access = await requireApiPermission(req);
    if (!access.authorized) return access.response;
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("q") || searchParams.get("search") || undefined;
    const { page, pageSize } = parsePagination(searchParams);

    const result = await TrainingProgramsService.listCourses(search, page, pageSize);
    return jsonResponse(result);
  } catch (err) {
    console.error("List courses error:", err);
    return errorResponse("Internal server error", "INTERNAL_ERROR", 500);
  }
}
