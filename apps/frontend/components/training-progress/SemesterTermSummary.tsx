import React from "react";
import { decimal } from "@/lib/format-number";
import { shortTerm } from "@/lib/term-choice";
import type { TermSummary } from "@/lib/term-transcript";

const gpa = (value: number | null) => value == null ? "—" : decimal(value, 2);

/** The figures the School closed a term with; a blank one stays a dash. */
export default function SemesterTermSummary({ summary }: { summary: TermSummary }) {
  const figures = [
    ["Điểm TB học kỳ (hệ 10)", gpa(summary.gpa10)],
    ["Điểm TB học kỳ (hệ 4)", gpa(summary.gpa4)],
    ["Điểm TB tích lũy (hệ 10)", gpa(summary.cumulativeGpa10)],
    ["Điểm TB tích lũy (hệ 4)", gpa(summary.cumulativeGpa4)],
    // The School's classification follows the cumulative GPA and is carried into terms without a result.
    ["Xếp loại tích lũy", summary.classificationName || "—"],
    ["Điểm rèn luyện", summary.conductScore == null ? "—" : String(summary.conductScore)],
  ];
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
      <p className="text-xs font-bold text-slate-800">Tổng kết {shortTerm(summary.termCode, summary.academicYear)}{summary.termCode === "HK03" ? " (hè)" : ""}</p>
      {summary.gpa4 == null && summary.gpa10 == null && <p className="mt-1 text-xs text-slate-600">Trường chưa tổng kết điểm học kỳ này.</p>}
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3 lg:grid-cols-6">
        {figures.map(([label, value]) => (
          <div key={label} className="flex flex-col justify-between gap-0.5">
            <dt className="text-slate-500">{label}</dt>
            <dd className="font-mono text-sm font-bold text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
