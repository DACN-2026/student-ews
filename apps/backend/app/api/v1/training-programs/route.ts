import { requireApiPermission } from "@/lib/auth/authorize";
import { NextRequest } from "next/server";
import { TrainingProgramsService } from "@/lib/services/training-programs";
import { jsonResponse, errorResponse, parsePagination } from "@/lib/utils/api-response";

export async function GET(request: NextRequest) {
  try {
    const access = await requireApiPermission(request);
    if (!access.authorized) return access.response;
    const { searchParams } = request.nextUrl;
    const { page, pageSize } = parsePagination(searchParams);
    return jsonResponse(await TrainingProgramsService.listPrograms(
      searchParams.get("q") || "",
      searchParams.get("includeArchived") === "true",
      page,
      pageSize,
    ));
  } catch (err) {
    console.error("List training programs error:", err);
    return errorResponse("Internal server error", "INTERNAL_ERROR", 500);
  }
}
