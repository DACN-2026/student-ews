import { NextRequest } from "next/server";
import { StudentTrainingProgressService } from "@/lib/services/student-training-progress";
import { jsonResponse, parsePagination } from "@/lib/utils/api-response";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { excludeClasses } from "@/lib/services/dashboard-period";
import { loadProgressPeriod } from "@/lib/services/progress-period";
import { requirePermission } from "@/lib/auth/authorize";
import { studentScopeWhere } from "@/lib/auth/data-scope";

export async function GET(req: NextRequest) {
  try {
    let auth = await requirePermission("progress.read", req);
    if (!auth.authorized) {
      auth = await requirePermission("student.read", req);
      if (!auth.authorized) return auth.response;
    }

    const { searchParams } = new URL(req.url);
    const { page, pageSize } = parsePagination(searchParams);

    const search = searchParams.get("q") || searchParams.get("search") || undefined;
    const cohortId = searchParams.get("cohortId") || searchParams.get("cohort_id") || undefined;
    const classStudentId = searchParams.get("classStudentId") || searchParams.get("class_student_id") || undefined;
    const studyProgramId = searchParams.get("studyProgramId") || searchParams.get("programCode") || undefined;
    const statusParam = (searchParams.get("status") || searchParams.get("progressStatus") || "ALL").toUpperCase();
    const progressStatus = statusParam === "ON_TRACK" || statusParam === "BEHIND" ? statusParam : "ALL";

    const academicTermId = searchParams.get("academicTermId");
    const period = academicTermId === null ? null : await loadProgressPeriod(academicTermId);
    const scopeWhere = excludeClasses(await studentScopeWhere(auth.actor), period?.admittedLaterClassIds ?? []);

    const result = await StudentTrainingProgressService.getDepartmentProgressOverview({
      page,
      pageSize,
      search,
      cohortId,
      classStudentId,
      studyProgramId,
      progressStatus,
      scopeWhere,
      assessment: period?.assessment,
      lazy: searchParams.get("mode") !== "summary",
    });

    // Full evaluations are used internally by exports, never sent with a page.
    const { allEvaluations: _allEvaluations, ...paged } = result;
    void _allEvaluations;
    // The requirement lists are for the stuck-courses view; a list page does not carry them.
    const response = { ...paged, items: paged.items.map(({ holdings: _holdings, ...item }) => { void _holdings; return item; }) };
    return jsonResponse(searchParams.get("mode") === "summary"
      ? { kpi: response.kpi, kpiComplete: true }
      : response);
  } catch (err) {
    return apiErrorResponse(err, "Get training progress overview error");
  }
}
