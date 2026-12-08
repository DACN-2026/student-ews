import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { recordAudit } from "@/lib/services/audit";
import { retryRecalculation } from "@/lib/sync/sync-service";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { jsonResponse } from "@/lib/utils/api-response";

export async function POST(request: NextRequest, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const auth = await requirePermission("data.sync", request);
    if (!auth.authorized) return auth.response;
    const { runId, done } = await retryRecalculation((await params).runId, auth.actor.userId);
    done.catch(error => console.error("Recalculation could not be recorded", error));
    await recordAudit(request, { action: "data_sync.recalculate", resourceType: "sync_run", resourceId: runId });
    return jsonResponse({ runId }, 202);
  } catch (error) { return apiErrorResponse(error, "Không thể tính lại sau cập nhật."); }
}
