import { formatDate } from "./dates";
import { INTERVENTION_STATUS_LABELS } from "./intervention-workflow";
import { WARNING_STATE_LABELS } from "./student-warning-view";
import type { StudentSignalsResponse, TermSignal } from "./term-signals";
import { warningSequenceText, type StudentWarningSequenceView } from "./warning-sequence";

export type ActionTone = "red" | "amber" | "slate";
export type ActionRow = { key: string; tone: ActionTone; title: string; detail: string; evidence?: string[] };
export type ActionPanel = { loading: boolean; failed: string[]; rows: ActionRow[]; quiet: { tone: "ok" | "neutral"; text: string } | null };

type Input = {
  /** Undefined while loading, null when it could not be fetched. */
  sequence: StudentWarningSequenceView | null | undefined;
  signals: StudentSignalsResponse | null | undefined;
  /** The stored evaluation: its state and the titles of what it found. */
  warning: { state: string | null; reasons: string[]; failed: boolean; loading?: boolean };
  frozen: "LEFT" | "SUSPENDED" | null;
  openCase: boolean;
  caseFailed: boolean;
};

const SIGNAL_TONES: Record<TermSignal["level"], ActionTone> = { URGENT: "red", ATTENTION: "amber", NOTE: "slate" };
const RISK_TONES: Record<string, ActionTone> = { HIGH_RISK: "red", VERIFY_REQUIRED: "red", MONITORING: "amber" };

/** A signal is one sentence; what follows its first colon is the detail. */
function signalRow(signal: TermSignal): ActionRow {
  const [title, ...rest] = signal.text.split(": ");
  return { key: signal.code, tone: SIGNAL_TONES[signal.level], title, detail: rest.join(": ") };
}

function chainRow(view: StudentWarningSequenceView): ActionRow | null {
  const text = warningSequenceText(view);
  if (!text.badge) return null;
  const unknown = view.insufficientTermLabels.length ? `${view.insufficientTermLabels.join(", ")}: chưa đủ căn cứ.` : "";
  return {
    key: "chain", tone: view.sequence!.status === "DISMISSAL_RISK" ? "red" : "amber", title: text.badge,
    detail: [`Chuỗi cảnh báo: ${text.headline}.`, unknown].filter(Boolean).join(" "),
    evidence: text.notes.filter(note => note !== unknown),
  };
}

/** The two debt signals describe the same credits. */
function mergeDebt(rows: ActionRow[]) {
  const total = rows.find(row => row.key === "DEBT_NEAR_LIMIT");
  const open = rows.find(row => row.key === "DEBT_NOT_REGISTERED");
  if (!total || !open) return rows.map(row => row === total || row === open ? { ...row, key: "debt" } : row);
  const merged: ActionRow = { key: "debt", tone: total.tone, title: [total.title, total.detail].filter(Boolean).join(": "),
    detail: [open.title, open.detail].filter(Boolean).join(": ") };
  return rows.filter(row => row !== total).map(row => row === open ? merged : row);
}

function quietLine({ sequence, warning, frozen, openCase, caseFailed }: Input, failed: string[]): ActionPanel["quiet"] {
  const neutral = (text: string) => ({ tone: "neutral" as const, text });
  if (frozen) return neutral(frozen === "LEFT" ? "Đã rời lớp nên không theo dõi tiếp." : "Đang nghỉ học tạm thời nên không theo dõi việc mới.");
  if (failed.length || caseFailed) return neutral("Chưa kết luận được vì còn phần chưa tải được.");
  if (openCase) return neutral("Không có cảnh báo hay tín hiệu mới. Hồ sơ hỗ trợ vẫn đang mở.");
  if (warning.state !== "NORMAL" && warning.state !== "PARTIAL_NO_RISK") {
    return neutral("Chưa thấy việc cần xử lý, nhưng kết quả đánh giá chưa đủ dữ liệu.");
  }
  const chain = sequence ? warningSequenceText(sequence).headline : "";
  if (chain === "Chưa đủ căn cứ" || chain === "Chưa có kỳ để xét") {
    return neutral(`Chưa thấy việc cần xử lý. Chuỗi cảnh báo: ${chain.toLowerCase()}.`);
  }
  return { tone: "ok", text: "Không có việc cần xử lý." };
}

/** What a staff member has to act on for this student, each thing said once. */
export function actionPanel(input: Input): ActionPanel {
  const { sequence, signals, warning, frozen, caseFailed } = input;
  const loading = sequence === undefined || signals === undefined || Boolean(warning.loading);
  const failed = [sequence === null && "chuỗi cảnh báo", signals === null && "tín hiệu trong kỳ",
    warning.failed && "kết quả đánh giá", caseFailed && "hồ sơ hỗ trợ"].filter(Boolean) as string[];

  const chain = !frozen && sequence ? chainRow(sequence) : null;
  // The chain signals repeat the chain row, and a frozen record is not judged again.
  const listed = (signals?.signals ?? []).filter(signal => !((chain || frozen) && signal.code.startsWith("CHAIN_")));
  const rows = [...(chain ? [chain] : []), ...mergeDebt(listed.map(signalRow))];
  const risk = !frozen && !chain && warning.state ? RISK_TONES[warning.state] : undefined;
  if (risk) rows.unshift({ key: "evaluation", tone: risk, title: WARNING_STATE_LABELS[warning.state!], detail: [...new Set(warning.reasons)].join("; ") });

  return { loading, failed, rows, quiet: loading || rows.length ? null : quietLine(input, failed) };
}

/** Where the follow-up of the support case stands. */
export function supportLine(item: { interventionStatus: string; nextFollowUpAt: string | null; overdue?: boolean }) {
  if (item.interventionStatus === "RESOLVED") return { text: "Hồ sơ hỗ trợ đã hoàn tất", overdue: false };
  const status = INTERVENTION_STATUS_LABELS[item.interventionStatus] || "Chưa xử lý";
  if (!item.nextFollowUpAt) return { text: `${status}, chưa đặt lịch theo dõi`, overdue: false };
  const date = formatDate(item.nextFollowUpAt);
  return item.overdue ? { text: `${status}, quá hạn theo dõi từ ${date}`, overdue: true } : { text: `${status}, hẹn theo dõi ${date}`, overdue: false };
}

/** A student with nothing to follow up gets one line instead of a card. */
export const isOneLine = (panel: ActionPanel, openSupport: boolean) =>
  !panel.loading && !panel.rows.length && !panel.failed.length && !openSupport;
