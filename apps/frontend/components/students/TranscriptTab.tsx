"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import LoadingState from "@/components/ui/LoadingState";
import { apiFetch, invalidateApiCache } from "@/lib/api-client";
import { readApiJson } from "@/lib/api-data";
import TermHistory from "./TermHistory";

const StudentProgressDetail = dynamic(() => import("@/components/training-progress/StudentProgressDetail"), { loading: () => <LoadingState variant="detail" label="Đang tải bảng điểm…" /> });

type Timeline = Parameters<typeof TermHistory>[0];
const VIEWS = [["terms", "Theo học kỳ đã học"], ["program", "Theo chương trình đào tạo"]] as const;

export default function TranscriptTab({ studentId }: { studentId: string }) {
  const [view, setView] = useState<(typeof VIEWS)[number][0]>("terms");
  const [data, setData] = useState<Timeline | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const body = await readApiJson<Timeline>(await apiFetch(`/api/v1/students/${studentId}/timeline`));
        if (active) setData(body);
      } catch (failure) {
        if (active) setError(failure instanceof Error ? failure.message : "Không thể tải bảng điểm theo học kỳ.");
      }
    })();
    return () => { active = false; };
  }, [studentId, attempt]);

  const retry = () => { invalidateApiCache(); setError(""); setAttempt(value => value + 1); };

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Cách xem bảng điểm" className="flex flex-wrap gap-2">
        {VIEWS.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)} className={`rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${view === key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{label}</button>
        ))}
      </div>
      {view === "program" ? <StudentProgressDetail studentId={studentId} showStudentHeader={false} view="transcript" />
        : error ? (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
            {error}
            <button type="button" onClick={retry} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button>
          </div>
        ) : data ? <TermHistory terms={data.terms} unscoped={data.unscoped} />
          : <LoadingState variant="detail" label="Đang tải bảng điểm theo học kỳ…" />}
    </div>
  );
}
