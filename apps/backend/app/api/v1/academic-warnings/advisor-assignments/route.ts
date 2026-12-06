import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { listAdvisorAssignments } from "@/lib/services/advisor-assignment";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { jsonResponse } from "@/lib/utils/api-response";

/** Classes with their advisor, and the accounts that can be chosen. For the Faculty board and administrators. */
export async function GET(req: NextRequest) {
  try {
    const auth = await requirePermission("academic_warning.case.assign", req);
    if (!auth.authorized) return auth.response;
    return jsonResponse(await listAdvisorAssignments(auth.actor));
  } catch (error) {
    return apiErrorResponse(error, "Failed to list advisor assignments");
  }
}
