import { NextRequest } from "next/server";
import { ClassesService } from "@/lib/services/classes";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { errorResponse, jsonResponse } from "@/lib/utils/api-response";
import { requirePermission } from "@/lib/auth/authorize";
import { classScopeWhere } from "@/lib/auth/data-scope";

interface Params { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const auth = await requirePermission(["class.manage", "student.read", "progress.read"], request);
    if (!auth.authorized) return auth.response;

    const { id } = await params;
    const scopeWhere = await classScopeWhere(auth.actor);
    const result = await ClassesService.getById(id, scopeWhere);
    if (!result) return errorResponse("Không tìm thấy lớp trong phạm vi bạn phụ trách.", "NOT_FOUND", 404);
    return jsonResponse(result);
  } catch (error) {
    return apiErrorResponse(error, "Failed to load class");
  }
}
