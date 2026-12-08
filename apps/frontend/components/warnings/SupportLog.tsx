"use client";

import { useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api-client";
import { readApiJson } from "@/lib/api-data";
import { localDay, SUPPORT_TYPES, supportLogOccurredAt, type supportLogEntries } from "@/lib/support-log";

const FIELD = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 max-md:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700";
const LABEL = "space-y-1 text-xs font-semibold text-slate-700";
const FOCUS = "cursor-pointer max-md:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700";
const SECONDARY = `${FOCUS} rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-slate-400 hover:bg-slate-50`;
const SHOWN = 2;

/** The contacts recorded for one student. The latest are in sight; the form opens from its button. */
export default function SupportLog({ caseId, entries, canWrite, onSaved, onDraft }: {
  caseId?: string; entries: ReturnType<typeof supportLogEntries>; canWrite: boolean; onSaved: () => void;
  /** Told whether there is typed text not saved yet. */
  onDraft: (unsaved: boolean) => void;
}) {
  const today = localDay(new Date());
  const [type, setType] = useState<string>(SUPPORT_TYPES[0][0]);
  const [day, setDay] = useState(today);
  const [content, setContent] = useState("");
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [writing, setWriting] = useState(false);
  const [all, setAll] = useState(false);
  const [saved, setSaved] = useState(false);
  const draft = Boolean(content.trim() || result.trim());
  useEffect(() => {
    onDraft(draft);
    return () => onDraft(false);
  }, [draft, onDraft]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const response = await apiFetch(`/api/v1/academic-warnings/interventions/${caseId}/activities`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interventionType: type, occurredAt: supportLogOccurredAt(day, new Date()), content, result }),
      });
      await readApiJson(response);
      // A back-dated note may sort below the two in sight.
      if (day !== today) setAll(true);
      setContent(""); setResult(""); setDay(today); setWriting(false); setSaved(true);
      onSaved();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Không lưu được. Hãy thử lại.");
    } finally { setBusy(false); }
  };

  return <section aria-label="Nhật ký theo dõi" data-support-log className="space-y-2 border-t border-slate-200 pt-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-bold text-slate-900">Nhật ký theo dõi{entries.length > 0 && ` (${entries.length})`}</h3>
      {canWrite && caseId && !writing && <button type="button" onClick={() => { setSaved(false); setWriting(true); }} className={SECONDARY}>{draft ? "Viết tiếp ghi chú" : "+ Thêm ghi chú"}</button>}
    </div>
    {saved && <p role="status" className="text-xs font-semibold text-emerald-700">Đã lưu ghi chú.</p>}
    {canWrite && caseId && writing && <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
      <label className={LABEL}><span className="block">Hình thức</span>
        <select value={type} onChange={event => setType(event.target.value)} className={FIELD}>{SUPPORT_TYPES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select>
      </label>
      <label className={LABEL}><span className="block">Ngày</span>
        <input type="date" required max={today} value={day} onChange={event => setDay(event.target.value)} className={FIELD} />
      </label>
      <label className={`${LABEL} sm:col-span-2`}><span className="block">Nội dung</span>
        <textarea required autoFocus rows={3} maxLength={2000} value={content} onChange={event => setContent(event.target.value)} className={FIELD} />
      </label>
      <label className={`${LABEL} sm:col-span-2`}><span className="block">Kết quả <span className="font-normal text-slate-500">(không bắt buộc)</span></span>
        <input type="text" maxLength={500} value={result} onChange={event => setResult(event.target.value)} className={FIELD} />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={busy || !content.trim()} className="cursor-pointer rounded-lg bg-[var(--color-primary)] px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 max-md:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700">{busy ? "Đang lưu…" : "Lưu ghi chú"}</button>
        <button type="button" disabled={busy} onClick={() => { setWriting(false); setError(""); }} className={SECONDARY}>Đóng</button>
        {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
      </div>
    </form>}
    {entries.length ? <ul className="space-y-2">{(all ? entries : entries.slice(0, SHOWN)).map(entry => <li key={entry.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-xs leading-5">
      <span className="font-mono text-slate-500">{entry.day}</span>
      <div>
        <p><span className="font-semibold text-slate-800">{entry.type}</span><span className="text-slate-500"> · {entry.author}</span></p>
        {entry.note && <p className="whitespace-pre-line break-words text-slate-700">{entry.note}</p>}
        {entry.result && <p className="break-words text-slate-600">Kết quả: {entry.result}</p>}
      </div>
    </li>)}</ul> : !writing && <p className="text-xs text-slate-500">Chưa ghi lần liên hệ nào.</p>}
    {entries.length > SHOWN && <button type="button" onClick={() => setAll(value => !value)} className={`${FOCUS} text-xs font-semibold text-[var(--color-primary)] underline underline-offset-2`}>{all ? "Thu gọn" : `Xem thêm ${entries.length - SHOWN} lần ghi cũ hơn`}</button>}
  </section>;
}
