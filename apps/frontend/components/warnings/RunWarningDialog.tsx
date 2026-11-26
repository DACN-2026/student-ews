"use client";

import { FormEvent, useEffect, useState } from "react";
import Modal from "@/components/ui/Modal";
import { apiFetch } from "@/lib/api-client";
import { latestFinalizedMainTermId, type WarningRunTerm } from "@/lib/warning-run-terms";

type RunContext = { terms: WarningRunTerm[]; policy: { name: string; version: number } | null };
export type WarningRunOutcome = { message: string; failed: number };

const ERROR_MESSAGES: Record<string, string> = {
  GRADES_NOT_FINALIZED: "Học kỳ chưa được xác nhận chốt điểm.",
  SUMMER_OFFICIAL_WARNING_NOT_ALLOWED: "Không thể chạy đợt cảnh báo chính thức cho kỳ hè.",
  QD600_POLICY_NOT_FOUND: "Không thể khởi tạo đợt đánh giá QĐ600 với cấu hình hiện tại.",
  FACULTY_SCOPE_UNAVAILABLE: "Tài khoản chưa được cấu hình phạm vi khoa.",
};
const message = (failure: unknown, fallback: string) => failure instanceof Error ? failure.message : fallback;

/** Evaluates the academic warnings of one main term. Mounted only while open;
 * it starts on the newest finalized term that is not the current one. */
export default function RunWarningDialog({ onClose, onDone }: {
  onClose: () => void;
  onDone: (outcome: WarningRunOutcome) => void;
}) {
  const [context, setContext] = useState<RunContext | null>(null);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [termChoice, setTermChoice] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await apiFetch("/api/v1/reports/academic-warnings?pageSize=20", { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message || "Không thể tải danh sách học kỳ.");
        if (controller.signal.aborted) return;
        setLoadError("");
        setContext({
          terms: (data.filterOptions?.terms || []).filter((term: WarningRunTerm) => !term.isSummer),
          policy: data.mode?.configuredPolicy || null,
        });
      } catch (failure) {
        if (!controller.signal.aborted) setLoadError(message(failure, "Không thể tải danh sách học kỳ."));
      }
    })();
    return () => controller.abort();
  }, [attempt]);

  const terms = context?.terms ?? [];
  const termId = termChoice ?? latestFinalizedMainTermId(terms);
  const term = terms.find((item) => item.value === termId) || null;
  const canRun = Boolean(term && (term.gradesFinalizedAt || confirmed)) && !running;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!term || !canRun) return;
    setRunning(true);
    setError("");
    try {
      const response = await apiFetch(`/api/v1/academic-warnings/terms/${term.value}/retry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmGradesFinalized: !term.gradesFinalizedAt }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(ERROR_MESSAGES[data?.error?.code] || data.error?.message || "Không thể khởi chạy đợt cảnh báo.");
      const evaluation = data.evaluation || data;
      onDone({
        failed: evaluation.failed || 0,
        message: evaluation.failed > 0
          ? `${term.label}: đã xử lý ${evaluation.scopeCount} phạm vi; ${evaluation.failed} phạm vi chưa thành công.`
          : `${term.label}: đã xử lý ${evaluation.scopeCount} phạm vi; hoàn tất ${evaluation.completed}, bỏ qua an toàn ${evaluation.skipped}.`,
      });
      onClose();
    } catch (failure) {
      setError(message(failure, "Lỗi khi chạy đợt cảnh báo."));
      setRunning(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={() => { if (!running) onClose(); }}
      title="Cập nhật đánh giá cảnh báo"
      description="Chọn học kỳ chính. Nếu kỳ chưa có tín hiệu chốt điểm, cần xác nhận rõ trước khi hệ thống đánh giá."
      maxWidth="md"
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
        {loadError && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {loadError}
            <button type="button" onClick={() => { setLoadError(""); setAttempt((value) => value + 1); }} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button>
          </div>
        )}

        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
          <div>
            <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-slate-500">Chính sách theo dõi sớm</span>
            <span className="text-sm font-semibold text-slate-900">{context?.policy ? `${context.policy.name} · Phiên bản ${context.policy.version}` : "Chính sách theo dõi đang cấu hình"}</span>
            <p className="mt-1 text-xs text-slate-500">QĐ600 là mốc đối chiếu học vụ. Các tín hiệu nội bộ phục vụ tư vấn và hỗ trợ sinh viên.</p>
          </div>
          <label className="block">
            <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-slate-500">Kỳ đánh giá</span>
            <select
              value={termId}
              disabled={!context || running}
              onChange={(event) => { setTermChoice(event.target.value); setConfirmed(false); setError(""); }}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-60"
            >
              <option value="">{context || loadError ? "Chọn học kỳ chính" : "Đang tải học kỳ…"}</option>
              {terms.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}{item.isCurrent ? " (kỳ hiện tại)" : ""}{item.gradesFinalizedAt ? " — Đã chốt điểm" : " — Chưa xác nhận chốt điểm"}
                </option>
              ))}
            </select>
          </label>
          {term?.gradesFinalizedAt && (
            <span className="block text-[11px] text-emerald-700">Đã chốt điểm lúc {new Date(term.gradesFinalizedAt).toLocaleString("vi-VN")}.</span>
          )}
        </div>

        {term && !term.gradesFinalizedAt && (
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900">
            <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-0.5 h-4 w-4 rounded border-amber-300 text-emerald-600 focus:ring-emerald-500" />
            <span><strong>Tôi xác nhận điểm của {term.label} đã được chốt chính thức.</strong> Thao tác này sẽ lưu thời điểm chốt điểm và tự động đánh giá toàn bộ sinh viên thuộc phạm vi Khoa.</span>
          </label>
        )}

        <div className="space-y-1 rounded-xl border border-blue-100 bg-blue-50/50 px-3.5 py-2.5 text-[11px] text-blue-800">
          <p>Đánh giá một phần. Hệ thống chỉ ghép khóa với chương trình đào tạo đã cấu hình cho chính khóa đó; không cần chạy riêng từng nhóm.</p>
          <p>Mục tiêu là phát hiện sớm nguy cơ theo khoản 1 Điều 18 để Khoa và Cố vấn học tập can thiệp kịp thời.</p>
          <p className="text-blue-600">Đợt đã hoàn tất không bị ghi đè. Phạm vi từng thất bại có thể được thử lại.</p>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-2">
          <button type="button" disabled={running} onClick={onClose} className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Hủy</button>
          <button type="submit" disabled={!canRun} className="cursor-pointer rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
            {running ? "Đang đánh giá…" : term && !term.gradesFinalizedAt ? "Xác nhận chốt điểm và đánh giá" : "Xác nhận chạy lại"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
