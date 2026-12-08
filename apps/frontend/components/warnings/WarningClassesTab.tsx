"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { advisorGapText } from "@/lib/intervention-queue";
import { classProgress, sortClasses, type ClassSort } from "@/lib/warning-queue";
import { useAuthStore } from "@/stores/authStore";
import AdvisorAssignmentDialog from "./AdvisorAssignmentDialog";
import type { QueueSummary } from "./WarningQueueTab";

/** Theo lớp: the classes with their counts, and who looks after each one. For the Faculty board and administrators. */
export default function WarningClassesTab({ termId, termLabel, summary, onOpenClass, onChanged }: {
  termId: string; termLabel: string; summary: QueueSummary | null; onOpenClass: (classCode: string) => void; onChanged: () => void;
}) {
  const { can } = useAuthStore();
  const [assigning, setAssigning] = useState(false);
  const byClass = summary?.byClass ?? [];
  const gap = advisorGapText(summary?.classesWithoutAdvisor ?? []);
  const canAssign = can("academic_warning.case.assign");
  const [sort, setSort] = useState<ClassSort>("");
  const header = (key: ClassSort, label: string, align = "text-center") => (
    <th scope="col" aria-sort={sort !== key ? undefined : key === "code" ? "ascending" : "descending"} className={`px-2 sm:px-4 py-3.5 ${align}`}>
      <button type="button" onClick={() => setSort(sort === key ? "" : key)} className="max-md:min-h-10 cursor-pointer font-semibold uppercase tracking-wider max-sm:tracking-normal hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-lime-700">
        {label}<span aria-hidden="true">{sort !== key ? " ⇅" : key === "code" ? " ▲" : " ▼"}</span>
      </button>
    </th>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {gap ? <p role="status" className="min-w-0 flex-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">{gap}</p> : <p className="text-xs text-slate-600">Sau điểm {termLabel} · chọn một lớp để xem sinh viên của lớp.</p>}
        {canAssign && (
          <>
            <button type="button" onClick={() => setAssigning(true)} className="max-md:min-h-10 shrink-0 cursor-pointer rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700">Phân công cố vấn</button>
            <AdvisorAssignmentDialog isOpen={assigning} termId={termId} onClose={() => setAssigning(false)} onChanged={onChanged} />
          </>
        )}
      </div>
      {byClass.length > 0 ? (
        <section aria-label="Theo lớp" className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500">
                {header("code", "Lớp", "text-left")}
                {header("dismissal", "Cần xét thôi học")}
                {header("high", "Nguy cơ cao")}
                {header("monitoring", "Cần chú ý")}
                {header("notContacted", "Đã liên hệ")}
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {sortClasses(byClass, sort).map(group => {
                  const code = group.classCode || group.classId;
                  return (
                    <tr key={group.classId} onClick={() => onOpenClass(code)} className="cursor-pointer hover:bg-slate-50/80">
                      <th scope="row" className="px-2 sm:px-4 py-3.5 font-semibold text-slate-800"><button type="button" onClick={(event) => { event.stopPropagation(); onOpenClass(code); }} className="inline-flex max-md:min-h-10 cursor-pointer items-center gap-1 text-left underline-offset-2 hover:underline">{code}<ChevronRight size={16} aria-hidden="true" className="shrink-0 text-slate-500" /></button></th>
                      <td className="px-2 sm:px-4 py-3.5 text-center font-mono">{group.decided + group.expected ? <span className="font-bold text-slate-900">{group.decided}{group.expected ? <span className="font-normal text-slate-500"> (+{group.expected} dự kiến)</span> : null}</span> : <span className="text-slate-600">0</span>}</td>
                      <td className="px-2 sm:px-4 py-3.5 text-center font-mono font-bold text-red-700">{group.highRisk + group.verifyRequired}</td>
                      <td className="px-2 sm:px-4 py-3.5 text-center font-mono font-bold text-amber-700">{group.monitoring}</td>
                      <td className="px-2 sm:px-4 py-3.5 text-center font-mono">{classProgress(group.contacted, group.total)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : <p className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-600">Chưa có lớp nào có sinh viên cần liên hệ trong kỳ này.</p>}
    </div>
  );
}
