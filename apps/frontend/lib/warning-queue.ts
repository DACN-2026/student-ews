/** The queue of students who need attention: its filters, kept in the address, and the wording of the contact mark. */
import { SIGNAL_FILTERS } from "./term-signals";

export type QueueFilters = {
  /** ANY: at the dismissal line by decision or by the expected term. */
  dismissal: "" | "ANY" | "DECIDED" | "EXPECTED";
  businessStatus: string;
  contacted: "" | "true" | "false";
  classId: string;
  /** A kind of thing seen in the term in progress, one of SIGNAL_FILTERS. */
  signal: string;
  search: string;
  /** "": the students to act on first; "class": by class and name. */
  sort: "" | "class";
  page: number;
};

export const EMPTY_QUEUE_FILTERS: QueueFilters = { dismissal: "", businessStatus: "", contacted: "", classId: "", signal: "", search: "", sort: "", page: 1 };

const DISMISSAL = ["ANY", "DECIDED", "EXPECTED"];
const LEVELS = ["HIGH_RISK_OR_VERIFY", "MONITORING"];

export function queueFiltersFromSearch(search: string): QueueFilters {
  const params = new URLSearchParams(search);
  const dismissal = params.get("dismissal") || "";
  const businessStatus = params.get("level") || "";
  const contacted = params.get("contacted") || "";
  const signal = params.get("signal") || "";
  const page = Number(params.get("page"));
  return {
    dismissal: DISMISSAL.includes(dismissal) ? dismissal as QueueFilters["dismissal"] : "",
    businessStatus: LEVELS.includes(businessStatus) ? businessStatus : "",
    contacted: contacted === "true" || contacted === "false" ? contacted : "",
    classId: params.get("classId") || "",
    signal: SIGNAL_FILTERS.some(item => item.value === signal) ? signal : "",
    search: params.get("q") || "",
    sort: params.get("sort") === "class" ? "class" : "",
    page: Number.isInteger(page) && page > 1 ? page : 1,
  };
}

/** The address with the filters in use written over whatever filters it held before. */
export function queueFiltersToSearch(filters: QueueFilters, current: string) {
  const params = new URLSearchParams(current);
  for (const key of ["dismissal", "level", "contacted", "classId", "signal", "q", "sort", "page"]) params.delete(key);
  if (filters.dismissal) params.set("dismissal", filters.dismissal);
  if (filters.businessStatus) params.set("level", filters.businessStatus);
  if (filters.contacted) params.set("contacted", filters.contacted);
  if (filters.classId) params.set("classId", filters.classId);
  if (filters.signal) params.set("signal", filters.signal);
  if (filters.search.trim()) params.set("q", filters.search.trim());
  if (filters.sort) params.set("sort", filters.sort);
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
  if (filters.signal) params.set("signal", filters.signal);
  if (filters.search.trim()) params.set("search", filters.search.trim());
  if (filters.sort) params.set("sort", filters.sort);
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

export type ClassSort = "" | "code" | "dismissal" | "high" | "monitoring" | "notContacted";
type ClassCounts = { classId: string; classCode: string | null; total: number; decided: number; expected: number; highRisk: number; verifyRequired: number; monitoring: number; contacted: number };
const CLASS_WEIGHT: Record<Exclude<ClassSort, "" | "code">, (row: ClassCounts) => number> = {
  dismissal: row => row.decided + row.expected,
  high: row => row.highRisk + row.verifyRequired,
  monitoring: row => row.monitoring,
  notContacted: row => row.total - row.contacted,
};

/** The class table by one column: names from A, counts from the largest. */
export function sortClasses<T extends ClassCounts>(rows: T[], key: ClassSort) {
  if (!key) return rows;
  const code = (row: T) => row.classCode || row.classId;
  return [...rows].sort((a, b) => (key === "code" ? 0 : CLASS_WEIGHT[key](b) - CLASS_WEIGHT[key](a)) || code(a).localeCompare(code(b)));
}

const LEVEL_NAMES: Record<string, string> = { HIGH_RISK_OR_VERIFY: "Nguy cơ cao", MONITORING: "Cần chú ý" };

/**
 * The line under the list's heading. A level or term filter narrows the list, so the totals of the whole list would
 * mislead. `termOnly` students have no warning to mark, so they are counted apart from the contact progress.
 */
export function queueCountLine({ level, signal = "", matched, total, contacted, termOnly = 0, termLabel = "" }: {
  level: string; signal?: string; matched: number | null; total: number; contacted: number; termOnly?: number; termLabel?: string;
}) {
  if (!level && !signal) {
    return `${total} sinh viên cần liên hệ · Đã liên hệ ${classProgress(contacted, total)}${termOnly ? ` · thêm ${termOnly} em chỉ có việc của ${termLabel}` : ""}`;
  }
  const filtered = `Đang lọc ${[level && `mức ${LEVEL_NAMES[level] ?? level}`,
    signal && `việc kỳ này “${SIGNAL_FILTERS.find(item => item.value === signal)?.label ?? signal}”`].filter(Boolean).join(", ")}`;
  return matched === null ? filtered : `${filtered}: ${matched} sinh viên khớp bộ lọc`;
}

export const chipLabel = (label: string, count: number, narrowed: string) => narrowed ? label : `${label} (${count})`;

/** The API lets the class advisor and an administrator tap; the faculty board only reads. */
export const canMarkContact = (role: string | undefined, can: (permission: string[]) => boolean) =>
  (role === "SYSTEM_ADMIN" || role === "CLASS_ADVISOR") && can(["academic_warning.action.update"]);
