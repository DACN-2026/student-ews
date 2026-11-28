import { NextRequest } from "next/server";
import { requireStudentPermission } from "@/lib/auth/data-scope";
import { hasPermission } from "@/lib/auth/types";
import { loadStudentTermHistory } from "@/lib/services/student-term-history";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { jsonResponse } from "@/lib/utils/api-response";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const auth = await requireStudentPermission(req, id, "grade.read");
    if (!auth.authorized) return auth.response;
    return jsonResponse(await loadStudentTermHistory(id, {
      decisions: hasPermission(auth.actor, "decision.read"),
      warnings: hasPermission(auth.actor, "academic_warning.read"),
    }));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
