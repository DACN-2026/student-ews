import React from "react";
import { formatTermParam, type TermOption, type TermState } from "@/lib/term-choice";

type Props = {
  id: string; label: string; options: TermOption[]; value: string; state: TermState;
  onChange: (value: string) => void; onRetry: () => void;
};

const termName = (option: TermOption) => option.isSummer ? "Học kỳ hè" : `Học kỳ ${Number(option.termCode.slice(-1))}`;

/** The one term selector shared by the dashboard, progress, warning and graduation pages. */
export default function TermSelect({ id, label, options, value, state, onChange, onRetry }: Props) {
  const years = [...new Set(options.map(option => option.academicYear))];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select id={id} aria-label={label} value={value} disabled={state === "loading"} onChange={event => onChange(event.target.value)}
        className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] disabled:opacity-60">
        <option value="">Mới nhất</option>
        {years.map(year => (
          <optgroup key={year} label={year.replace("-", "–")}>
            {options.filter(option => option.academicYear === year).map(option => (
              <option key={option.id} value={formatTermParam(option)}>{termName(option)} · {year.replace("-", "–")}</option>
            ))}
          </optgroup>
        ))}
      </select>
      {state === "failed" && (
        <p role="alert" className="text-xs text-amber-800">
          Chưa tải được danh sách học kỳ.
          <button type="button" onClick={onRetry} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button>
        </p>
      )}
    </div>
  );
}
