import { EARLY_WARNING_CASE_TYPE, SUPERSEDED_EARLY_WARNING_CASE_TYPE } from "./warning-case-types";

const STATUS_NAMES: Record<string, string> = {
  OPEN: "Chưa xử lý", IN_PROGRESS: "Đang xử lý", ESCALATED: "Đang xử lý", REOPENED: "Đang xử lý", RESOLVED: "Hoàn tất",
};
const TYPE_NAMES: Record<string, string> = {
  EARLY_WARNING_INTERVENTION: "Hồ sơ cảnh báo sớm", REMINDER: "Nhắc nhở", DIRECT_COUNSELING: "Tư vấn trực tiếp",
  CONTACT: "Liên hệ sinh viên", STUDY_PLAN_GUIDANCE: "Hướng dẫn kế hoạch học tập", OTHER: "Khác",
};
/** What people did. Lines the system writes on its own are left out of the printed log. */
const EVENT_NAMES: Record<string, string> = {
  ASSIGNED: "Phân công người phụ trách", REASSIGNED: "Đổi người phụ trách", STATUS_CHANGED: "Đổi trạng thái",
  INTERVENTION_RECORDED: "Ghi nhận hỗ trợ", FOLLOW_UP_SCHEDULED: "Đặt lịch theo dõi", NOTE_ADDED: "Thêm ghi chú",
  CASE_RESOLVED: "Hoàn tất hồ sơ", CASE_REOPENED: "Mở lại hồ sơ",
};

export const supportStatusName = (status: string) => STATUS_NAMES[status] ?? "Chưa xác định";
export const supportTypeName = (type: string) => TYPE_NAMES[type] ?? "Ghi chú hỗ trợ";

export function supportDateTime(value: Date | string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

export type SupportAction = { id: string; caseType: string | null; actionType: string; status: string; note: string; actorName: string | null; createdAt: Date };
export type SupportEvent = { id: string; warningActionId: string; eventType: string; actorUserId: string | null; systemGenerated: boolean; details: unknown; createdAt: Date };

function eventDetail(event: SupportEvent, names: Map<string, string>) {
  const details = (event.details && typeof event.details === "object" ? event.details : {}) as Record<string, unknown>;
  const text = (key: string) => typeof details[key] === "string" ? (details[key] as string).trim() : "";
  if (event.eventType === "STATUS_CHANGED") return `${supportStatusName(text("from"))} → ${supportStatusName(text("to"))}`;
  if (event.eventType === "INTERVENTION_RECORDED") {
    return [
      supportTypeName(text("interventionType")),
      text("occurredAt") && `Thực hiện ${supportDateTime(text("occurredAt"))}`,
      ...new Set([text("content"), text("note")].filter(Boolean)),
      text("result"),
    ].filter(Boolean).join(" · ");
  }
  if (event.eventType === "FOLLOW_UP_SCHEDULED") {
    return text("nextFollowUpAt") ? supportDateTime(text("nextFollowUpAt")) : "Đã xóa lịch theo dõi";
  }
  if (event.eventType === "NOTE_ADDED") return text("note") || text("content");
  return names.get(text("assignedUserId")) ?? "";
}

/** A student's support history as it is printed: newest first, in Vietnamese. */
export function supportLog(actions: SupportAction[], events: SupportEvent[], names: Map<string, string>) {
  const newest = <T extends { createdAt: Date }>(rows: T[]) => [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const lines: Array<{ title: string; detail: string }> = [];
  for (const action of newest(actions)) {
    if (action.caseType === SUPERSEDED_EARLY_WARNING_CASE_TYPE) continue;
    if (action.caseType !== EARLY_WARNING_CASE_TYPE) {
      lines.push({
        title: [supportDateTime(action.createdAt), supportTypeName(action.actionType), supportStatusName(action.status), action.actorName].filter(Boolean).join(" · "),
        detail: action.note,
      });
      continue;
    }
    // Closing or reopening writes both a status change and its own line; the latter is enough.
    const done = newest(events.filter(event => event.warningActionId === action.id && !event.systemGenerated && EVENT_NAMES[event.eventType]
      && !(event.eventType === "STATUS_CHANGED" && ["RESOLVED", "REOPENED"].includes(String((event.details as { to?: unknown } | null)?.to)))));
    lines.push({
      title: `${supportTypeName(action.actionType)} · ${supportStatusName(action.status)}`,
      detail: done.length ? "" : "Chưa ghi nhận hoạt động hỗ trợ.",
    });
    for (const event of done) {
      lines.push({
        title: `${supportDateTime(event.createdAt)} · ${EVENT_NAMES[event.eventType]} · ${(event.actorUserId && names.get(event.actorUserId)) || "Người dùng"}`,
        detail: eventDetail(event, names),
      });
    }
  }
  return lines;
}
