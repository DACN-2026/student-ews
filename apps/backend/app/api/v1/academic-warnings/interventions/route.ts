import { NextRequest } from "next/server";
import { requirePermission } from "@/lib/auth/authorize";
import { SIGNAL_CODES, type SignalCode } from "@/lib/academic-timeline/term-signals";
import { InterventionCasesService, type InterventionQueueFilters } from "@/lib/services/intervention-cases";
import { canViewStudentPhones, loadStudentPhones } from "@/lib/services/student-contact";
import { apiErrorResponse } from "@/lib/utils/api-error";
import { errorResponse, jsonResponse, parsePagination } from "@/lib/utils/api-response";

function optionalBoolean(value: string | null, name: string) {
  if (value === null) return undefined;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new Error(`Bộ lọc ${name} chỉ nhận true hoặc false.`);
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requirePermission("academic_warning.read", req);
    if (!auth.authorized) return auth.response;
    const { searchParams } = req.nextUrl;
    let overdue: boolean | undefined;
    let contacted: boolean | undefined;
    const dismissal = searchParams.get("dismissal") || undefined;
    if (dismissal && !["ANY", "DECIDED", "EXPECTED"].includes(dismissal)) {
      return errorResponse("Bộ lọc dismissal chỉ nhận ANY, DECIDED hoặc EXPECTED.", "INVALID_FILTER", 400);
    }
    try {
      overdue = optionalBoolean(searchParams.get("overdue"), "overdue");
      contacted = optionalBoolean(searchParams.get("contacted"), "contacted");
    } catch (error) {
      return errorResponse(error instanceof Error ? error.message : "Bộ lọc không hợp lệ.", "INVALID_FILTER", 400);
    }
    const signal = searchParams.get("signal") || undefined;
    if (signal && signal !== "CHAIN" && !SIGNAL_CODES.includes(signal as SignalCode)) {
      return errorResponse("Bộ lọc việc kỳ này không hợp lệ.", "INVALID_FILTER", 400);
    }
    const { page, pageSize } = parsePagination(searchParams, 100);
    const view = (searchParams.get("view") || "current") as InterventionQueueFilters["view"];
    // The history and per-student look-ups do not show the term in progress.
    const term = view === "current" || signal ? await InterventionCasesService.termInProgress(auth.actor, Boolean(signal)) : null;
    const queue = await InterventionCasesService.list({
      view,
      status: searchParams.get("status") || undefined,
      businessStatus: searchParams.get("businessStatus") || undefined,
      classId: searchParams.get("classId") || undefined,
      academicTermId: searchParams.get("academicTermId") || undefined,
      overdue,
      contacted,
      dismissal: dismissal as InterventionQueueFilters["dismissal"],
      signal: signal as InterventionQueueFilters["signal"],
      sort: searchParams.get("sort") === "class" ? "class" : undefined,
      search: searchParams.get("search") || searchParams.get("q") || undefined,
      page,
      pageSize,
    }, auth.actor, term);
    // Phone numbers are added here only, so exports and other callers of the list never carry them.
    const phones = await loadStudentPhones(auth.actor, queue.items.map(item => ({ studentId: item.student.id, classId: item.student.classId })));
    return jsonResponse({ ...queue, canViewPhone: canViewStudentPhones(auth.actor),
      items: queue.items.map(item => phones.has(item.student.id) ? { ...item, phone: phones.get(item.student.id) } : item) });
  } catch (error) {
    return apiErrorResponse(error, "Failed to list intervention cases");
  }
}
