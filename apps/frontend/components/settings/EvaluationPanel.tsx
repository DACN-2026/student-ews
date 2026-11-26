"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import RunEvaluationDialog from "@/components/graduation/RunEvaluationDialog";
import RunWarningDialog, { type WarningRunOutcome } from "@/components/warnings/RunWarningDialog";
import { apiFetch } from "@/lib/api-client";
import { type RunYear } from "@/lib/graduation-run-options";
import { useAuthStore } from "@/stores/authStore";

const sectionClass = "space-y-3 rounded-xl border border-slate-200 bg-white p-5 sm:p-6";
const buttonClass = "inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700 disabled:cursor-not-allowed disabled:opacity-50";
const linkClass = "font-semibold underline underline-offset-4";

function WarningCard() {
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<WarningRunOutcome | null>(null);
  return <section className={sectionClass} aria-labelledby="evaluate-warning-title">
    <div><h2 id="evaluate-warning-title" className="font-semibold text-slate-900">Cảnh báo học tập</h2>
      <p className="mt-1.5 text-xs leading-5 text-slate-600">Đánh giá lại một học kỳ chính, dùng sau khi đổi ngưỡng hoặc khi cần chốt điểm. Sau “Cập nhật dữ liệu”, học kỳ đã chốt điểm có thay đổi được tính lại tự động.</p></div>
    <button type="button" className={buttonClass} onClick={() => { setOutcome(null); setOpen(true); }}>Cập nhật đánh giá cảnh báo</button>
    {outcome && <p role="status" className={`rounded-lg px-3 py-3 text-sm leading-6 ${outcome.failed ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-800"}`}>
      {outcome.message} <Link href="/reports" className={linkClass}>Xem Cảnh báo học tập</Link></p>}
    {open && <RunWarningDialog onClose={() => setOpen(false)} onDone={setOutcome} />}
  </section>;
}

function GraduationCard() {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [years, setYears] = useState<RunYear[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await apiFetch("/api/v1/academic-years?pageSize=100", { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message || "Không thể tải danh sách học kỳ.");
        if (!controller.signal.aborted) { setError(""); setYears(Array.isArray(data.items) ? data.items : data); }
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Không thể tải danh sách học kỳ.");
      }
    })();
    return () => controller.abort();
  }, [attempt]);

  return <section className={sectionClass} aria-labelledby="evaluate-graduation-title">
    <div><h2 id="evaluate-graduation-title" className="font-semibold text-slate-900">Dự kiến tốt nghiệp</h2>
      <p className="mt-1.5 text-xs leading-5 text-slate-600">Tính lại một nhóm sinh viên đến một học kỳ. Sau “Cập nhật dữ liệu” có thay đổi, các nhóm đủ dữ liệu ở kỳ hiện tại được tính tự động.</p></div>
    <button type="button" className={buttonClass} disabled={!years} onClick={() => { setDone(false); setOpen(true); }}>Cập nhật dự kiến tốt nghiệp</button>
    {error && <p role="alert" className="text-sm text-red-700">{error}
      <button type="button" onClick={() => { setError(""); setAttempt((value) => value + 1); }} className={`ml-2 ${linkClass}`}>Thử lại</button></p>}
    {done && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-3 text-sm leading-6 text-emerald-800">Đã cập nhật dự kiến tốt nghiệp. <Link href="/graduation-forecast" className={linkClass}>Xem Dự kiến tốt nghiệp</Link></p>}
    {open && years && <RunEvaluationDialog years={years} onClose={() => setOpen(false)} onDone={() => setDone(true)} />}
  </section>;
}

export default function EvaluationPanel() {
  const { can } = useAuthStore();
  return <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
    <header><h1 className="text-2xl font-bold tracking-tight text-slate-900">Đánh giá</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Tính lại kết quả khi cần. Các trang Cảnh báo học tập và Dự kiến tốt nghiệp dùng để xem kết quả.</p></header>
    {can("academic_warning.calculate") && <WarningCard />}
    {can("graduation.evaluate") && <GraduationCard />}
  </div>;
}
