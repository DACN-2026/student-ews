import { interventionHistoryDetails, type WarningHistoryEvent } from "./warning-history";

export const SUPPORT_TYPES = [
  ["CONTACT", "Liên hệ sinh viên"],
  ["DIRECT_COUNSELING", "Tư vấn trực tiếp"],
  ["REMINDER", "Nhắc nhở"],
  ["STUDY_PLAN_GUIDANCE", "Hướng dẫn kế hoạch học tập"],
  ["OTHER", "Khác"],
] as const;

/** What people recorded about a student, newest contact first. The profile and the open case may both hold an event. */
export function supportLogEntries(...sources: Array<WarningHistoryEvent[] | undefined>) {
  const events = new Map(sources.flatMap(source => source ?? [])
    .filter(event => event.eventType === "INTERVENTION_RECORDED").map(event => [event.id, event]));
  return [...events.values()].map(event => {
    const details = interventionHistoryDetails(event);
    return {
      id: event.id, type: details.typeLabel, occurredAt: details.occurredAt,
      day: new Date(details.occurredAt).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }), note: details.note, result: details.legacyResult,
      author: event.actor?.displayName || "Người dùng",
    };
  }).sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
}

export const localDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** Today is sent as this moment: its midnight UTC would still be ahead before 07:00 here. */
export const supportLogOccurredAt = (day: string, now: Date) => day === localDay(now) ? now.toISOString() : `${day}T00:00:00.000Z`;
