import type { TermSignal } from "./term-signals";

export type SequenceTermEntry = { termId: string; label: string; kind: "DECISION" | "PROVISIONAL" | "LEAVE"; appealed: boolean };

/** Response of GET /api/v1/academic-warnings/students/{id}/sequence (fields the screens read). */
export type StudentWarningSequenceView = {
  sequence: {
    official: number; provisional: number; level: number; threshold: 2 | 3;
    status: "NONE" | "ATTENTION" | "DISMISSAL_RISK";
    endTermOutcome: "BREACHED" | "NOT_BREACHED" | "UNRESOLVED" | null;
    terms?: SequenceTermEntry[];
  } | null;
  lastIssuedTermLabel: string | null;
  evaluatedTermLabel: string | null;
  insufficientTermLabels: string[];
  appealedTermLabels: string[];
  arrivedTermLabel?: string | null;
};

const SEQUENCE_KINDS = {
  DECISION: "có quyết định cảnh báo",
  PROVISIONAL: "dự kiến do hệ thống tính, chưa có quyết định",
  LEAVE: "nghỉ học, không tính vào chuỗi",
};

/** One line for each term of the chain, oldest first. */
export function sequenceTermLines(terms: SequenceTermEntry[] | undefined) {
  return (terms ?? []).map(term => `${term.label}: ${SEQUENCE_KINDS[term.kind]}${term.appealed ? " (có quyết định cứu xét)" : ""}`);
}

/** The lines of "Kỳ này" on a profile: a chain the term signals leave out is added, so it is stated once. */
export function profileTermLines(signals: TermSignal[], view: StudentWarningSequenceView | null, frozen: boolean): TermSignal[] {
  const sequence = view?.sequence;
  if (!view || !sequence || !(sequence.official || sequence.provisional) || signals.some(signal => signal.code.startsWith("CHAIN_"))) return signals;
  const { headline, badge } = warningSequenceText(view);
  return [...signals, { code: "CHAIN_HISTORY", level: "NOTE", text: `${frozen ? "Lưu để tra cứu" : "Chuỗi cảnh báo"}: ${headline}${badge ? ` — ${badge}` : ""}` }];
}

export function warningSequenceText(view: StudentWarningSequenceView) {
  if (!view.sequence && view.arrivedTermLabel) return { headline: "Chưa có kỳ để xét", badge: null,
    notes: [`Chuyển trường đến từ ${view.arrivedTermLabel}, từ đó chưa có học kỳ chính nào kết thúc.`] };
  const sequence = view.sequence;
  const official = sequence?.official ? `${sequence.official} lần theo quyết định` : "";
  const provisional = sequence?.provisional ? "1 dự kiến" : "";
  // Across a term without evidence the provisional result sits beside the decided count, not added to it.
  const unlinked = Boolean(sequence?.official && sequence.provisional && sequence.level < sequence.official + sequence.provisional);
  // Unknown is a separate state: it is never worded as "no warnings".
  const headline = (unlinked ? `${official}; ${provisional} chưa cộng dồn` : [official, provisional].filter(Boolean).join(" + "))
    || (!sequence || view.insufficientTermLabels.length ? "Chưa đủ căn cứ" : "Không có cảnh báo liên tiếp");
  // Only the School's decisions place a student in the group; counting a system result makes it expected.
  const dismissal = !sequence || sequence.status !== "DISMISSAL_RISK" ? null
    : `${sequence.official >= sequence.threshold ? "Cần xét thôi học" : "Có thể bị xét thôi học"} (chưa phải quyết định thôi học)`;
  const attention = sequence?.status === "ATTENTION" ? sequence.provisional ? "Cần chú ý (tính cả dự kiến)" : "Cần chú ý" : null;
  const badge = dismissal || attention;
  const notes: string[] = [];
  if (sequence && (sequence.official || sequence.provisional)) {
    notes.push(`Mốc đang áp dụng: từ ${sequence.threshold} học kỳ liên tiếp (${sequence.threshold === 2 ? "Thông báo 1270" : "Quyết định 600"}).`);
  }
  if (sequence?.official) notes.push(`Quyết định gần nhất tính đến ${view.lastIssuedTermLabel}.`);
  if (sequence?.provisional) notes.push(`${view.evaluatedTermLabel}: hệ thống tính chạm tiêu chí Điều 18. Dự kiến, chưa phải quyết định.`);
  if (sequence?.endTermOutcome === "NOT_BREACHED") notes.push(`${view.evaluatedTermLabel}: hệ thống tính không chạm tiêu chí Điều 18, chưa có quyết định. Chuỗi hiện tại: 0.`);
  else if (view.insufficientTermLabels.length) notes.push(`${view.insufficientTermLabels.join(", ")}: chưa đủ căn cứ.`);
  if (unlinked) notes.push("Còn kỳ chưa đủ căn cứ ở giữa nên dự kiến không cộng vào chuỗi.");
  if (view.appealedTermLabels.length) notes.push(`Có quyết định cứu xét ở ${view.appealedTermLabels.join(", ")}; số lần cảnh báo không đổi.`);
  return { headline, badge, notes };
}
