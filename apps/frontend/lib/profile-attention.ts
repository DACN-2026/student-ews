import { contactLine } from "./warning-queue";
import type { ProfileWarningReason } from "./student-warning-view";
import { unsaidSignals, type StudentSignalsResponse } from "./term-signals";
import { profileTermLines, warningSequenceText, type StudentWarningSequenceView } from "./warning-sequence";
import { reasonGroups } from "./warning-reason-groups";

/** `urgent` names only what cannot wait; everything else is read in the warning tab. */
export type ActionPanel = { loading: boolean; failed: string[]; urgent: string[]; quiet: { tone: "ok" | "neutral"; text: string } | null };

type Input = {
  /** Undefined while loading, null when it could not be fetched. */
  sequence: StudentWarningSequenceView | null | undefined;
  signals: StudentSignalsResponse | null | undefined;
  /** The state of the stored evaluation. */
  warning: { state: string | null; failed: boolean; loading?: boolean };
  frozen: "LEFT" | "SUSPENDED" | null;
  openCase: boolean;
  caseFailed: boolean;
};

const RISK_STATES = ["HIGH_RISK", "VERIFY_REQUIRED", "MONITORING"];

function quietLine({ sequence, warning, frozen, openCase, caseFailed }: Input, failed: string[]): ActionPanel["quiet"] {
  const neutral = (text: string) => ({ tone: "neutral" as const, text });
  if (frozen) return neutral(frozen === "LEFT" ? "Đã rời lớp nên không theo dõi tiếp." : "Đang nghỉ học tạm thời nên không theo dõi việc mới.");
  if (failed.length || caseFailed) return neutral("Chưa kết luận được vì còn phần chưa tải được.");
  if (openCase) return neutral("Không có cảnh báo hay tín hiệu mới. Sinh viên vẫn nằm trong danh sách cần liên hệ.");
  if (warning.state !== "NORMAL" && warning.state !== "PARTIAL_NO_RISK") {
    return neutral("Chưa thấy việc cần xử lý, nhưng kết quả đánh giá chưa đủ dữ liệu.");
  }
  const chain = sequence ? warningSequenceText(sequence).headline : "";
  if (chain === "Chưa đủ căn cứ" || chain === "Chưa có kỳ để xét") {
    return neutral(`Chưa thấy việc cần xử lý. Chuỗi cảnh báo: ${chain.toLowerCase()}.`);
  }
  return { tone: "ok", text: "Không có việc cần xử lý." };
}

/** Whether the overview has anything to point at, and what in it cannot wait. */
export function actionPanel(input: Input): ActionPanel {
  const { sequence, signals, warning, frozen, caseFailed } = input;
  const loading = sequence === undefined || signals === undefined || Boolean(warning.loading);
  const failed = [sequence === null && "chuỗi cảnh báo", signals === null && "tín hiệu trong kỳ",
    warning.failed && "kết quả đánh giá", caseFailed && "tình trạng liên hệ"].filter(Boolean) as string[];

  const chain = !frozen && sequence ? warningSequenceText(sequence).badge : null;
  // The chain signals repeat the chain, and a frozen record is not judged again.
  const listed = (signals?.signals ?? []).filter(signal => !((chain || frozen) && signal.code.startsWith("CHAIN_")));
  // A signal is one sentence; what follows its first colon is detail for the tab.
  const urgent = [...(chain && sequence!.sequence!.status === "DISMISSAL_RISK" ? [chain] : []),
    ...listed.filter(signal => signal.level === "URGENT").map(signal => signal.text.split(": ")[0])];
  const something = Boolean(chain) || listed.length > 0 || (!frozen && RISK_STATES.includes(warning.state ?? ""));

  return { loading, failed, urgent, quiet: loading || something ? null : quietLine(input, failed) };
}

/** The lines of the warning tab: one a body of evidence, and one a thing to see to in the term in progress. */
export function warningCounts(reasons: ProfileWarningReason[], signals: StudentSignalsResponse | null | undefined,
  sequence: StudentWarningSequenceView | null | undefined, frozen: boolean) {
  const termSignals = !frozen && signals?.watched ? unsaidSignals(signals.signals, reasons) ?? [] : [];
  // The line the tab adds for a past chain counts beside other things, never as a thing of its own.
  const termCount = termSignals.length ? profileTermLines(termSignals, sequence ?? null, frozen).length : 0;
  return { reasonCount: reasonGroups(reasons, "").length, termCount, termLabel: signals?.term?.label };
}

/** Whether the student has been contacted about the term now assessed. */
export function contactState(item: { interventionStatus: string; contactedAt?: string | null; contactedByName?: string | null }) {
  if (item.interventionStatus === "RESOLVED") return { text: "Hồ sơ đã hoàn tất", overdue: false };
  return { text: contactLine({ contactedAt: item.contactedAt ?? null, contactedByName: item.contactedByName ?? null }) ?? "Chưa liên hệ", overdue: false };
}
