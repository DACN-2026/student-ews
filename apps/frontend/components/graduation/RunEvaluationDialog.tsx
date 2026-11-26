"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { toast } from "@/components/ui/Toast";
import { apiFetch } from "@/lib/api-client";
import { defaultGroupKey, groupKey, groupOptionLabel, runTerms, type RunGroup, type RunYear } from "@/lib/graduation-run-options";

type Notice = { code?: string; message?: string };
type Check = { canRun?: boolean; blockers?: Notice[]; warnings?: Notice[]; dataReadiness?: { missingGpa?: number } | null };

const selectClass = "h-9 w-full rounded-xl border border-slate-300 bg-white px-3 font-medium outline-none focus:border-lime-500 disabled:opacity-60";

/** Updates the graduation forecast of one existing group. Mounted only while
 * open, so every opening starts from the group on screen and the current term. */
export default function RunEvaluationDialog({ years, viewed, onClose, onDone }: {
  years: RunYear[];
  viewed?: { cohortId: string; trainingProgramId: string } | null;
  onClose: () => void;
  onDone: () => Promise<void> | void;
}) {
  const terms = useMemo(() => runTerms(years), [years]);
  const [termChoice, setTermChoice] = useState("");
  const termId = termChoice || (terms.find((term) => term.isCurrent) ?? terms[0])?.id || "";

  const [loaded, setLoaded] = useState<{ termId: string; items: RunGroup[]; error?: string } | null>(null);
  useEffect(() => {
    if (!termId) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await apiFetch(`/api/v1/graduation-evaluations/groups?assessmentAcademicTermId=${termId}`, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message || "Không thể tải danh sách nhóm sinh viên.");
        if (!controller.signal.aborted) setLoaded({ termId, items: data.items || [] });
      } catch (error) {
        if (!controller.signal.aborted) setLoaded({ termId, items: [], error: error instanceof Error ? error.message : "Không thể tải danh sách nhóm sinh viên." });
      }
    })();
    return () => controller.abort();
  }, [termId]);

  const current = loaded?.termId === termId ? loaded : null;
  const groups = current?.items ?? [];
  const [groupChoice, setGroupChoice] = useState("");
  const selectedKey = groups.some((group) => groupKey(group) === groupChoice) ? groupChoice : defaultGroupKey(groups, viewed);
  const group = groups.find((item) => groupKey(item) === selectedKey);
  const cohortId = group?.cohortId;
  const trainingProgramId = group?.trainingProgramId;

  const scope = `${termId}|${selectedKey}`;
  const [checked, setChecked] = useState<{ scope: string; result?: Check; error?: string } | null>(null);
  useEffect(() => {
    if (!cohortId || !trainingProgramId) return;
    const controller = new AbortController();
    const requested = `${termId}|${groupKey({ cohortId, trainingProgramId })}`;
    void (async () => {
      try {
        const response = await apiFetch("/api/v1/graduation-evaluations/preview", {
          method: "POST", headers: { "content-type": "application/json" }, signal: controller.signal,
          body: JSON.stringify({ cohortId, trainingProgramId, assessmentAcademicTermId: termId }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message || "Không thể kiểm tra dữ liệu.");
        if (!controller.signal.aborted) setChecked({ scope: requested, result: data });
      } catch (error) {
        if (!controller.signal.aborted) setChecked({ scope: requested, error: error instanceof Error ? error.message : "Không thể kiểm tra dữ liệu." });
      }
    })();
    return () => controller.abort();
  }, [termId, cohortId, trainingProgramId]);

  const check = checked?.scope === scope ? checked : null;
  const [running, setRunning] = useState(false);
  const canRun = Boolean(group && check?.result?.canRun) && !running;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canRun || !cohortId || !trainingProgramId) return;
    setRunning(true);
    try {
      const response = await apiFetch("/api/v1/graduation-evaluations", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ cohortId, trainingProgramId, assessmentAcademicTermId: termId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || "Không thể chạy đánh giá.");
      toast.success("Đã cập nhật dự kiến tốt nghiệp.");
      onClose();
      await onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể chạy đánh giá.");
      setRunning(false);
    }
  };

  const missingGpa = check?.result?.dataReadiness?.missingGpa ?? 0;
  const failure = current?.error || check?.error;
  const empty = current && !current.error && !groups.length;

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Cập nhật dự kiến tốt nghiệp"
      description="Tính lại điều kiện tốt nghiệp của một nhóm sinh viên theo dữ liệu hiện có."
      maxWidth="lg"
    >
      <form onSubmit={submit} className="space-y-4 text-xs">
        <label className="block">
          <span className="mb-1 block font-bold text-slate-700">Nhóm sinh viên</span>
          <select value={selectedKey} onChange={(event) => setGroupChoice(event.target.value)} disabled={!groups.length || running} className={selectClass}>
            {!current && <option value="">Đang tải nhóm sinh viên…</option>}
            {empty && <option value="">Không có nhóm sinh viên</option>}
            {groups.map((item) => (
              <option key={groupKey(item)} value={groupKey(item)}>{groupOptionLabel(item)}</option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block font-bold text-slate-700">Tính đến học kỳ</span>
          <select value={termId} onChange={(event) => setTermChoice(event.target.value)} disabled={!terms.length || running} className={selectClass}>
            {terms.map((term) => (
              <option key={term.id} value={term.id}>{term.label}</option>
            ))}
          </select>
        </label>

        <div role="status" className="space-y-1.5">
          {failure ? (
            <p className="flex gap-1.5 font-semibold text-rose-700"><AlertTriangle size={14} className="shrink-0" />{failure}</p>
          ) : empty ? (
            <p className="text-slate-600">Không có nhóm sinh viên nào trong phạm vi của bạn ở học kỳ này.</p>
          ) : !check ? (
            <p className="text-slate-500">Đang kiểm tra dữ liệu…</p>
          ) : check.result?.canRun ? (
            <p className="flex gap-1.5 font-semibold text-emerald-700"><CheckCircle2 size={14} className="shrink-0" />Sẵn sàng chạy.</p>
          ) : (
            <p className="font-semibold text-rose-700">Chưa thể chạy đánh giá.</p>
          )}
          {check?.result?.blockers?.map((item, index) => (
            <p key={`blocker-${index}`} className="flex gap-1.5 text-rose-700"><AlertTriangle size={13} className="mt-0.5 shrink-0" />{item.message || "Dữ liệu chưa hợp lệ."}</p>
          ))}
          {check?.result?.canRun && missingGpa > 0 && (
            <p className="flex gap-1.5 text-amber-700"><Info size={13} className="mt-0.5 shrink-0" />{missingGpa} sinh viên chưa có GPA tích lũy.</p>
          )}
          {check?.result?.canRun && check.result.warnings?.map((item, index) => (
            <p key={`warning-${index}`} className="flex gap-1.5 text-amber-700"><Info size={13} className="mt-0.5 shrink-0" />{item.message || "Cần lưu ý dữ liệu đầu vào."}</p>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
          <button type="button" onClick={onClose} className="cursor-pointer rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Hủy</button>
          <button type="submit" disabled={!canRun} className="cursor-pointer rounded-xl bg-lime-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-lime-700 disabled:cursor-not-allowed disabled:opacity-50">
            {running ? "Đang chạy…" : group ? `Chạy cho ${group.studentCount} sinh viên` : "Chạy đánh giá"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
