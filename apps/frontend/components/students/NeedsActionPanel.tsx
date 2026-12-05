import { Check } from "lucide-react";
import { isOneLine, type ActionPanel, type ActionTone } from "@/lib/profile-attention";
import { getLegalInfo } from "@/lib/warning-rule-details";

const sequenceRule = getLegalInfo({ reasonCode: "ACADEMIC_WARNING_SEQUENCE_REVIEW" });
const TITLE_TONES: Record<ActionTone, string> = { red: "text-red-700", amber: "text-amber-800", slate: "text-slate-900" };
const link = "shrink-0 cursor-pointer py-1 max-md:min-h-11 text-xs font-semibold text-emerald-800 underline underline-offset-2";

/** The one place on the overview that says what has to be done for this student. */
export default function NeedsActionPanel({ panel, evaluationLabel, evaluationTerm, previous, support, hasDebtCourses, canRecord, onRecord, onOpenWarnings, onRetry }: {
  panel: ActionPanel;
  /** Level of the stored evaluation and the term it was made for; no level while it is not known. */
  evaluationLabel: string | null; evaluationTerm: string | null;
  /** A frozen record keeps its last result for reading only. */
  previous: boolean;
  support: { text: string; overdue: boolean; open: boolean } | null;
  hasDebtCourses: boolean; canRecord: boolean;
  onRecord: () => void; onOpenWarnings: () => void; onRetry: () => void;
}) {
  const explained = panel.rows.some(row => row.key === "evaluation");
  const evaluation = evaluationLabel && [`${previous ? "Kết quả trước đó" : "Đánh giá"}${evaluationTerm ? ` ${evaluationTerm}` : ""}`, explained ? "" : evaluationLabel].filter(Boolean).join(": ");
  const quiet = panel.quiet && <p className={`flex items-center gap-1.5 text-xs font-semibold ${panel.quiet.tone === "ok" ? "text-emerald-800" : "text-slate-700"}`}>
    {panel.quiet.tone === "ok" && <Check size={14} aria-hidden="true" />}{panel.quiet.text}
  </p>;

  if (isOneLine(panel, Boolean(support?.open))) return (
    <section aria-label="Cần xử lý" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1">
      {quiet}
      {evaluation && <span className="text-xs text-slate-600">{evaluation}</span>}
    </section>
  );

  return (
    <section aria-labelledby="needs-action-title" className="flex min-w-0 flex-col divide-y divide-slate-100 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-5 shadow-xs">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pb-3 pt-5">
        <h2 id="needs-action-title" className="text-base font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>Cần xử lý</h2>
        {evaluation && <span className="text-xs text-slate-600">{evaluation}</span>}
      </div>
      {panel.loading && <p className="py-3 text-xs text-slate-600" role="status">Đang tải…</p>}
      {panel.failed.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs text-red-700" role="alert">
        <span>Chưa tải được {panel.failed.join(", ")}.</span>
        <button type="button" onClick={onRetry} className={link}>Thử lại</button>
      </div>}
      {panel.rows.length > 0 && <ul className="divide-y divide-slate-100">
        {panel.rows.map(row => <li key={row.key} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3 text-xs leading-5">
          <div className="min-w-0 flex-1 basis-64">
            <p className={`text-sm font-semibold ${TITLE_TONES[row.tone]}`}>{row.title}</p>
            {row.detail && <p className="text-slate-600">{row.detail}</p>}
            {row.evidence && <details className="text-slate-600">
              <summary className="cursor-pointer py-1 max-md:min-h-11 font-semibold text-emerald-800">Xem căn cứ</summary>
              {row.evidence.map(note => <p key={note}>{note}</p>)}
              <p className="mt-1">QĐ 600 và TB 1270: {sequenceRule.summary}</p>
            </details>}
          </div>
          {row.key === "debt" && hasDebtCourses && <button type="button" onClick={onOpenWarnings} className={link}>Xem môn</button>}
          {row.key === "evaluation" && <button type="button" onClick={onOpenWarnings} className={link}>Xem tiêu chí</button>}
        </li>)}
      </ul>}
      {quiet && <div className="py-3">{quiet}</div>}
      {/* Stays at the foot of the card when the chart beside it is taller. */}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 py-3">
        <span className={`text-xs font-semibold ${support?.overdue ? "text-red-700" : "text-slate-700"}`}>{support?.text ?? (panel.failed.length || panel.loading ? "" : "Chưa có hồ sơ hỗ trợ")}</span>
        {canRecord
          ? <button type="button" onClick={onRecord} className="cursor-pointer rounded-lg bg-slate-900 px-4 py-2 max-md:min-h-11 text-xs font-semibold text-white transition hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-600">Ghi nhận can thiệp</button>
          : <button type="button" onClick={onOpenWarnings} className={link}>Xem cảnh báo và hỗ trợ</button>}
      </div>
    </section>
  );
}
