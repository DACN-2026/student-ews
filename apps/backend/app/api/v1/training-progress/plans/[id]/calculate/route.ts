import { NextRequest } from "next/server";
import { TrainingProgressService } from "@/lib/services/training-progress";
import { jsonResponse } from "@/lib/utils/api-response";
import { requirePlanPermission } from "@/lib/auth/data-scope";
import { apiErrorResponse } from "@/lib/utils/api-error";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const auth = await requirePlanPermission(req, id, "progress.calculate");
    if (!auth.authorized) return auth.response;
    const run = await TrainingProgressService.triggerCalculate(id);
    return jsonResponse(run, 201);
  } catch (err) {
    return apiErrorResponse(err, "Calculate progress error");
  }
}
