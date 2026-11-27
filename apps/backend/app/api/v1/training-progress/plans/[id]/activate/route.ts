import { NextRequest } from "next/server";
import { TrainingProgressService } from "@/lib/services/training-progress";
import { jsonResponse } from "@/lib/utils/api-response";
import { requirePlanPermission } from "@/lib/auth/data-scope";
import { apiErrorResponse } from "@/lib/utils/api-error";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const auth = await requirePlanPermission(req, id, "progress.plan.manage");
    if (!auth.authorized) return auth.response;
    const plan = await TrainingProgressService.activatePlan(id);
    return jsonResponse(plan);
  } catch (e) {
    return apiErrorResponse(e, "Failed to activate progress plan");
  }
}
