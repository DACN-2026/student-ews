import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { listChanges } from "@/lib/sync/sync-service";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { jsonResponse, parsePagination } from "@/lib/utils/api-response";

export async function GET(request: NextRequest, { params }: { params: Promise<{ runId: string }> }) {
  try {
    const auth = await requirePermission("data.sync", request);
    if (!auth.authorized) return auth.response;
    const { page, pageSize } = parsePagination(request.nextUrl.searchParams);
    return jsonResponse(await listChanges((await params).runId, { table: request.nextUrl.searchParams.get("table"), page, pageSize }));
  } catch (error) { return apiErrorResponse(error, "Không thể tải danh sách thay đổi."); }
}
