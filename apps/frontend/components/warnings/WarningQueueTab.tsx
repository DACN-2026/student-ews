"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { apiFetch, hasApiData, invalidateApiCache } from "@/lib/api-client";
import { readApiJson } from "@/lib/api-data";
import { profileLinkFromWarnings } from "@/lib/profile-return";
import { type ProfileWarningReason } from "@/lib/student-warning-view";
import { SIGNAL_FILTERS, signalCount, termNote, type TermSignal, unsaidSignals } from "@/lib/term-signals";
import { EMPTY_QUEUE_FILTERS, canMarkContact, chipLabel, queueApiQuery, queueCountLine, queueFiltersFromSearch, queueFiltersToSearch, type QueueFilters } from "@/lib/warning-queue";
import { useAuthStore } from "@/stores/authStore";
import DataTable, { type Column } from "@/components/ui/DataTable";
import FilterBar from "@/components/ui/FilterBar";
import SlideOverDrawer from "@/components/ui/SlideOverDrawer";
import { DISCARD_FORM_MESSAGE } from "@/lib/use-unsaved-changes";
import LoadingState from "@/components/ui/LoadingState";
import ContactButton, { type ContactState } from "./ContactButton";
import { CaseReasons, TermSection } from "./WarningCaseReasons";
import SupportLog from "./SupportLog";
import { supportLogEntries } from "@/lib/support-log";
import type { WarningHistoryEvent } from "@/lib/warning-history";

export type QueueSummary = {
  total: number;
  contacted: number;
  academicTermId: string | null;
  dismissal: { decided: number; expected: number };
  classesWithoutAdvisor?: Array<{ classCode: string; studentCount: number }>;
  outdatedResults?: { id: string; label: string } | null;
  byClass?: Array<{ classId: string; classCode: string | null; total: number; decided: number; expected: number; highRisk: number; verifyRequired: number; monitoring: number; contacted: number; advisorName: string | null }>;
};

type QueueItem = {
  caseId: string;
  student: { id: string; studentCode: string | null; fullName: string | null; classId: string | null; classCode: string | null; className: string | null };
  latestBusinessStatus: string | null;
  phone?: string;
  dismissal: "DECIDED" | "EXPECTED" | null;
  contactedAt: string | null;
  contactedByName: string | null;
  /** Listed for the term in progress alone: no warning case, so no contact mark. */
  caseless?: boolean;
  thisTerm?: TermSignal[];
};
type InTerm = { label: string; only: number; codeCounts: Record<string, number | undefined> };
type QueueResponse = { canViewPhone?: boolean; items: QueueItem[]; total: number; page: number; pageSize: number; inTerm?: InTerm | null };
type DetailReason = ProfileWarningReason & { nearThreshold: boolean; thresholdBreached: boolean };
type CaseDetail = { case: QueueItem & { readOnly?: boolean; interventionStatus?: string }; currentWarning: { resultId: string; reasons: DetailReason[] } | null; supportLog?: WarningHistoryEvent[] };

const PAGE_SIZE = 20;
const LEVEL = { HIGH_RISK: "Nguy cơ cao", VERIFY_REQUIRED: "Nguy cơ cao", MONITORING: "Cần chú ý", NOTE: "Lưu ý" } as Record<string, string>;
const CASE_ID = /^(signal-)?[0-9a-f-]{36}$/i;
const PROFILE_LINK = "inline-block text-xs font-semibold text-[var(--color-primary)] hover:underline";
const select = "rounded-xl border border-slate-200 bg-white max-md:min-h-10 px-3 py-2 text-xs font-medium text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]";
// Two to a row on a phone, so the filters do not push the first student off the screen.
const dropdown = `${select} max-sm:min-w-0 max-sm:flex-1 max-sm:basis-[45%] max-sm:px-2`;

function LevelBadge({ item, note }: { item: Pick<QueueItem, "latestBusinessStatus" | "dismissal">; note?: string | null }) {
  const high = item.latestBusinessStatus === "HIGH_RISK" || item.latestBusinessStatus === "VERIFY_REQUIRED";
  return (
    <div className="flex flex-col items-start gap-1">
      <span className={`whitespace-nowrap text-xs font-semibold ${high ? "text-red-700" : item.latestBusinessStatus === "NOTE" ? "text-slate-600" : "text-amber-700"}`}>{LEVEL[item.latestBusinessStatus ?? ""] ?? "—"}</span>
      {item.dismissal && <span className="text-xs font-semibold text-slate-900">{item.dismissal === "DECIDED" ? "Cần xét thôi học" : "Dự kiến cần xét thôi học"}</span>}
      {note && <span className="max-w-[220px] text-xs font-semibold text-slate-900">{note}</span>}
    </div>
  );
}

function PhoneNumber({ phone }: { phone: string }) {
  return <span className="whitespace-nowrap font-mono text-xs font-semibold text-slate-800">{phone}</span>;
}

/** A student listed for the term in progress alone has no case to load. */
function TermOnlyBody({ item, termLabel, inTermLabel }: { item: QueueItem; termLabel: string; inTermLabel?: string }) {
  return (
    <div className="space-y-5">
      <section aria-label="Mức và liên hệ" className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <LevelBadge item={item} />
        <p className="text-xs leading-5 text-slate-700">Không có cảnh báo từ điểm {termLabel}, chỉ có việc của kỳ đang học, nên chưa đánh dấu đã liên hệ được.</p>
        {item.phone && <PhoneNumber phone={item.phone} />}
      </section>
      <TermSection studentId={item.student.id} label={inTermLabel} signals={item.thisTerm} />
      <Link href={profileLinkFromWarnings(item.student.id, window.location.search, false)} className={PROFILE_LINK}>Xem hồ sơ sinh viên →</Link>
    </div>
  );
}

function CaseDrawerBody({ caseId, item, termLabel, inTermLabel, canMark, actorName, onContact, onDraft }: {
  caseId: string; item: QueueItem | undefined; termLabel: string; inTermLabel?: string; canMark: boolean; actorName: string; onContact: (next: ContactState) => void; onDraft: (unsaved: boolean) => void;
}) {
  const [detail, setDetail] = useState<CaseDetail | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { can } = useAuthStore();
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await apiFetch(`/api/v1/academic-warnings/interventions/${caseId}`, { signal: controller.signal });
        if (response.status === 404 || response.status === 403) throw new Error("Không tìm thấy hồ sơ hoặc hồ sơ nằm ngoài phạm vi của bạn.");
        const data = await readApiJson<CaseDetail>(response);
        if (!controller.signal.aborted) setDetail(data);
      } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Không tải được hồ sơ."); }
    })();
    return () => controller.abort();
  }, [caseId, attempt]);
  if (error) return <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">{error}</p>;
  if (!detail) return <LoadingState variant="detail" label="Đang tải hồ sơ…" />;
  const current = detail.case;
  const reasons = (detail.currentWarning?.reasons ?? []).filter(reason => reason.thresholdBreached || reason.nearThreshold);
  // The list row changes with each tap; a null on it means "not contacted", not "ask the detail".
  const source = item ?? current;
  const contact: ContactState = { contactedAt: source.contactedAt, contactedByName: source.contactedByName };
  const contactChanged = (next: ContactState) => {
    setDetail(previous => previous ? { ...previous, case: { ...previous.case, ...next } } : previous);
    onContact(next);
  };
  const supportLog = supportLogEntries(detail.supportLog);
  const canRecord = canMark && !current.readOnly && current.interventionStatus !== "RESOLVED" && can(["academic_warning.action.create"]);
  return (
    <div className="space-y-5">
      <section aria-label="Mức và liên hệ" className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <LevelBadge item={current} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {item?.phone && <PhoneNumber phone={item.phone} />}
            <ContactButton fit caseId={caseId} contact={contact} canMark={canMark && !current.readOnly} actorName={actorName} onChange={contactChanged} />
          </div>
        </div>
        {(canRecord || supportLog.length > 0) && <SupportLog caseId={caseId} entries={supportLog} canWrite={canRecord} onSaved={() => setAttempt(value => value + 1)} onDraft={onDraft} />}
      </section>
      <CaseReasons caseId={caseId} studentId={current.student.id} resultId={detail.currentWarning?.resultId} termLabel={termLabel} reasons={reasons} />
      <TermSection studentId={current.student.id} label={inTermLabel} signals={unsaidSignals(item?.thisTerm, reasons)} />
      <Link href={profileLinkFromWarnings(current.student.id, window.location.search, true)} className={PROFILE_LINK}>Xem hồ sơ sinh viên →</Link>
    </div>
  );
}

/** Danh sách sinh viên: who to contact, in the term assessed, with the filters kept in the address. */
export default function WarningQueueTab({ termId, termLabel, summary, isBoard, hideClassContext, onBackToClasses, onChanged }: {
  termId: string; termLabel: string; summary: QueueSummary | null; isBoard: boolean; hideClassContext: boolean; onBackToClasses: () => void; onChanged: () => void;
}) {
  const { user, can } = useAuthStore();
  const canMark = canMarkContact(user?.role, can);
  const [filters, setFilters] = useState<QueueFilters>(() => typeof window === "undefined" ? EMPTY_QUEUE_FILTERS : queueFiltersFromSearch(window.location.search));
  const [search, setSearch] = useState(filters.search);
  const [data, setData] = useState<QueueResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [caseId, setCaseId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const id = new URLSearchParams(window.location.search).get("caseId");
    return id && CASE_ID.test(id) ? id : null;
  });
  const [unsaved, setUnsaved] = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The address holds the filters, so a reload or a shared link shows the same list. It is written outside the
  // state update, because Next reacts to it by updating its router.
  const latest = useRef(filters);
  const change = useCallback((next: Partial<QueueFilters>) => {
    const merged = { ...latest.current, page: 1, ...next };
    latest.current = merged;
    window.history.replaceState(null, "", `${window.location.pathname}?${queueFiltersToSearch(merged, window.location.search)}`);
    setFilters(merged);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const endpoint = `/api/v1/academic-warnings/interventions?${queueApiQuery(filters, termId, PAGE_SIZE)}`;
    void (async () => {
      await Promise.resolve();
      try {
        setLoading(!hasApiData(endpoint)); setError("");
        const response = await apiFetch(endpoint, { signal: controller.signal });
        if (response.status === 403) throw new Error("Không có quyền xem danh sách này.");
        const body = await readApiJson<QueueResponse>(response);
        if (!controller.signal.aborted) setData(body);
      } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Không tải được danh sách."); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [filters, termId]);
  useEffect(() => () => { if (debounce.current) clearTimeout(debounce.current); }, []);

  const typeSearch = (value: string) => {
    setSearch(value);
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => change({ search: value }), 350);
  };
  const resetFilters = () => {
    if (debounce.current) clearTimeout(debounce.current);
    setSearch("");
    change(EMPTY_QUEUE_FILTERS);
  };
  const contactChanged = (id: string, next: ContactState) => {
    setData(previous => previous ? { ...previous, items: previous.items.map(item => item.caseId === id ? { ...item, ...next } : item) } : previous);
    invalidateApiCache();
    onChanged();
  };
  const openCase = (id: string | null) => {
    setCaseId(id);
    const params = new URLSearchParams(window.location.search);
    if (id) params.set("caseId", id); else params.delete("caseId");
    window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
  };

  // The drawer asks for its own close button, backdrop and Escape; the footer button has to ask too.
  const closePanel = () => { if (!unsaved || window.confirm(DISCARD_FORM_MESSAGE)) openCase(null); };

  const byClass = summary?.byClass ?? [];
  const classCodes = byClass.map(group => group.classCode || group.classId);
  const single = !isBoard && byClass.length === 1 ? byClass[0] : null;
  // The counts follow the class being looked at.
  const scope = filters.classId ? byClass.find(group => (group.classCode || group.classId) === filters.classId) : null;
  const total = scope?.total ?? summary?.total ?? 0;
  const contacted = scope?.contacted ?? summary?.contacted ?? 0;
  const decided = scope?.decided ?? summary?.dismissal.decided ?? 0;
  const expected = scope?.expected ?? summary?.dismissal.expected ?? 0;
  const chip = (label: string, active: boolean, next: Partial<QueueFilters>) => (
    <button type="button" aria-pressed={active} onClick={() => change({ dismissal: "", contacted: "", ...next })}
      className={`max-md:min-h-10 cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold ${active ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{label}</button>
  );
  const shownClass = filters.classId || single?.classCode || "";
  const level = filters.businessStatus;
  const narrowed = level || filters.signal;
  const inTerm = data?.inTerm;
  const termOnly = inTerm?.only ?? 0;
  const selected = caseId ? data?.items.find(item => item.caseId === caseId) : undefined;
  // One line under the level, so a dismissal line already there is not followed by another.
  const note = (item: QueueItem) => item.dismissal ? null : termNote(item.thisTerm, { caseless: Boolean(item.caseless), filter: filters.signal });
  const columns: Column<QueueItem & Record<string, ApiData>>[] = [
    { key: "student", title: "Sinh viên", render: (_, item) => (
      <div className="min-w-[160px]">
        <div className="font-semibold text-slate-900">{item.student.fullName || "—"}</div>
        <div className="font-mono text-xs text-slate-500">{[item.student.studentCode, !hideClassContext && item.student.classCode].filter(Boolean).join(" · ")}</div>
        <div className="md:hidden"><LevelBadge item={item} note={note(item)} /></div>
      </div>) },
    { key: "level", title: "Mức", cardHidden: true, render: (_, item) => <LevelBadge item={item} note={note(item)} /> },
    ...(data?.canViewPhone ? [{ key: "phone", title: "Điện thoại", cardFull: true, cardPlain: true, render: (_: ApiData, item: QueueItem) => item.phone
      ? <PhoneNumber phone={item.phone} /> : <span className="text-slate-400">—</span> }] : []),
    { key: "contact", title: "Liên hệ", width: 230, cardPlain: true, render: (_, item) => item.caseless
      ? <span className="text-xs text-slate-500">Chỉ có việc kỳ này</span>
      : <ContactButton caseId={item.caseId} contact={item} canMark={canMark} actorName={user?.fullName ?? ""} onChange={next => contactChanged(item.caseId, next)} /> },
  ] as Column<QueueItem & Record<string, ApiData>>[];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            {shownClass ? `Lớp ${shownClass} · ` : ""}Sau khi có điểm {termLabel}
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            {queueCountLine({ level, signal: filters.signal, matched: loading || !data ? null : data.total, total, contacted, termOnly, termLabel: inTerm?.label })}
            {narrowed && <button type="button" onClick={() => change({ businessStatus: "", signal: "" })} className="ml-2 cursor-pointer font-semibold text-[var(--color-primary)] underline">{filters.signal ? "Bỏ lọc" : "Bỏ lọc mức"}</button>}
          </p>
          {data && !inTerm && <p className="text-xs text-slate-500">Chưa có việc của kỳ đang học; danh sách chỉ gồm cảnh báo sau điểm.</p>}
        </div>
        {filters.classId && isBoard && <button type="button" onClick={onBackToClasses} className="max-md:min-h-10 cursor-pointer text-xs font-semibold text-[var(--color-primary)] hover:underline">← Danh sách lớp</button>}
      </div>
      <FilterBar onReset={resetFilters} className="max-sm:p-3">
        {chip(chipLabel("Tất cả", total + termOnly, narrowed), !filters.dismissal && !filters.contacted, {})}
        {decided > 0 && chip(chipLabel("Cần xét thôi học · theo quyết định", decided, narrowed), filters.dismissal === "DECIDED", { dismissal: "DECIDED" })}
        {expected > 0 && chip(chipLabel("Cần xét thôi học · dự kiến", expected, narrowed), filters.dismissal === "EXPECTED", { dismissal: "EXPECTED" })}
        {chip(chipLabel("Chưa liên hệ", Math.max(0, total - contacted), narrowed), filters.contacted === "false", { contacted: "false" })}
        <select value={filters.businessStatus} onChange={event => change({ businessStatus: event.target.value })} className={dropdown} aria-label="Mức cảnh báo">
          <option value="">Mọi mức</option>
          <option value="HIGH_RISK_OR_VERIFY">Nguy cơ cao</option>
          <option value="MONITORING">Cần chú ý</option>
        </select>
        {(inTerm || filters.signal) && (
          <select value={filters.signal} onChange={event => change({ signal: event.target.value })} className={`${dropdown} max-w-full`} aria-label="Việc kỳ này">
            <option value="">Mọi việc kỳ này</option>
            {SIGNAL_FILTERS.map(item => {
              const count = signalCount(inTerm?.codeCounts ?? {}, item.value);
              return count || item.value === filters.signal ? <option key={item.value} value={item.value}>{item.label} ({count})</option> : null;
            })}
          </select>
        )}
        {isBoard && classCodes.length > 0 && (
          <select value={filters.classId} onChange={event => change({ classId: event.target.value })} className={dropdown} aria-label="Lớp">
            <option value="">Tất cả lớp</option>
            {classCodes.map(code => <option key={code} value={code}>{code}</option>)}
          </select>
        )}
        <select value={filters.sort} onChange={event => change({ sort: event.target.value as QueueFilters["sort"] })} className={dropdown} aria-label="Sắp xếp">
          <option value="">Cần liên hệ trước</option>
          <option value="class">{isBoard ? "Theo lớp, tên" : "Theo tên"}</option>
        </select>
        <input type="search" value={search} onChange={event => typeSearch(event.target.value)} placeholder="Tìm MSSV hoặc tên…" aria-label="Tìm sinh viên" className={`${select} min-w-[180px] flex-1`} />
      </FilterBar>
      {loading ? <LoadingState variant="table" label="Đang tải danh sách…" /> : error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-xs text-red-800">{error}
          <button type="button" onClick={() => { invalidateApiCache(); change({}); }} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button></div>
      ) : !data?.items.length ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">{filters.dismissal || filters.contacted || filters.businessStatus || filters.classId || filters.signal || filters.search ? "Không có sinh viên nào khớp bộ lọc." : "Hiện không có sinh viên nào cần liên hệ trong phạm vi của bạn."}</p>
      ) : (
        <DataTable<QueueItem & Record<string, ApiData>> cards columns={columns} data={data.items as (QueueItem & Record<string, ApiData>)[]} rowKey={item => item.caseId}
          pagination={{ currentPage: data.page, pageSize: data.pageSize, total: data.total, onChange: page => change({ page }) }}
          onRowClick={item => openCase(item.caseId)} />
      )}
      <SlideOverDrawer isOpen={Boolean(caseId)} onClose={() => openCase(null)} width="xl" hasUnsavedChanges={unsaved}
        title={selected?.student.fullName || "Chi tiết sinh viên"}
        subtitle={selected ? [selected.student.studentCode, selected.student.classCode].filter(Boolean).join(" • ") : undefined}
        footer={<button type="button" onClick={closePanel} className="cursor-pointer max-md:min-h-10 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100">Đóng</button>}>
        {caseId && (!caseId.startsWith("signal-")
          ? <CaseDrawerBody key={caseId} caseId={caseId} item={selected} termLabel={termLabel} inTermLabel={inTerm?.label} canMark={canMark} actorName={user?.fullName ?? ""} onContact={next => contactChanged(caseId, next)} onDraft={setUnsaved} />
          : selected ? <TermOnlyBody item={selected} termLabel={termLabel} inTermLabel={inTerm?.label} />
            : loading ? <LoadingState variant="detail" label="Đang tải hồ sơ…" />
              : <p className="text-xs text-slate-600">Sinh viên này không còn trong danh sách đang xem.</p>)}
      </SlideOverDrawer>
    </div>
  );
}
