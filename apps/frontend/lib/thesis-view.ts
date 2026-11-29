/** The graduation project list: its address and the wording shared with the exported file. */
export type ThesisStatus = "ELIGIBLE" | "LOW_GPA" | "NO_GPA";
export type ThesisRegistration = { state: "PASSED" | "REGISTERED" | "FAILED" | "NONE"; term: string | null };
export type ThesisFilters = { classId: string; status: string; keyword: string };

export const THESIS_PAGE_SIZE = 20;

/** What the reader has chosen on the list; the page keeps it while another tab is open. */
export type ThesisView = ThesisFilters & { page: number };
export const THESIS_VIEW: ThesisView = { status: "all", classId: "all", keyword: "", page: 1 };

export function thesisUrl(termId: string | null, filters: ThesisFilters, page?: number, format?: "xlsx" | "pdf") {
  const params = new URLSearchParams();
  const entries = { assessmentAcademicTermId: termId ?? "", classId: filters.classId, status: filters.status, keyword: filters.keyword.trim() };
  for (const [name, value] of Object.entries(entries)) {
    // A typed search for "all" is still a search.
    if (value && (name === "keyword" || value !== "all")) params.set(name, value);
  }
  if (format) params.set("format", format);
  else if (page) {
    params.set("page", String(page));
    params.set("pageSize", String(THESIS_PAGE_SIZE));
  }
  return `/api/v1/graduation-evaluations/thesis${format ? "/export" : ""}?${params}`;
}

export function thesisStatusText(status: ThesisStatus) {
  return status === "ELIGIBLE" ? "Đủ điều kiện" : status === "LOW_GPA" ? "GPA tích lũy dưới 2,00" : "Chưa có GPA tích lũy";
}

export function registrationText({ state, term }: ThesisRegistration) {
  return state === "PASSED" ? "Đã đạt" : state === "REGISTERED" ? `Đã đăng ký ${term}` : state === "FAILED" ? `Chưa đạt (${term})` : "Chưa đăng ký";
}
