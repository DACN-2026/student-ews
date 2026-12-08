import { NextRequest } from "next/server";
import { ClassesService } from "@/lib/services/classes";
import { jsonResponse, errorResponse, parsePagination } from "@/lib/utils/api-response";
import { requirePermission } from "@/lib/auth/authorize";
import { classScopeWhere } from "@/lib/auth/data-scope";

export async function GET(req: NextRequest) {
  try {
    const auth = await requirePermission(["class.manage", "student.read", "progress.read"], req);
    if (!auth.authorized) return auth.response;

    const { searchParams } = req.nextUrl;
    const { page, pageSize } = parsePagination(searchParams);
    const scopeWhere = await classScopeWhere(auth.actor);
    return jsonResponse(await ClassesService.list(searchParams.get("q") || "", page, pageSize, scopeWhere));
  } catch (err) {
    console.error("List classes error:", err);
    return errorResponse("Internal server error", "INTERNAL_ERROR", 500);
  }
}
