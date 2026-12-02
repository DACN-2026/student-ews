import { errorResponse } from "@/lib/utils/api-response";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** The query both blocking-course routes accept, or the 400 answer to send back. */
export function blockingFilters(searchParams: URLSearchParams) {
  const termId = searchParams.get("assessmentAcademicTermId") || undefined;
  if (termId && !UUID.test(termId)) return { response: errorResponse("Học kỳ không hợp lệ.", "INVALID_FILTER", 400) };
  return { filters: { termId, classId: searchParams.get("classId") || undefined } };
}
