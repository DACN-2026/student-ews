import { NextRequest } from "next/server";
import { FeePoliciesService } from "@/lib/services/fee-policies";
import { jsonResponse, errorResponse, parsePagination } from "@/lib/utils/api-response";
import { requireStudentPermission } from "@/lib/auth/data-scope";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const auth = await requireStudentPermission(req, id, "fee_policy.read");
    if (!auth.authorized) return auth.response;
    const searchParams = req.nextUrl.searchParams;
    const { page, pageSize } = parsePagination(searchParams);
    const q = (searchParams.get("q") || "").trim().toLocaleLowerCase();
    const academicYear = searchParams.get("academicYear") || "";
    const termCode = (searchParams.get("termCode") || "").toUpperCase();
    const typeId = searchParams.get("feeObjectDicId") || "";
    const allItems = (await FeePoliciesService.list(id)).filter((item) =>
      (!academicYear || item.yearStudy === academicYear) &&
      (!termCode || item.termId?.toUpperCase() === termCode) &&
      (!typeId || item.feeObjectDicId === typeId) &&
      (!q || [item.feeObjectDicId, item.policyName, item.decisionNumber]
        .some((value) => value?.toLocaleLowerCase().includes(q)))
    );
    const offset = (page - 1) * pageSize;
    return jsonResponse({ items: allItems.slice(offset, offset + pageSize), total: allItems.length, page, pageSize });
  } catch (err) {
    console.error("List fee policies error:", err);
    return errorResponse("Internal server error", "INTERNAL_ERROR", 500);
  }
}
