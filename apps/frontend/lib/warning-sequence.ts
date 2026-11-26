/** Response of GET /api/v1/academic-warnings/students/{id}/sequence (fields the profile reads). */
export type StudentWarningSequenceView = {
  sequence: {
    official: number; provisional: number; level: number;
    status: "NONE" | "ATTENTION" | "DISMISSAL_RISK";
    endTermOutcome: "BREACHED" | "NOT_BREACHED" | "UNRESOLVED" | null;
  } | null;
  lastIssuedTermLabel: string | null;
  evaluatedTermLabel: string | null;
  insufficientTermLabels: string[];
  appealedTermLabels: string[];
};

export function warningSequenceText(view: StudentWarningSequenceView) {
  const sequence = view.sequence;
  const official = sequence?.official ? `${sequence.official} lần theo quyết định` : "";
  const provisional = sequence?.provisional ? "1 dự kiến" : "";
  // Across a term without evidence the provisional result sits beside the decided count, not added to it.
  const unlinked = Boolean(sequence?.official && sequence.provisional && sequence.level < sequence.official + sequence.provisional);
  // Unknown is a separate state: it is never worded as "no warnings".
  const headline = (unlinked ? `${official}; ${provisional} chưa cộng dồn` : [official, provisional].filter(Boolean).join(" + "))
    || (!sequence || view.insufficientTermLabels.length ? "Chưa đủ căn cứ" : "Không có cảnh báo liên tiếp");
  const level = sequence?.status === "ATTENTION" ? "Cần chú ý" : sequence?.status === "DISMISSAL_RISK" ? "Nguy cơ buộc thôi học" : null;
  const badge = level && sequence?.provisional ? `${level} (tính cả dự kiến)` : level;
  const notes: string[] = [];
  if (sequence?.official) notes.push(`Quyết định gần nhất tính đến ${view.lastIssuedTermLabel}.`);
  if (sequence?.provisional) notes.push(`${view.evaluatedTermLabel}: hệ thống tính chạm tiêu chí Điều 18. Dự kiến, chưa phải quyết định.`);
  if (sequence?.endTermOutcome === "NOT_BREACHED") notes.push(`${view.evaluatedTermLabel}: hệ thống tính không chạm tiêu chí Điều 18, chưa có quyết định. Chuỗi hiện tại: 0.`);
  else if (view.insufficientTermLabels.length) notes.push(`${view.insufficientTermLabels.join(", ")}: chưa đủ căn cứ.`);
  if (unlinked) notes.push("Còn kỳ chưa đủ căn cứ ở giữa nên dự kiến không cộng vào chuỗi.");
  if (view.appealedTermLabels.length) notes.push(`Đã cứu xét: ${view.appealedTermLabels.join(", ")}.`);
  return { headline, badge, notes };
}
