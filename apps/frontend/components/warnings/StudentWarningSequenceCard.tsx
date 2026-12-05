"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { readApiJson } from "@/lib/api-data";
import { warningSequenceText, type StudentWarningSequenceView } from "@/lib/warning-sequence";
import { getLegalInfo } from "@/lib/warning-rule-details";

const sequenceRule = getLegalInfo({ reasonCode: "ACADEMIC_WARNING_SEQUENCE_REVIEW" });

export default function StudentWarningSequenceCard({ studentId, frozen }: { studentId: string; frozen?: boolean }) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; view: StudentWarningSequenceView | null } | null>(null);
  const key = `${studentId}:${attempt}`;

  useEffect(() => {
    const controller = new AbortController();
    apiFetch(`/api/v1/academic-warnings/students/${encodeURIComponent(studentId)}/sequence`, { signal: controller.signal })
      .then((response) => readApiJson<StudentWarningSequenceView>(response))
      .then((view) => { if (!controller.signal.aborted) setLoaded({ key, view }); })
      .catch(() => { if (!controller.signal.aborted) setLoaded({ key, view: null }); });
    return () => controller.abort();
  }, [studentId, key]);

  // A response for another student or an earlier attempt is not shown.
  const current = loaded?.key === key ? loaded : null;
  const text = current?.view ? warningSequenceText(current.view) : null;

  return (
    <section aria-label="Chuỗi cảnh báo học tập" className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-5 py-3 shadow-xs">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Chuỗi cảnh báo học tập</h2>
        {!current && <span className="text-xs text-slate-500" role="status">Đang tải…</span>}
        {current && !current.view && (
          <span className="flex items-center gap-2 text-xs text-red-700" role="alert">
            Chưa tải được chuỗi cảnh báo.
            <button type="button" onClick={() => setAttempt((value) => value + 1)} className="cursor-pointer font-semibold underline underline-offset-2">Thử lại</button>
          </span>
        )}
        {text && <strong className="text-sm text-slate-900">{text.headline}</strong>}
        {text?.badge && (
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${frozen ? "bg-slate-100 text-slate-700" : current?.view?.sequence?.status === "DISMISSAL_RISK" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>
            {text.badge}
          </span>
        )}
      </div>
      {text && frozen && <p className="mt-1 text-xs leading-5 text-slate-600">Kết quả giữ lại để tra cứu; hiện không xét tiếp.</p>}
      {text && text.notes.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-xs leading-5 text-slate-600">
          {text.notes.map((note) => <li key={note}>{note}</li>)}
        </ul>
      )}
      {current?.view?.sequence && (
        <details className="mt-1 text-xs leading-5 text-slate-600">
          <summary className="cursor-pointer py-1 max-md:min-h-11 font-semibold text-emerald-800">Căn cứ: QĐ 600 và TB 1270</summary>
          <p>{sequenceRule.summary}</p>
        </details>
      )}
    </section>
  );
}
