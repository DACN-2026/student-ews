import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { recordAudit } from "@/lib/services/audit";
import { listClasses, parseSyncClasses, saveClasses } from "@/lib/sync/sync-service";
import { apiErrorResponse, readJsonObject } from "@/lib/utils/api-error";
import { jsonResponse } from "@/lib/utils/api-response";

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePermission("data.sync", request);
    if (!auth.authorized) return auth.response;
    return jsonResponse(await listClasses());
  } catch (error) { return apiErrorResponse(error, "Không thể tải danh sách lớp cập nhật."); }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await requirePermission("data.sync", request);
    if (!auth.authorized) return auth.response;
    const classes = parseSyncClasses(await readJsonObject(request));
    const saved = await saveClasses(classes);
    await recordAudit(request, { action: "data_sync.classes", resourceType: "sync_class", details: { classes } });
    return jsonResponse(saved);
  } catch (error) { return apiErrorResponse(error, "Không thể lưu danh sách lớp cập nhật."); }
}
