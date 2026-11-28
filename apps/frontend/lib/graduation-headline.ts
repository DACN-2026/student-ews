export type ForecastHeadline = { text: string; tone: "action" | "ok" | "pending" };

// Same wording as the status labels of the graduation list.
const STATUS_HEADLINES: Record<string, ForecastHeadline> = {
  PENDING_GRADE: { text: "Đang hoàn thiện, chờ điểm", tone: "pending" },
  PENDING_REQUIREMENT: { text: "Chờ bổ sung điều kiện", tone: "pending" },
  NOT_ELIGIBLE: { text: "Còn thiếu", tone: "action" },
};

/** Only the saved result may say the programme is met; an empty action list is not enough. */
export function forecastHeadline(input: {
  actionCount: number; isOngoing: boolean; finalStatus?: string | null; remainingCredits: number | null;
}): ForecastHeadline {
  if (input.actionCount > 0) return { text: `Có ${input.actionCount} yêu cầu cần xử lý`, tone: "action" };
  if (input.isOngoing) return { text: "Không có yêu cầu tồn đọng từ kỳ trước", tone: "ok" };
  if (input.finalStatus === "EXPECTED_ELIGIBLE") return { text: "Đạt yêu cầu chương trình", tone: "ok" };
  const status = STATUS_HEADLINES[input.finalStatus || ""] || { text: "Cần kiểm tra điều kiện", tone: "action" };
  const missing = input.remainingCredits ?? 0;
  return missing > 0 ? { text: `${status.text} · còn thiếu ${missing} tín chỉ`, tone: status.tone } : status;
}
