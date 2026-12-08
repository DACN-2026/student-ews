import { AlertTriangle, Check } from "lucide-react";
import type { ActionPanel } from "@/lib/profile-attention";

const LEVEL_COLORS: Record<string, string> = { HIGH_RISK: "text-red-700", VERIFY_REQUIRED: "text-red-700", MONITORING: "text-amber-800" };
const link = "cursor-pointer text-xs font-semibold text-[var(--color-primary)] underline underline-offset-2 max-md:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]";
const button = "shrink-0 cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 max-md:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]";

/** On the overview: that there is a warning and how much of it, so that it is read and handled in one place, the warning tab. */
export default function NeedsActionPanel({ panel, evaluationState, evaluationLabel, evaluationTerm, previous, reasonCount, termCount, termLabel, support, canContact, onOpenWarnings, onRetry }: {
  panel: ActionPanel;
  /** Level of the stored evaluation and the term it was made for; no level while it is not known. */
  evaluationState: string | null; evaluationLabel: string | null; evaluationTerm: string | null;
  /** A frozen record keeps its last result for reading only. */
  previous: boolean;
  /** How many lines the warning tab has under its reasons and under the term in progress. */
  reasonCount: number; termCount: number; termLabel?: string;
  support: { text: string; open: boolean } | null;
  canContact: boolean;
  onOpenWarnings: () => void; onRetry: () => void;
}) {
  const heading = <>
    {evaluationLabel && <span className={`text-sm font-bold ${previous ? "text-slate-700" : LEVEL_COLORS[evaluationState ?? ""] ?? "text-slate-700"}`}>{evaluationLabel}</span>}
    {evaluationLabel && (previous || evaluationTerm) && <span className="text-xs text-slate-500">{[previous ? "kết quả trước đó" : "đánh giá", evaluationTerm].filter(Boolean).join(" ")}</span>}
  </>;
  // "Nothing to do" is not said over a list of reasons.
  const quiet = panel.quiet && !(reasonCount && panel.quiet.tone === "ok") && <p className={`flex items-center gap-1.5 text-xs font-semibold ${panel.quiet.tone === "ok" ? "text-emerald-800" : "text-slate-700"}`}>
    {panel.quiet.tone === "ok" && <Check size={14} aria-hidden="true" />}{panel.quiet.text}
  </p>;

  if (!panel.loading && !panel.failed.length && panel.quiet && !reasonCount && !termCount && !support?.open) return (
    <section aria-label="Cảnh báo học tập" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1">
      {quiet}
      <span className="flex items-baseline gap-2">{heading}</span>
    </section>
  );

  const counts = [reasonCount > 0 && `${reasonCount} lý do cảnh báo`, termCount > 0 && `${termCount} việc ở ${termLabel ?? "kỳ này"}`].filter(Boolean).join(", ");
  const summary = [counts, support?.text].filter(Boolean).join(". ");

  return (
    <section aria-labelledby="warning-summary-title" className="flex min-w-0 flex-col gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-5 py-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1 text-xs leading-5">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="warning-summary-title" className="text-base font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>Cảnh báo học tập</h2>
          {heading}
        </div>
        {panel.urgent.map(text => <p key={text} className="flex items-start gap-1.5 text-sm font-semibold text-slate-900">
          <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-red-700" /><span>{text}</span>
        </p>)}
        {quiet}
        {panel.loading ? <p className="text-slate-600" role="status">Đang tải…</p> : summary && <p className="text-slate-600">{summary}</p>}
        {panel.failed.length > 0 && <p className="text-red-700" role="alert">Chưa tải được {panel.failed.join(", ")}. <button type="button" onClick={onRetry} className={link}>Thử lại</button></p>}
      </div>
      <button type="button" onClick={onOpenWarnings} className={`${button} self-start sm:self-center`}>{canContact ? "Xem chi tiết và liên hệ" : "Xem chi tiết"}</button>
    </section>
  );
}
