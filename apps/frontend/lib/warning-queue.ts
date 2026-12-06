/** The queue of students who need attention: its filters, kept in the address, and the wording of the contact mark. */

export type QueueFilters = {
  /** ANY: at the dismissal line by decision or by the expected term. */
  dismissal: "" | "ANY" | "DECIDED" | "EXPECTED";
  businessStatus: string;
  contacted: "" | "true" | "false";
  classId: string;
  search: string;
  page: number;
};

export const EMPTY_QUEUE_FILTERS: QueueFilters = { dismissal: "", businessStatus: "", contacted: "", classId: "", search: "", page: 1 };

const DISMISSAL = ["ANY", "DECIDED", "EXPECTED"];
const LEVELS = ["HIGH_RISK_OR_VERIFY", "MONITORING"];

export function queueFiltersFromSearch(search: string): QueueFilters {
  const params = new URLSearchParams(search);
  const dismissal = params.get("dismissal") || "";
  const businessStatus = params.get("level") || "";
  const contacted = params.get("contacted") || "";
  const page = Number(params.get("page"));
  return {
    dismissal: DISMISSAL.includes(dismissal) ? dismissal as QueueFilters["dismissal"] : "",
    businessStatus: LEVELS.includes(businessStatus) ? businessStatus : "",
    contacted: contacted === "true" || contacted === "false" ? contacted : "",
    classId: params.get("classId") || "",
    search: params.get("q") || "",
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}

/** The address with the filters in use written over whatever filters it held before. */
export function queueFiltersToSearch(filters: QueueFilters, current: string) {
  const params = new URLSearchParams(current);
  for (const key of ["dismissal", "level", "contacted", "classId", "q", "page"]) params.delete(key);
  if (filters.dismissal) params.set("dismissal", filters.dismissal);
  if (filters.businessStatus) params.set("level", filters.businessStatus);
  if (filters.contacted) params.set("contacted", filters.contacted);
  if (filters.classId) params.set("classId", filters.classId);
  if (filters.search.trim()) params.set("q", filters.search.trim());
  if (filters.page > 1) params.set("page", String(filters.page));
  return params;
}

export function queueApiQuery(filters: QueueFilters, academicTermId: string, pageSize: number) {
  const params = new URLSearchParams({ page: String(filters.page), pageSize: String(pageSize) });
  if (filters.businessStatus) params.set("businessStatus", filters.businessStatus);
  if (academicTermId) params.set("academicTermId", academicTermId);
  if (filters.classId) params.set("classId", filters.classId);
  if (filters.dismissal) params.set("dismissal", filters.dismissal);
  if (filters.contacted) params.set("contacted", filters.contacted);
  if (filters.search.trim()) params.set("search", filters.search.trim());
  return params.toString();
}

export function contactLine(item: { contactedAt: string | null; contactedByName: string | null }) {
  if (!item.contactedAt) return null;
  const date = new Date(item.contactedAt);
  if (Number.isNaN(date.getTime())) return null;
  const part = (type: string) => new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" })
    .formatToParts(date).find(item => item.type === type)?.value;
  return `Đã liên hệ ${part("day")}/${part("month")}${item.contactedByName ? ` · ${item.contactedByName}` : ""}`;
}

export const classProgress = (contacted: number, total: number) => `${contacted}/${total}`;

/** The API lets the class advisor and an administrator tap; the faculty board only reads. */
export const canMarkContact = (role: string | undefined, can: (permission: string[]) => boolean) =>
  (role === "SYSTEM_ADMIN" || role === "CLASS_ADVISOR") && can(["academic_warning.action.update"]);
