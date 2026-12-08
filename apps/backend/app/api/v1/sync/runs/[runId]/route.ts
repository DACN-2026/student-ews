import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { getRun } from "@/lib/sync/sync-service";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { jsonResponse } from "@/lib/utils/api-response";

export async function GET(request: NextRequest, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const auth = await requirePermission("data.sync", request);
    if (!auth.authorized) return auth.response;
    return jsonResponse(await getRun((await params).runId));
  } catch (error) { return apiErrorResponse(error, "Không thể tải lượt cập nhật."); }
}
