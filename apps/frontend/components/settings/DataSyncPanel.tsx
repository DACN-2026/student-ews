"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, invalidateApiCache } from "@/lib/api-client";
import { readApiJson } from "@/lib/api-data";
import {
  changedFields, countsSummary, DATA_UPDATED_EVENT, emptiedMessage, formatSyncTime, RECALCULATION_STEP_LABELS, shrinkMessage, syncStatusLabel,
  SYNC_ACTION_LABELS, tableLabel, type SyncChange, type SyncClass, type SyncMode, type SyncRun, type SyncStatus,
} from "@/lib/data-sync";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { LoadingIndicator } from "@/components/ui/LoadingState";

const sectionClass = "rounded-xl border border-slate-200 bg-white";
const primaryButton = "inline-flex min-h-11 items-center justify-center rounded-lg bg-lime-700 px-4 text-sm font-semibold text-white hover:bg-lime-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700 disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButton = "inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700 disabled:cursor-not-allowed disabled:opacity-50";
const statusClass: Record<SyncStatus, string> = {
  running: "bg-sky-50 text-sky-800", completed: "bg-emerald-50 text-emerald-800", failed: "bg-red-50 text-red-800",
  needs_confirmation: "bg-amber-50 text-amber-800", recalculation_failed: "bg-amber-50 text-amber-800",
};
const json = (body: unknown, method = "POST"): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const read = <T,>(path: string, signal?: AbortSignal) => apiFetch(path, { cache: "no-store", signal }).then(response => readApiJson<T>(response));
const message = (failure: unknown) => failure instanceof Error ? failure.message : "Không thể thực hiện. Vui lòng thử lại.";

function StatusBadge({ run }: { run: SyncRun }) {
  return <span className={`inline-flex rounded-md px-2 py-1 text-xs font-semibold ${statusClass[run.status]}`}>{syncStatusLabel(run.status, run.mode)}</span>;
}

/** What one run changed, table by table. */
function RunChanges({ run }: { run: SyncRun }) {
  const tables = Object.entries(run.summary.counts || {}).filter(([, counts]) => Object.values(counts).some(Boolean));
  const [table, setTable] = useState(tables[0]?.[0] || "");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ key: string; data: SyncChange[]; total: number; totalPages: number } | null>(null);
  const [error, setError] = useState("");
  const selected = table || tables[0]?.[0] || "";
  const key = `${run.id}|${selected}|${page}`;

  useEffect(() => {
    if (!selected || run.status === "running") return;
    const controller = new AbortController();
    void read<{ data: SyncChange[]; total: number; totalPages: number }>(`/api/v1/sync/runs/${run.id}/changes?table=${selected}&page=${page}&pageSize=20`, controller.signal)
      .then(data => { setResult({ key, ...data }); setError(""); })
      .catch(failure => { if (!controller.signal.aborted) setError(message(failure)); });
    return () => controller.abort();
  }, [run.id, run.status, selected, page, key]);

  if (!tables.length) return <p className="text-sm text-slate-600">{run.summary.changes === 0 ? "Dữ liệu trong hệ thống đã đúng với nguồn, không có thay đổi." : "Chưa có danh sách thay đổi."}</p>;
  const current = result?.key === key ? result : null;
  return <div className="space-y-3">
    <label className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700">Nhóm dữ liệu
      <select value={selected} onChange={event => { setTable(event.target.value); setPage(1); }} className="min-h-10 rounded-md border border-slate-300 bg-white px-2 text-sm font-normal text-slate-800">
        {tables.map(([name, counts]) => <option key={name} value={name}>{tableLabel(name)} — {countsSummary(counts)}</option>)}
      </select>
    </label>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {!current && !error ? <LoadingIndicator label="Đang tải thay đổi…" /> : current && <>
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-[36rem] text-left text-xs">
          <thead className="bg-slate-50 text-slate-600"><tr><th className="px-3 py-2 font-semibold">Thao tác</th><th className="px-3 py-2 font-semibold">Dòng dữ liệu</th><th className="px-3 py-2 font-semibold">Giá trị thay đổi</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{current.data.map(change => <tr key={change.id} className="align-top">
            <td className="whitespace-nowrap px-3 py-2 font-semibold text-slate-800">{SYNC_ACTION_LABELS[change.action]}</td>
            <td className="break-all px-3 py-2 text-slate-700">{change.naturalKey.split("|").join(" · ")}</td>
            <td className="px-3 py-2 text-slate-600">{changedFields(change).map(item => <p key={item.field} className="break-all">{item.label}: {item.before.slice(0, 120)} → {item.after.slice(0, 120)}</p>)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>{current.total} dòng · trang {page}/{Math.max(current.totalPages, 1)}</span>
        <span className="flex gap-2"><button type="button" className={secondaryButton} disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</button>
          <button type="button" className={secondaryButton} disabled={page >= current.totalPages} onClick={() => setPage(page + 1)}>Trang sau</button></span>
      </div>
    </>}
  </div>;
}

function ClassList({ disabled }: { disabled: boolean }) {
  const [saved, setSaved] = useState<SyncClass[] | null>(null);
  const [classes, setClasses] = useState<SyncClass[]>([]);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void read<SyncClass[]>("/api/v1/sync/classes", controller.signal).then(data => { setSaved(data); setClasses(data); })
      .catch(failure => { if (!controller.signal.aborted) setError(message(failure)); });
    return () => controller.abort();
  }, []);

  const dirty = saved !== null && JSON.stringify(saved) !== JSON.stringify(classes);
  function add(event: React.FormEvent) {
    event.preventDefault();
    const value = code.trim().toUpperCase();
    if (!/^[A-Z0-9]{3,16}$/.test(value) || !/K\d{2}/.test(value)) { setError("Mã lớp gồm chữ và số, có khoá, ví dụ ITK50A."); return; }
    if (classes.some(item => item.classCode === value)) { setError(`Lớp ${value} đã có trong danh sách.`); return; }
    setClasses([...classes, { classCode: value, isActive: true }].sort((a, b) => a.classCode.localeCompare(b.classCode)));
    setCode(""); setError(""); setNotice("");
  }
  async function save() {
    setSaving(true); setError(""); setNotice("");
    try {
      const data = await readApiJson<SyncClass[]>(await apiFetch("/api/v1/sync/classes", json({ classes }, "PUT")));
      setSaved(data); setClasses(data); setNotice("Đã lưu. Danh sách được dùng từ lần cập nhật tiếp theo.");
    } catch (failure) { setError(message(failure)); }
    finally { setSaving(false); }
  }

  return <section className={`${sectionClass} space-y-3 p-5 sm:p-6`} aria-labelledby="sync-classes-title">
    <div><h2 id="sync-classes-title" className="font-semibold text-slate-900">Lớp lấy từ nguồn</h2>
      <p className="mt-1.5 text-xs leading-5 text-slate-600">Cập nhật chỉ lấy sinh viên của các lớp được chọn. Bỏ chọn một lớp thì sinh viên lớp đó bị gỡ ở lần cập nhật sau và hệ thống sẽ hỏi xác nhận trước.</p></div>
    {saved === null && !error ? <LoadingIndicator label="Đang tải danh sách lớp…" /> : <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
      {classes.map(item => <li key={item.classCode}><label className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm text-slate-800">
        <input type="checkbox" checked={item.isActive} disabled={saving || disabled} className="size-4 accent-lime-700"
          onChange={event => { setClasses(classes.map(row => row.classCode === item.classCode ? { ...row, isActive: event.target.checked } : row)); setNotice(""); }} />{item.classCode}</label></li>)}
    </ul>}
    <form onSubmit={add} className="flex flex-wrap items-end gap-2">
      <label className="text-xs font-semibold text-slate-700">Thêm lớp
        <input value={code} onChange={event => setCode(event.target.value)} maxLength={16} placeholder="ITK50A" className="mt-1.5 block min-h-11 w-40 rounded-lg border border-slate-300 px-3 text-sm font-normal uppercase" /></label>
      <button type="submit" className={secondaryButton} disabled={!code.trim() || saving || disabled}>Thêm</button>
      <button type="button" className={primaryButton} onClick={save} disabled={!dirty || saving || disabled || !classes.some(item => item.isActive)}>{saving ? "Đang lưu…" : "Lưu danh sách lớp"}</button>
    </form>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-800">{notice}</p>}
  </section>;
}

export default function DataSyncPanel() {
  const [runs, setRuns] = useState<SyncRun[] | null>(null);
  const [openId, setOpenId] = useState("");
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const [confirming, setConfirming] = useState<SyncRun | null>(null);
  const [revision, setRevision] = useState(0);
  const wasRunning = useRef(false);

  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      try {
        const data = await read<SyncRun[]>("/api/v1/sync/runs", controller.signal);
        if (controller.signal.aborted) return;
        setRuns(data); setError("");
        const running = data.some(run => run.status === "running");
        if (wasRunning.current && !running) { invalidateApiCache(); window.dispatchEvent(new Event(DATA_UPDATED_EVENT)); }
        wasRunning.current = running;
        if (running) timer = setTimeout(load, 3_000);
      } catch (failure) {
        if (controller.signal.aborted) return;
        setError(message(failure));
        // A lost connection must not end the watch on a running update.
        if (wasRunning.current) timer = setTimeout(load, 10_000);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [revision]);

  async function send(path: string, init: RequestInit) {
    setStarting(true); setError("");
    try {
      const { runId } = await readApiJson<{ runId: string }>(await apiFetch(path, init));
      setOpenId(runId); wasRunning.current = true;
      window.dispatchEvent(new Event(DATA_UPDATED_EVENT));
    } catch (failure) { setError(message(failure)); }
    finally { setStarting(false); setConfirming(null); refresh(); }
  }
  const start = (mode: SyncMode, confirmRunId?: string) => send("/api/v1/sync/runs", json({ mode, confirmRunId }));

  const running = runs?.find(run => run.status === "running");
  const latest = runs?.[0];
  const pending = runs?.find(run => run.mode === "apply" && (run.status === "completed" || run.status === "recalculation_failed"));
  const busy = starting || Boolean(running) || runs === null;
  const open = runs?.find(run => run.id === openId) || latest;

  return <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
    <header><h1 className="text-2xl font-bold tracking-tight text-slate-900">Cập nhật dữ liệu</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Lấy sinh viên, điểm, quyết định và chương trình đào tạo từ nguồn dữ liệu của Trường. Tài khoản, phân quyền, hồ sơ hỗ trợ, đợt đánh giá đã lưu và kế hoạch đào tạo được giữ nguyên.</p></header>
    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">{error}
      <button type="button" onClick={refresh} className="ml-2 min-h-9 font-semibold underline underline-offset-4">Thử tải lại</button></div>}

    <section className={`${sectionClass} space-y-4 p-5 sm:p-6`} aria-labelledby="sync-actions-title">
      <h2 id="sync-actions-title" className="sr-only">Thao tác cập nhật</h2>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primaryButton} disabled={busy} onClick={() => start("apply")}>Cập nhật dữ liệu</button>
        <button type="button" className={secondaryButton} disabled={busy} onClick={() => start("preview")}>Kiểm tra thay đổi</button>
      </div>
      <p className="text-xs leading-5 text-slate-500">“Kiểm tra thay đổi” chỉ liệt kê khác biệt, không ghi dữ liệu. “Cập nhật dữ liệu” luôn tính lại dự kiến tốt nghiệp của kỳ hiện tại. Một lượt thường mất vài phút; có thể rời trang trong lúc chạy.</p>
      {running && <p role="status" className="rounded-lg bg-sky-50 px-3 py-3 text-sm text-sky-900">{running.mode === "preview" ? "Đang kiểm tra thay đổi" : "Đang cập nhật dữ liệu"}… {running.summary.applied ? "Đã ghi dữ liệu, đang tính lại kết quả." : running.summary.progress || ""}</p>}
      {latest?.status === "needs_confirmation" && <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
        <p className="font-semibold">Chưa ghi gì: nguồn trả thiếu dữ liệu so với hệ thống.</p>
        {Boolean(latest.summary.unconfirmedRemovals) && <p>Nguồn đã đổi so với lần bạn xem: thêm {latest.summary.unconfirmedRemovals} dòng sẽ bị gỡ. Hãy xem lại trước khi xác nhận.</p>}
        {Boolean(latest.summary.shrinking?.length) && <p>{shrinkMessage(latest.summary.shrinking!)}</p>}
        {Boolean(latest.summary.emptiedClasses?.length) && <p>Lớp nguồn không còn trả sinh viên: {latest.summary.emptiedClasses!.join(", ")}</p>}
        {Boolean(latest.summary.emptied?.length) && <p>Mất toàn bộ dữ liệu của một số đối tượng — {emptiedMessage(latest.summary.emptied!)}</p>}
        <p>Xem các dòng sẽ bị gỡ ở phần thay đổi bên dưới trước khi xác nhận.</p>
        <button type="button" className={primaryButton} disabled={busy} onClick={() => setConfirming(latest)}>Xác nhận cập nhật</button>
      </div>}
      {pending?.status === "recalculation_failed" && <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
        <p className="font-semibold">Dữ liệu đã cập nhật nhưng kết quả chưa tính lại xong.</p>
        {pending.summary.recalculation?.filter(item => !item.ok).map(item => <p key={item.step}>{RECALCULATION_STEP_LABELS[item.step] || item.step}: {item.message}</p>)}
        <button type="button" className={primaryButton} disabled={busy} onClick={() => send(`/api/v1/sync/runs/${pending.id}/recalculate`, { method: "POST" })}>Chạy lại tính toán</button>
      </div>}
    </section>

    <section className={`${sectionClass} space-y-3 p-5 sm:p-6`} aria-labelledby="sync-history-title">
      <h2 id="sync-history-title" className="font-semibold text-slate-900">Lịch sử cập nhật</h2>
      {runs === null ? (error ? null : <LoadingIndicator label="Đang tải lịch sử…" />) : !runs.length ? <p className="text-sm text-slate-600">Chưa có lượt cập nhật nào.</p> : <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-[40rem] text-left text-xs">
          <thead className="bg-slate-50 text-slate-600"><tr>{["Bắt đầu", "Người chạy", "Trạng thái", "Số thay đổi", ""].map((label, index) => <th key={index} className="px-3 py-2 font-semibold">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">{runs.map(run => <tr key={run.id} className={open?.id === run.id ? "bg-lime-50/40" : undefined}>
            <td className="whitespace-nowrap px-3 py-2 text-slate-800">{formatSyncTime(run.startedAt)}</td>
            <td className="px-3 py-2 text-slate-700">{run.actorName || "Lệnh trên máy chủ"}</td>
            <td className="px-3 py-2"><StatusBadge run={run} />{run.error && <p className="mt-1 max-w-sm break-words text-red-700">{run.error}</p>}</td>
            <td className="px-3 py-2 tabular-nums text-slate-700">{run.summary.changes ?? "—"}</td>
            <td className="px-3 py-2 text-right"><button type="button" aria-pressed={open?.id === run.id} onClick={() => setOpenId(run.id)} className="min-h-9 font-semibold text-lime-800 underline-offset-4 hover:underline">Xem thay đổi</button></td>
          </tr>)}</tbody>
        </table>
      </div>}
      {open && <div className="space-y-3 border-t border-slate-100 pt-3">
        <h3 className="text-sm font-semibold text-slate-900">Thay đổi của lượt {formatSyncTime(open.startedAt)} {open.mode === "preview" || open.status === "needs_confirmation" ? "(chưa ghi)" : ""}</h3>
        {open.status === "running" ? <p className="text-sm text-slate-600">Danh sách có sau khi lượt này kết thúc.</p> : <RunChanges key={open.id} run={open} />}
      </div>}
    </section>

    <ClassList disabled={Boolean(running)} />

    <ConfirmDialog isOpen={Boolean(confirming)} onClose={() => setConfirming(null)} onConfirm={() => confirming && start("apply", confirming.id)} loading={starting} isDangerous
      title="Xác nhận cập nhật dữ liệu" confirmText="Cập nhật"
      message={<><p>Hệ thống sẽ lấy lại dữ liệu từ nguồn và gỡ các dòng không còn ở nguồn. Nếu lúc đó có thêm dòng bị gỡ ngoài danh sách bạn đã xem, hệ thống dừng và hỏi lại.</p>
        {confirming?.summary.shrinking?.length ? <p className="mt-2">{shrinkMessage(confirming.summary.shrinking)}</p> : null}
        {confirming?.summary.emptiedClasses?.length ? <p className="mt-2">Lớp không còn sinh viên: {confirming.summary.emptiedClasses.join(", ")}</p> : null}
        {confirming?.summary.emptied?.length ? <p className="mt-2">{emptiedMessage(confirming.summary.emptied)}</p> : null}</>} />
  </div>;
}
