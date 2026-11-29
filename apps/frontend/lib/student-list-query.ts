import { decimal } from "./format-number";
export type StudentListState = {
  page: number; search: string; filterClass: string; filterGender: string; filterInClass: string; filterWarning: string;
};

export const EMPTY_STUDENT_LIST: StudentListState = {
  page: 1, search: "", filterClass: "all", filterGender: "all", filterInClass: "all", filterWarning: "all",
};

const FILTERS = [["class", "filterClass"], ["gender", "filterGender"], ["inClass", "filterInClass"], ["warning", "filterWarning"]] as const;
const STORAGE_KEY = "sews:student-list";

export function readStudentList(query: string): StudentListState {
  const params = new URLSearchParams(query);
  const page = Number(params.get("page"));
  const state = { ...EMPTY_STUDENT_LIST, page: Number.isInteger(page) && page > 1 ? page : 1, search: params.get("q") ?? "" };
  for (const [name, key] of FILTERS) state[key] = params.get(name) || "all";
  return state;
}

export function studentListQuery(state: StudentListState) {
  const params = new URLSearchParams();
  if (state.page > 1) params.set("page", String(state.page));
  if (state.search) params.set("q", state.search);
  for (const [name, key] of FILTERS) if (state[key] !== "all") params.set(name, state[key]);
  const query = params.toString();
  return query ? `?${query}` : "";
}

/** The request for the list and for the file: both must describe the same students. */
export function studentListParams(state: Omit<StudentListState, "page">, canReadWarnings: boolean) {
  const params = new URLSearchParams();
  if (state.search.trim()) params.set("search", state.search.trim());
  if (state.filterClass !== "all") params.set("classStudentId", state.filterClass);
  if (state.filterGender !== "all") params.set("gender", state.filterGender);
  if (state.filterInClass === "suspended") params.set("status", "suspended");
  else if (state.filterInClass !== "all") params.set("isInClass", state.filterInClass);
  if (canReadWarnings && state.filterWarning !== "all") params.set("warningLevel", state.filterWarning);
  return params;
}

/** A student who left or is paused has no current figures, even if an old result remains. */
export function studentRowView(student: { isInClass?: boolean; isSuspended?: boolean; cumulativeGpa4?: number | null; debtCredits?: number | null }) {
  const left = student.isInClass === false;
  const current = !left && !student.isSuspended;
  return {
    status: left ? "Đã rời lớp" : student.isSuspended ? "Đang nghỉ tạm thời" : "Trong lớp",
    gpa: current && student.cumulativeGpa4 != null ? decimal(student.cumulativeGpa4) : "—",
    debt: current && student.debtCredits != null ? String(student.debtCredits) : "—",
    /** Replaces the warning level of a student the system no longer assesses. */
    followed: left ? "Đã ngừng theo dõi" : student.isSuspended ? "Tạm dừng đánh giá" : null,
  };
}

/** Kept for this browser tab, so a profile can lead back to the list as it was left. */
export function rememberStudentList(query: string) {
  try { sessionStorage.setItem(STORAGE_KEY, query); } catch { /* storage may be blocked */ }
}

export function studentListHref() {
  try { return `/students${sessionStorage.getItem(STORAGE_KEY) ?? ""}`; } catch { return "/students"; }
}
