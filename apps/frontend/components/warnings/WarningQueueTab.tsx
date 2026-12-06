"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { apiFetch, hasApiData, invalidateApiCache } from "@/lib/api-client";
import { readApiJson } from "@/lib/api-data";
import { advisorGapText } from "@/lib/intervention-queue";
import { EMPTY_QUEUE_FILTERS, canMarkContact, classProgress, queueApiQuery, queueFiltersFromSearch, queueFiltersToSearch, type QueueFilters } from "@/lib/warning-queue";
import { useAuthStore } from "@/stores/authStore";
import DataTable, { type Column } from "@/components/ui/DataTable";
import SlideOverDrawer from "@/components/ui/SlideOverDrawer";
import LoadingState from "@/components/ui/LoadingState";
import ContactButton, { type ContactState } from "./ContactButton";
import AdvisorAssignmentDialog from "./AdvisorAssignmentDialog";

export type QueueSummary = {
  total: number;
  contacted: number;
  academicTermId: string | null;
  dismissal: { decided: number; expected: number };
  classesWithoutAdvisor?: Array<{ classCode: string; studentCount: number }>;
  byClass?: Array<{ classId: string; classCode: string | null; total: number; decided: number; expected: number; highRisk: number; verifyRequired: number; monitoring: number; contacted: number; advisorName: string | null }>;
};

type QueueItem = {
  caseId: string;
  student: { id: string; studentCode: string | null; fullName: string | null; classId: string | null; classCode: string | null; className: string | null };
  latestBusinessStatus: string | null;
  reasons?: string[];
  phone?: string;
  dismissal: "DECIDED" | "EXPECTED" | null;
  contactedAt: string | null;
  contactedByName: string | null;
};
type QueueResponse = { canViewPhone?: boolean; items: QueueItem[]; total: number; page: number; pageSize: number };
type DetailReason = { reasonCode: string; title: string | null; nearThreshold: boolean; thresholdBreached: boolean; details: { explanation?: string } };
type CaseDetail = { case: QueueItem & { readOnly?: boolean }; currentWarning: { reasons: DetailReason[] } | null };

const PAGE_SIZE = 20;
const LEVEL = { HIGH_RISK: "Nguy cơ cao", VERIFY_REQUIRED: "Nguy cơ cao", MONITORING: "Cần chú ý" } as Record<string, string>;
const select = "rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]";

function LevelBadge({ item }: { item: QueueItem }) {
  const high = item.latestBusinessStatus === "HIGH_RISK" || item.latestBusinessStatus === "VERIFY_REQUIRED";
  return (
    <div className="flex flex-col items-start gap-1">
      <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${high ? "text-red-700" : "text-amber-700"}`}>
        <span className={`h-2 w-2 rounded-full ${high ? "bg-red-500" : "bg-amber-500"}`} />{LEVEL[item.latestBusinessStatus ?? ""] ?? "—"}
      </span>
      {item.dismissal && <span className="rounded-md bg-slate-900 px-1.5 py-0.5 text-xs font-semibold text-white">{item.dismissal === "DECIDED" ? "Cần xét thôi học" : "Dự kiến cần xét thôi học"}</span>}
    </div>
  );
}

function CaseDrawerBody({ caseId, item, canMark, actorName, onContact }: {
  caseId: string; item: QueueItem | undefined; canMark: boolean; actorName: string; onContact: (next: ContactState) => void;
}) {
  const [detail, setDetail] = useState<CaseDetail | null>(null);
  const [error, setError] = useState("");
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
  }, [caseId]);
  if (error) return <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{error}</p>;
  if (!detail) return <LoadingState variant="detail" label="Đang tải hồ sơ…" />;
  const current = detail.case;
  const reasons = (detail.currentWarning?.reasons ?? []).filter(reason => reason.thresholdBreached || reason.nearThreshold);
  const contact: ContactState = { contactedAt: item?.contactedAt ?? current.contactedAt, contactedByName: item?.contactedByName ?? current.contactedByName };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <ContactButton caseId={caseId} contact={contact} canMark={canMark && !current.readOnly} actorName={actorName} onChange={onContact} />
        {item?.phone && <a href={`tel:${item.phone}`} className="font-mono text-sm font-semibold text-slate-800 underline-offset-2 hover:underline">{item.phone}</a>}
      </div>
      <section aria-label="Lý do chính">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-bold text-slate-900">Lý do chính</h3>
          {current.dismissal && <span className="rounded-md bg-slate-900 px-1.5 py-0.5 text-xs font-semibold text-white">{current.dismissal === "DECIDED" ? "Cần xét thôi học" : "Dự kiến cần xét thôi học"}</span>}
        </div>
        {reasons.length ? <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-slate-800">{reasons.map(reason => <li key={reason.reasonCode}>{reason.title}</li>)}</ul>
          : <p className="text-sm text-slate-500">Kết quả mới nhất không còn lý do cảnh báo.</p>}
      </section>
      {reasons.some(reason => reason.details?.explanation) && (
        <details className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
          <summary className="cursor-pointer text-sm font-semibold text-slate-800">Minh chứng</summary>
          <div className="mt-3 space-y-3">
            {reasons.map(reason => reason.details?.explanation ? <div key={reason.reasonCode}><div className="font-semibold text-slate-800">{reason.title}</div><p className="mt-0.5 text-xs leading-5 text-slate-600">{reason.details.explanation}</p></div> : null)}
          </div>
        </details>
      )}
      <Link href={`/students/${current.student.id}?tab=warnings`} className="inline-block text-sm font-semibold text-[var(--color-primary)] hover:underline">Xem hồ sơ sinh viên →</Link>
    </div>
  );
}

/** Danh sách cần chú ý: who to contact, in the term assessed, with the filters kept in the address. */
export default function WarningQueueTab({ termId, termLabel, summary, isBoard, hideClassContext, onChanged }: {
  termId: string; termLabel: string; summary: QueueSummary | null; isBoard: boolean; hideClassContext: boolean; onChanged: () => void;
}) {
  const { user, can } = useAuthStore();
  const canMark = canMarkContact(user?.role, can);
  const [assigning, setAssigning] = useState(false);
  const [filters, setFilters] = useState<QueueFilters>(() => typeof window === "undefined" ? EMPTY_QUEUE_FILTERS : queueFiltersFromSearch(window.location.search));
  const [search, setSearch] = useState(filters.search);
  const [data, setData] = useState<QueueResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [caseId, setCaseId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const id = new URLSearchParams(window.location.search).get("caseId");
    return id && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
  });
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The address holds the filters, so a reload or a shared link shows the same list.
  const change = useCallback((next: Partial<QueueFilters>) => {
    setFilters(previous => {
      const merged = { ...previous, page: 1, ...next };
      window.history.replaceState(null, "", `${window.location.pathname}?${queueFiltersToSearch(merged, window.location.search)}`);
      return merged;
    });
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

  const byClass = summary?.byClass ?? [];
  const classCodes = byClass.map(group => group.classCode || group.classId);
  const single = !isBoard && byClass.length === 1 ? byClass[0] : null;
  const gap = isBoard ? advisorGapText(summary?.classesWithoutAdvisor ?? []) : null;
  // The counts follow the class being looked at.
  const scope = filters.classId ? byClass.find(group => (group.classCode || group.classId) === filters.classId) : null;
  const total = scope?.total ?? summary?.total ?? 0;
  const contacted = scope?.contacted ?? summary?.contacted ?? 0;
  const decided = scope?.decided ?? summary?.dismissal.decided ?? 0;
  const expected = scope?.expected ?? summary?.dismissal.expected ?? 0;
  const chip = (label: string, active: boolean, next: Partial<QueueFilters>) => (
    <button type="button" aria-pressed={active} onClick={() => change({ dismissal: "", contacted: "", ...next })}
      className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold ${active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{label}</button>
  );
  const selected = caseId ? data?.items.find(item => item.caseId === caseId) : undefined;
  const columns: Column<QueueItem & Record<string, ApiData>>[] = [
    { key: "student", title: "Sinh viên", render: (_, item) => (
      <div className="min-w-[160px]">
        <div className="font-semibold text-slate-900">{item.student.fullName || "—"}</div>
        <div className="font-mono text-xs text-slate-500">{[item.student.studentCode, !hideClassContext && item.student.classCode].filter(Boolean).join(" · ")}</div>
      </div>) },
    { key: "level", title: "Mức", render: (_, item) => <LevelBadge item={item} /> },
    { key: "reasons", title: "Lý do chính", align: "left", cardFull: true, render: (_, item) => (
      <div className="min-w-[200px] space-y-0.5 leading-5">
        {item.reasons?.length ? item.reasons.slice(0, 3).map(reason => <div key={reason}>{reason}</div>) : <span className="text-slate-400">—</span>}
        {item.reasons && item.reasons.length > 3 && <div className="text-slate-500">+{item.reasons.length - 3} lý do khác</div>}
      </div>) },
    ...(data?.canViewPhone ? [{ key: "phone", title: "Điện thoại", render: (_: ApiData, item: QueueItem) => item.phone
      ? <a href={`tel:${item.phone}`} onClick={event => event.stopPropagation()} className="whitespace-nowrap font-mono text-slate-700 underline-offset-2 hover:underline">{item.phone}</a> : <span className="text-slate-400">—</span> }] : []),
    { key: "contact", title: "Liên hệ", render: (_, item) => (
      <ContactButton caseId={item.caseId} contact={item} canMark={canMark} actorName={user?.fullName ?? ""} onChange={next => contactChanged(item.caseId, next)} />) },
  ] as Column<QueueItem & Record<string, ApiData>>[];

  return (
    <div className="space-y-4">
      {isBoard && can("academic_warning.case.assign") && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {gap ? <p role="status" className="min-w-0 flex-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">{gap}</p> : <span />}
          <button type="button" onClick={() => setAssigning(true)} className="min-h-10 shrink-0 cursor-pointer rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700">Phân công cố vấn</button>
          <AdvisorAssignmentDialog isOpen={assigning} termId={termId} onClose={() => setAssigning(false)} onChanged={onChanged} />
        </div>
      )}
      {gap && !(isBoard && can("academic_warning.case.assign")) && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">{gap}</p>}
      {isBoard && byClass.length > 0 && !filters.classId && (
        <section aria-label="Theo lớp" className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b border-slate-200 bg-slate-50/80 text-slate-500">
                <th scope="col" className="px-2 sm:px-3 py-3 font-semibold">Lớp</th>
                <th scope="col" className="px-2 sm:px-3 py-3 text-center font-semibold">Cần xét thôi học</th>
                <th scope="col" className="px-2 sm:px-3 py-3 text-center font-semibold">Nguy cơ cao</th>
                <th scope="col" className="px-2 sm:px-3 py-3 text-center font-semibold">Cần chú ý</th>
                <th scope="col" className="px-2 sm:px-3 py-3 text-center font-semibold">Đã liên hệ</th>
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {byClass.map(group => {
                  const code = group.classCode || group.classId;
                  return (
                    <tr key={group.classId} className="hover:bg-slate-50/80">
                      <th scope="row" className="px-2 sm:px-3 py-2.5 font-semibold text-slate-800"><button type="button" onClick={() => change({ classId: code })} className="cursor-pointer text-left underline-offset-2 hover:underline">{code}</button></th>
                      <td className="px-2 sm:px-3 py-2.5 text-center font-mono">{group.decided + group.expected ? <span className="font-bold text-slate-900">{group.decided}{group.expected ? <span className="font-normal text-slate-500"> (+{group.expected} dự kiến)</span> : null}</span> : <span className="text-slate-400">0</span>}</td>
                      <td className="px-2 sm:px-3 py-2.5 text-center font-mono font-bold text-red-700">{group.highRisk + group.verifyRequired}</td>
                      <td className="px-2 sm:px-3 py-2.5 text-center font-mono font-bold text-amber-700">{group.monitoring}</td>
                      <td className="px-2 sm:px-3 py-2.5 text-center font-mono">{classProgress(group.contacted, group.total)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {(single || filters.classId) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">
            {filters.classId ? `Lớp ${filters.classId}` : `Lớp ${single?.classCode ?? ""}`} · sau điểm {termLabel}
            {` · Đã liên hệ ${classProgress(filters.classId ? byClass.find(group => (group.classCode || group.classId) === filters.classId)?.contacted ?? 0 : single?.contacted ?? 0, filters.classId ? byClass.find(group => (group.classCode || group.classId) === filters.classId)?.total ?? 0 : single?.total ?? 0)}`}
          </h2>
          {filters.classId && isBoard && <button type="button" onClick={() => change({ classId: "" })} className="cursor-pointer text-xs font-semibold text-[var(--color-primary)] hover:underline">← Tất cả lớp</button>}
        </div>
      )}
      {!single && !filters.classId && <p className="text-xs text-slate-600">Sau điểm {termLabel} · {total} sinh viên cần chú ý · Đã liên hệ {classProgress(contacted, total)}</p>}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Lọc danh sách">
        {chip(`Tất cả (${total})`, !filters.dismissal && !filters.contacted, {})}
        {decided > 0 && chip(`Cần xét thôi học · theo quyết định (${decided})`, filters.dismissal === "DECIDED", { dismissal: "DECIDED" })}
        {expected > 0 && chip(`Cần xét thôi học · dự kiến (${expected})`, filters.dismissal === "EXPECTED", { dismissal: "EXPECTED" })}
        {chip(`Chưa liên hệ (${Math.max(0, total - contacted)})`, filters.contacted === "false", { contacted: "false" })}
        <select value={filters.businessStatus} onChange={event => change({ businessStatus: event.target.value })} className={select} aria-label="Mức cảnh báo">
          <option value="">Mọi mức</option>
          <option value="HIGH_RISK_OR_VERIFY">Nguy cơ cao</option>
          <option value="MONITORING">Cần chú ý</option>
        </select>
        {isBoard && classCodes.length > 0 && (
          <select value={filters.classId} onChange={event => change({ classId: event.target.value })} className={select} aria-label="Lớp">
            <option value="">Tất cả lớp</option>
            {classCodes.map(code => <option key={code} value={code}>{code}</option>)}
          </select>
        )}
        <input type="search" value={search} onChange={event => typeSearch(event.target.value)} placeholder="Tìm MSSV hoặc tên…" aria-label="Tìm sinh viên" className={`${select} min-w-[180px] flex-1`} />
      </div>
      {loading ? <LoadingState variant="table" label="Đang tải danh sách…" /> : error ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">{error}
          <button type="button" onClick={() => { invalidateApiCache(); change({}); }} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button></div>
      ) : !data?.items.length ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">{filters.dismissal || filters.contacted || filters.businessStatus || filters.classId || filters.search ? "Không có sinh viên nào khớp bộ lọc." : "Hiện không có sinh viên nào cần chú ý trong phạm vi của bạn."}</p>
      ) : (
        <DataTable<QueueItem & Record<string, ApiData>> cards columns={columns} data={data.items as (QueueItem & Record<string, ApiData>)[]} rowKey={item => item.caseId}
          pagination={{ currentPage: data.page, pageSize: data.pageSize, total: data.total, onChange: page => change({ page }) }}
          onRowClick={item => openCase(item.caseId)} />
      )}
      <SlideOverDrawer isOpen={Boolean(caseId)} onClose={() => openCase(null)} width="xl"
        title={selected?.student.fullName || "Chi tiết sinh viên"}
        subtitle={selected ? [selected.student.studentCode, selected.student.classCode].filter(Boolean).join(" • ") : undefined}
        footer={<button type="button" onClick={() => openCase(null)} className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100">Đóng</button>}>
        {caseId && <CaseDrawerBody key={caseId} caseId={caseId} item={selected} canMark={canMark} actorName={user?.fullName ?? ""} onContact={next => contactChanged(caseId, next)} />}
      </SlideOverDrawer>
    </div>
  );
}
