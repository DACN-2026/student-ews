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

/** Kept for this browser tab, so a profile can lead back to the list as it was left. */
export function rememberStudentList(query: string) {
  try { sessionStorage.setItem(STORAGE_KEY, query); } catch { /* storage may be blocked */ }
}

export function studentListHref() {
  try { return `/students${sessionStorage.getItem(STORAGE_KEY) ?? ""}`; } catch { return "/students"; }
}
