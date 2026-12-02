export type ProgressStatus = "ON_TRACK" | "BEHIND" | "UNKNOWN";

const VIEWS = {
  ON_TRACK: { label: "Đáp ứng yêu cầu đến mốc", tone: "good" },
  BEHIND: { label: "Chậm tiến độ", tone: "bad" },
  UNKNOWN: { label: "Chưa thể kết luận", tone: "unknown" },
} as const;

/**
 * The list names the status and leaves the figures to the columns beside it.
 * Only "cannot conclude" gives its reason, since no column explains that.
 */
export function progressStatusView(status: ProgressStatus | undefined, reason?: string) {
  const view = VIEWS[status ?? "UNKNOWN"] ?? VIEWS.UNKNOWN;
  return { label: view.label, tone: view.tone, reason: view.tone === "unknown" ? reason ?? "" : "" };
}
