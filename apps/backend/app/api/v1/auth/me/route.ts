import { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth/authorize";
import { AuthService } from "@/lib/services/auth";
import { jsonResponse, errorResponse } from "@/lib/utils/api-response";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    if (!auth.authorized) {
      return auth.response;
    }

    const data = await AuthService.getMe(auth.actor.userId, auth.actor);
    if (!data) {
      return errorResponse("Không tìm thấy người dùng.", "NOT_FOUND", 404);
    }

    return jsonResponse(data);
  } catch (err) {
    console.error("GetMe error:", err);
    return errorResponse("Hệ thống gặp lỗi khi xử lý yêu cầu. Vui lòng thử lại.", "INTERNAL_ERROR", 500);
  }
}
