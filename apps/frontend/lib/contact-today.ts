import { canRecordSupport } from "./intervention-queue";

/** The two lists the dashboard counts, and the screen that shows each one in full. */
export const CONTACT_OVERDUE_PATH = "/api/v1/academic-warnings/interventions?overdue=true&pageSize=1";
export const CONTACT_URGENT_PATH = "/api/v1/academic-warnings/signals?level=URGENT&pageSize=1";
export const CONTACT_OVERDUE_LINK = "/reports?tab=queue&overdue=true";
export const CONTACT_URGENT_LINK = "/reports?tab=signals&level=URGENT";

type Viewer = { role?: string; className?: string | null } | null | undefined;

/** Only for people who contact students themselves; an advisor without a class has nobody to contact. */
export function canSeeContactToday(user: Viewer, can: (permission: string | string[]) => boolean) {
  if (!user || (user.role === "CLASS_ADVISOR" && !user.className)) return false;
  return can("academic_warning.read") && canRecordSupport(user.role, can);
}

/** An empty list means nobody only when the term being watched is known. */
export const urgentEmptyText = (data: { term: object | null } | null) => data && !data.term
  ? "Chưa xác định được học kỳ đang học nên chưa có tín hiệu." : "Không có tín hiệu khẩn.";

export const readCaseLink = (query: string) => ({ overdue: new URLSearchParams(query).get("overdue") === "true" });
