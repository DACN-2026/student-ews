"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { readApiJson } from "@/lib/api-data";
import { contactLine } from "@/lib/warning-queue";

export type ContactState = { contactedAt: string | null; contactedByName: string | null };

/** One tap says the student was contacted about this term; the tap can be taken back. */
export default function ContactButton({ caseId, contact, canMark, actorName, onChange, fit }: {
  caseId: string; contact: ContactState; canMark: boolean; actorName: string; onChange: (next: ContactState) => void;
  /** Outside a table column it is as wide as its words, on one row. */
  fit?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async (contacted: boolean) => {
    setBusy(true); setError("");
    try {
      const response = await apiFetch(`/api/v1/academic-warnings/interventions/${caseId}/contact`, { method: contacted ? "POST" : "DELETE" });
      const result = await readApiJson<{ contacted: boolean; contactedAt: string | null }>(response);
      onChange({ contactedAt: result.contacted ? result.contactedAt : null, contactedByName: result.contacted ? actorName : null });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Không ghi nhận được. Hãy thử lại.");
    } finally { setBusy(false); }
  };
  const line = contactLine(contact);
  return (
    <div className={`flex max-w-full flex-col items-start gap-1 ${fit ? "" : "w-[200px]"}`} onClick={(event) => event.stopPropagation()}>
      {line ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><Check size={14} aria-hidden="true" />{line}</span>
          {canMark && <button type="button" disabled={busy} onClick={() => void send(false)} className="max-md:min-h-10 cursor-pointer text-xs text-slate-600 underline underline-offset-2 hover:text-slate-900 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700">Hoàn tác</button>}
        </div>
      ) : canMark ? (
        <button type="button" disabled={busy} onClick={() => void send(true)} className="max-md:min-h-10 cursor-pointer whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-slate-400 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700">Đánh dấu đã liên hệ</button>
      ) : <span className="text-xs text-slate-600">Chưa liên hệ</span>}
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </div>
  );
}
