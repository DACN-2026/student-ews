// Shared with the warning queue and the student profile. The API enforces transitions and class scope.
export type WarningBusinessStatus = "NORMAL" | "PARTIAL_NO_RISK" | "MONITORING" | "HIGH_RISK" | "VERIFY_REQUIRED" | "INSUFFICIENT_DATA" | "NOT_APPLICABLE";
export type InterventionStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "ESCALATED" | "REOPENED";
export const INTERVENTION_STATUS_LABELS: Record<string, string> = {
  OPEN: "Chưa xử lý", IN_PROGRESS: "Đang xử lý", RESOLVED: "Hoàn tất",
  ESCALATED: "Đang xử lý", REOPENED: "Đang xử lý",
};
export const INTERVENTION_TYPE_LABELS: Record<string, string> = {
  REMINDER: "Nhắc nhở", DIRECT_COUNSELING: "Tư vấn trực tiếp", CONTACT: "Liên hệ sinh viên",
  STUDY_PLAN_GUIDANCE: "Hướng dẫn kế hoạch học tập", OTHER: "Khác",
};
export const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  OPEN: ["IN_PROGRESS"], IN_PROGRESS: ["RESOLVED"], ESCALATED: ["IN_PROGRESS"],
  RESOLVED: ["REOPENED"], REOPENED: ["RESOLVED"],
};
export const TRANSITION_ACTION_LABELS: Record<string, string> = {
  IN_PROGRESS: "Bắt đầu xử lý", RESOLVED: "Đánh dấu hoàn tất",
  ESCALATED: "Chuyển cấp trên", REOPENED: "Mở lại can thiệp",
};
/** The value a datetime-local field starts with. A date that has passed is not offered again. */
export function followUpPrefill(next: string | null | undefined, now = new Date()) {
  const date = next ? new Date(next) : null;
  if (!date || !(date.getTime() > now.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export function hasSupportDraft(state: { formOpen: boolean; note: string; followUpOpen: boolean; followUpDate: string; followUpStart: string }) {
  return state.formOpen && state.note.trim() !== "" || state.followUpOpen && state.followUpDate !== state.followUpStart;
}
/** Still open, and the newest assessment no longer warns about the student. */
export function isBackToNormal(status: string, latestBusinessStatus?: string | null) {
  return status !== "RESOLVED" && (latestBusinessStatus === "NORMAL" || latestBusinessStatus === "PARTIAL_NO_RISK");
}
/** Such a case has nothing left to follow up, so it may also be closed straight away. */
export function interventionTransitions(status: string, latestBusinessStatus?: string | null) {
  const next = ALLOWED_TRANSITIONS[status] || [];
  return isBackToNormal(status, latestBusinessStatus) && !next.includes("RESOLVED") ? [...next, "RESOLVED"] : next;
}
