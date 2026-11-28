import { THESIS_FILTERS, type ThesisFilter } from "@/lib/services/thesis-eligibility";
import { errorResponse } from "@/lib/utils/api-response";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** The query both thesis routes accept, or the 400 answer to send back. */
export function thesisFilters(searchParams: URLSearchParams) {
  const termId = searchParams.get("assessmentAcademicTermId") || undefined;
  const status = searchParams.get("status") || undefined;
  if (termId && !UUID.test(termId)) return { response: errorResponse("Học kỳ không hợp lệ.", "INVALID_FILTER", 400) };
  if (status && !THESIS_FILTERS.includes(status as ThesisFilter)) {
    return { response: errorResponse("Điều kiện làm đồ án không hợp lệ.", "INVALID_FILTER", 400) };
  }
  return { filters: { termId, status: status as ThesisFilter | undefined, classId: searchParams.get("classId") || undefined,
    keyword: searchParams.get("keyword")?.trim() || undefined } };
}
