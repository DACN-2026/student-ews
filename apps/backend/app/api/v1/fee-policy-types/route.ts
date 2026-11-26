import { requireApiPermission } from "@/lib/auth/authorize";
import { NextRequest } from "next/server";
import { FeePoliciesService } from "@/lib/services/fee-policies";
import { jsonResponse, errorResponse } from "@/lib/utils/api-response";

export async function GET(request: NextRequest) {
  try {
    const access = await requireApiPermission(request);
    if (!access.authorized) return access.response;
    const q = (request.nextUrl.searchParams.get("q") || "").trim().toLocaleLowerCase();
    const types = (await FeePoliciesService.listTypes()).filter((type) =>
      !q || type.feeObjectDicId.toLocaleLowerCase().includes(q) || type.feeObjectDicName.toLocaleLowerCase().includes(q)
    );
    return jsonResponse({ items: types, total: types.length });
  } catch (err) {
    console.error("List fee policy types error:", err);
    return errorResponse("Internal server error", "INTERNAL_ERROR", 500);
  }
}
