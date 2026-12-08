"use client";

import { useEffect, useState } from "react";
import { apiFetch, invalidateApiCache } from "@/lib/api-client";
import { readApiJson } from "@/lib/api-data";
import { accountOption, replaceAdvisor, replaceConfirmText, type AdvisorAssignments } from "@/lib/advisor-assignment";
import Modal from "@/components/ui/Modal";
import LoadingState from "@/components/ui/LoadingState";

/** Rendered only while the dialog is open, so it loads fresh data each time. */
function AssignmentTable({ termId, onBusy, onChanged }: { termId: string; onBusy: (busy: boolean) => void; onChanged: () => void }) {
  const [data, setData] = useState<AdvisorAssignments | null>(null);
  const [error, setError] = useState("");
  const [busyClass, setBusyClass] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ classId: string; message: string } | null>(null);
  const [saved, setSaved] = useState<string[]>([]);
  const [asking, setAsking] = useState<{ classId: string; userId: string | null; text: string } | null>(null);

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    apiFetch("/api/v1/academic-warnings/advisor-assignments")
      .then(response => readApiJson<AdvisorAssignments>(response))
      .then(result => { if (current) setData(result); })
      .catch(failure => { if (current) setError(failure instanceof Error ? failure.message : "Không tải được danh sách lớp. Hãy thử lại."); });
    return () => { current = false; };
  }, [attempt]);

  async function choose(classId: string, userId: string | null) {
    setBusyClass(classId); setRowError(null); setAsking(null); onBusy(true);
    setSaved(current => current.filter(id => id !== classId));
    try {
      await readApiJson(await apiFetch(`/api/v1/academic-warnings/advisor-assignments/${classId}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId, academicTermId: termId }),
      }));
      setData(current => current && replaceAdvisor(current, classId, userId));
      setSaved(current => [...current, classId]);
      invalidateApiCache(); onChanged();
    } catch (failure) {
      setRowError({ classId, message: failure instanceof Error ? failure.message : "Không lưu được. Hãy thử lại." });
    } finally { setBusyClass(null); onBusy(false); }
  }

  const pick = (classId: string, userId: string | null) => {
    const text = data && replaceConfirmText(data, classId, userId);
    if (text) setAsking({ classId, userId, text }); else void choose(classId, userId);
  };

  if (error) return <p role="alert" className="text-xs text-red-700">{error} <button type="button" onClick={() => { setError(""); setAttempt(value => value + 1); }} className="cursor-pointer font-semibold underline underline-offset-2">Thử lại</button></p>;
  if (!data) return <LoadingState variant="page" label="Đang tải danh sách lớp…" />;
  if (!data.classes.length) return <p className="text-xs text-slate-600">Chưa có lớp nào đang được theo dõi.</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full text-left text-xs">
        <thead><tr className="border-b border-slate-200 bg-slate-50/80 text-slate-500">
          <th scope="col" className="px-3 py-3 font-semibold">Lớp</th>
          <th scope="col" className="px-3 py-3 text-center font-semibold">Sinh viên</th>
          <th scope="col" className="px-3 py-3 font-semibold">Cố vấn học tập</th>
        </tr></thead>
        <tbody className="divide-y divide-slate-100">
          {data.classes.map(item => (
            <tr key={item.classId}>
              <th scope="row" className="px-3 py-2.5 font-semibold text-slate-800">{item.classCode}</th>
              <td className="px-3 py-2.5 text-center font-mono">{item.studentCount}</td>
              <td className="px-3 py-2.5">
                <select aria-label={`Cố vấn lớp ${item.classCode}`} value={asking?.classId === item.classId ? asking.userId ?? "" : item.advisorUserId ?? ""} disabled={busyClass !== null}
                  onChange={event => pick(item.classId, event.target.value || null)}
                  className="max-md:min-h-10 w-full max-w-sm cursor-pointer rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700 disabled:cursor-wait disabled:opacity-60">
                  <option value="">Chưa có cố vấn</option>
                  {data.advisors.map(account => {
                    const option = accountOption(account, item.classCode);
                    return <option key={account.id} value={account.id} disabled={option.disabled}>{option.label}</option>;
                  })}
                </select>
                {asking?.classId === item.classId && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-800">
                    <span role="alert">{asking.text}</span>
                    <button type="button" onClick={() => void choose(item.classId, asking.userId)} className="max-md:min-h-10 cursor-pointer rounded-lg bg-[var(--color-primary)] px-3 py-1.5 font-semibold text-white hover:opacity-90">Đồng ý</button>
                    <button type="button" onClick={() => setAsking(null)} className="max-md:min-h-10 cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50">Giữ nguyên</button>
                  </div>
                )}
                {saved.includes(item.classId) && asking?.classId !== item.classId && <p role="status" className="mt-1 text-xs font-semibold text-emerald-700">✓ Đã lưu</p>}
                {rowError?.classId === item.classId && <p role="alert" className="mt-1 text-xs text-red-700">{rowError.message}</p>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The Faculty board and administrators choose the account that looks after each class; a choice is saved at once. */
export default function AdvisorAssignmentDialog({ isOpen, termId, onClose, onChanged }: {
  isOpen: boolean; termId: string; onClose: () => void; onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Phân công cố vấn học tập" maxWidth="3xl" busy={busy}
      footer={<button type="button" disabled={busy} onClick={onClose} className="max-md:min-h-10 cursor-pointer rounded-xl bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:cursor-wait disabled:opacity-50">Xong</button>}
      description="Chọn tài khoản phụ trách từng lớp. Chọn xong là lưu ngay. Tài khoản chỉ xem được lớp mình phụ trách. Lớp mới mỗi năm học cần chọn lại; tài khoản mới tạo ở trang Phân quyền.">
      {isOpen && <AssignmentTable termId={termId} onBusy={setBusy} onChanged={onChanged} />}
    </Modal>
  );
}
