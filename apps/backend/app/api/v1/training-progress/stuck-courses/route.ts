import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { jsonResponse } from "@/lib/utils/api-response";
import { loadStuckCourses } from "./scope";

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePermission("progress.read", request);
    if (!auth.authorized) return auth.response;
    return jsonResponse(await loadStuckCourses(auth.actor, new URL(request.url).searchParams));
  } catch (error) {
    return apiErrorResponse(error, "Không thể tải danh sách môn đang kẹt.");
  }
}
