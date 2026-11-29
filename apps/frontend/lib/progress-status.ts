export type ProgressStatus = "ON_TRACK" | "BEHIND" | "UNKNOWN";

const VIEWS = {
  ON_TRACK: { label: "Đáp ứng yêu cầu đến mốc", tone: "good" },
  BEHIND: { label: "Chậm tiến độ", tone: "bad" },
  UNKNOWN: { label: "Chưa thể kết luận", tone: "unknown" },
} as const;

/** A reason is only worth a line when the answer is not "on track". */
export function progressStatusView(status: ProgressStatus | undefined, reason?: string) {
  const view = VIEWS[status ?? "UNKNOWN"] ?? VIEWS.UNKNOWN;
  return { label: view.label, tone: view.tone, reason: view.tone === "good" ? "" : reason ?? "" };
}
