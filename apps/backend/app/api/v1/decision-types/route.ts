import { requireApiPermission } from "@/lib/auth/authorize";
import { NextRequest } from "next/server";
import { DecisionsService } from "@/lib/services/decisions";
import { jsonResponse, errorResponse } from "@/lib/utils/api-response";

export async function GET(request: NextRequest) {
  try {
    const access = await requireApiPermission(request);
    if (!access.authorized) return access.response;
    const q = (request.nextUrl.searchParams.get("q") || "").trim().toLocaleLowerCase();
    const types = (await DecisionsService.listTypes()).filter((type) =>
      !q || String(type.id).includes(q) || type.name.toLocaleLowerCase().includes(q)
    );
    return jsonResponse({ items: types, total: types.length });
  } catch (err) {
    console.error("List decision types error:", err);
    return errorResponse("Internal server error", "INTERNAL_ERROR", 500);
  }
}
