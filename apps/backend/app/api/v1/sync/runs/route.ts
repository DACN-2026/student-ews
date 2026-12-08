import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { recordAudit } from "@/lib/services/audit";
import { listRuns, startSync } from "@/lib/sync/sync-service";
import { ApiError, apiErrorResponse, readJsonObject } from "@/lib/utils/api-error";
import { jsonResponse } from "@/lib/utils/api-response";
import { isUUID } from "@/lib/utils/is-uuid";

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePermission("data.sync", request);
    if (!auth.authorized) return auth.response;
    return jsonResponse(await listRuns());
  } catch (error) { return apiErrorResponse(error, "Không thể tải lịch sử cập nhật dữ liệu."); }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requirePermission("data.sync", request);
    if (!auth.authorized) return auth.response;
    const body = await readJsonObject<{ mode?: unknown; confirmRunId?: unknown }>(request);
    if (body.mode !== "preview" && body.mode !== "apply") throw new ApiError("Chế độ cập nhật phải là preview hoặc apply.", "INVALID_REQUEST", 422);
    const { confirmRunId } = body;
    if (confirmRunId !== undefined && (typeof confirmRunId !== "string" || !isUUID(confirmRunId))) throw new ApiError("Mã lượt cần xác nhận không hợp lệ.", "INVALID_REQUEST", 422);
    const { runId, done } = await startSync({ actorId: auth.actor.userId, mode: body.mode, confirmRunId });
    // The update goes on after this answer; its outcome is kept on the run.
    done.catch(error => console.error("Data update could not be recorded", error));
    await recordAudit(request, { action: "data_sync.start", resourceType: "sync_run", resourceId: runId, details: { mode: body.mode, ...(confirmRunId ? { confirmRunId } : {}) } });
    return jsonResponse({ runId }, 202);
  } catch (error) { return apiErrorResponse(error, "Không thể bắt đầu cập nhật dữ liệu."); }
}
