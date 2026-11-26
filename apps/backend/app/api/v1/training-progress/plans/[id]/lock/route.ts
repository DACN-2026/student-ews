import { NextRequest } from "next/server";
import { TrainingProgressService } from "@/lib/services/training-progress";
import { jsonResponse, errorResponse } from "@/lib/utils/api-response";
import { requirePlanPermission } from "@/lib/auth/data-scope";
import { apiErrorResponse } from "@/lib/utils/api-error";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const auth = await requirePlanPermission(req, id, "progress.plan.manage");
    if (!auth.authorized) return auth.response;
    const plan = await TrainingProgressService.lockPlan(id);
    return jsonResponse(plan);
  } catch (e: any) {
    if (e.message === "Plan not found") return errorResponse("Plan not found", "NOT_FOUND", 404);
    if (e.message?.includes("draft")) return errorResponse("Only draft plans can be locked", "INVALID_STATE", 422);
    return apiErrorResponse(e, "Failed to lock progress plan");
  }
}
