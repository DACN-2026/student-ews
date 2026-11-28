"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { readApiJson } from "@/lib/api-data";
import { forecastLines, SIGNAL_LEVEL_LABELS, SIGNAL_LEVEL_STYLES, signalFreshness, type StudentSignalsResponse } from "@/lib/term-signals";

/** Support signals of the term in progress, kept apart from the results of finished terms. */
export default function StudentTermSignalsCard({ studentId }: { studentId: string }) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; view: StudentSignalsResponse | null } | null>(null);
  const key = `${studentId}:${attempt}`;

  useEffect(() => {
    const controller = new AbortController();
    apiFetch(`/api/v1/academic-warnings/students/${encodeURIComponent(studentId)}/signals`, { signal: controller.signal })
      .then((response) => readApiJson<StudentSignalsResponse>(response))
      .then((view) => { if (!controller.signal.aborted) setLoaded({ key, view }); })
      .catch(() => { if (!controller.signal.aborted) setLoaded({ key, view: null }); });
    return () => controller.abort();
  }, [studentId, key]);

  // A response for another student or an earlier attempt is not shown.
  const current = loaded?.key === key ? loaded : null;
  const view = current?.view ?? null;
  // Students who left their class are not followed in the term in progress.
  if (view && !view.watched) return null;
  const title = view?.term ? `Tín hiệu trong kỳ ${view.term.label}` : "Tín hiệu trong kỳ";
  const forecast = forecastLines(view?.forecast ?? null, view?.signals);

  return (
    <section aria-label="Tín hiệu trong kỳ" className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] px-5 py-3 shadow-xs">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">{title}</h2>
        {!current && <span className="text-xs text-slate-500" role="status">Đang tải…</span>}
        {current && !view && (
          <span className="flex items-center gap-2 text-xs text-red-700" role="alert">
            Chưa tải được tín hiệu.
            <button type="button" onClick={() => setAttempt((value) => value + 1)} className="cursor-pointer font-semibold underline underline-offset-2">Thử lại</button>
          </span>
        )}
        {view && <span className="text-xs text-slate-500">{signalFreshness(view.dataUpdatedAt)}</span>}
      </div>
      {view && (
        <div className="mt-1.5 space-y-1.5 text-xs leading-5 text-slate-700">
          {!view.term ? <p>Chưa xác định được học kỳ đang học.</p>
            : view.signals.length === 0 ? <p>Chưa ghi nhận tín hiệu nào.</p> : (
              <ul className="space-y-1">
                {view.signals.map((signal) => (
                  <li key={signal.code} className="flex items-start gap-2">
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 font-semibold ${SIGNAL_LEVEL_STYLES[signal.level]}`}>{SIGNAL_LEVEL_LABELS[signal.level]}</span>
                    <span>{signal.text}</span>
                  </li>
                ))}
              </ul>
            )}
          {forecast.length > 0 && (
            <ul className="space-y-0.5 text-slate-600">
              {forecast.map((line) => <li key={line}>{line}</li>)}
            </ul>
          )}
          {view.phone && (
            <p>Số điện thoại: <a href={`tel:${view.phone}`} className="font-mono font-semibold underline-offset-2 hover:underline">{view.phone}</a></p>
          )}
        </div>
      )}
    </section>
  );
}
