import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { listThesisCandidates } from "@/lib/services/thesis-eligibility";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { jsonResponse, parsePagination } from "@/lib/utils/api-response";
import { thesisFilters } from "./filters";

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePermission("graduation.read", request);
    if (!auth.authorized) return auth.response;
    const { searchParams } = new URL(request.url);
    const { filters, response } = thesisFilters(searchParams);
    if (!filters) return response;
    const { page, pageSize } = parsePagination(searchParams);
    return jsonResponse(await listThesisCandidates(auth.actor, filters, page, pageSize));
  } catch (error) {
    return apiErrorResponse(error, "Failed to list graduation project candidates");
  }
}
