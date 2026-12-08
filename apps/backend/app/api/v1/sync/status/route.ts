import { NextRequest } from "next/server";
import { requireApiPermission } from "@/lib/auth/authorize";
import { syncStatus } from "@/lib/sync/sync-service";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { jsonResponse } from "@/lib/utils/api-response";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireApiPermission(request);
    if (!auth.authorized) return auth.response;
    return jsonResponse(await syncStatus());
  } catch (error) { return apiErrorResponse(error, "Không thể tải trạng thái cập nhật dữ liệu."); }
}
