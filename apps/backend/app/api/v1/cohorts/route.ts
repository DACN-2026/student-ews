import { requireApiPermission } from "@/lib/auth/authorize";
import { NextRequest } from "next/server";
import { CohortsService } from "@/lib/services/cohorts";
import { jsonResponse, errorResponse, parsePagination } from "@/lib/utils/api-response";

export async function GET(req: NextRequest) {
  try {
    const access = await requireApiPermission(req);
    if (!access.authorized) return access.response;
    const { searchParams } = req.nextUrl;
    const { page, pageSize } = parsePagination(searchParams);
    return jsonResponse(await CohortsService.list(searchParams.get("q") || "", page, pageSize));
  } catch (err) {
    console.error("List cohorts error:", err);
    return errorResponse("Internal server error", "INTERNAL_ERROR", 500);
  }
}
