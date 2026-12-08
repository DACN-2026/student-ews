import { NextRequest } from "next/server";
import { TrainingProgressService } from "@/lib/services/training-progress";
import { jsonResponse, errorResponse, parsePagination } from "@/lib/utils/api-response";
import { progressPlanScopeWhere } from "@/lib/auth/data-scope";
import { requirePermission } from "@/lib/auth/authorize";

export async function GET(req: NextRequest) {
  try {
    const auth = await requirePermission("progress.read", req);
    if (!auth.authorized) return auth.response;
    const { searchParams } = new URL(req.url);
    const cohortId = searchParams.get("cohortId") || undefined;
    const trainingProgramId = searchParams.get("trainingProgramId") || undefined;
    const termId = searchParams.get("academicTermId") || searchParams.get("termId") || undefined;
    const activeOnly = searchParams.get("activeOnly") === "true";
    const { page, pageSize } = parsePagination(searchParams);

    const result = await TrainingProgressService.listPlans(
      cohortId,
      trainingProgramId,
      termId,
      activeOnly,
      page,
      pageSize,
      await progressPlanScopeWhere(auth.actor),
      searchParams.get("includeArchived") === "true",
    );
    return jsonResponse(result);
  } catch (err) {
    console.error("List progress plans error:", err);
    return errorResponse("Internal server error", "INTERNAL_ERROR", 500);
  }
}
