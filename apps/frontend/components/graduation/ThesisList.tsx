"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, FileCheck2, Search } from "lucide-react";
import { TableSkeletonRows } from "@/components/ui/LoadingState";
import TextLabel from "@/components/ui/TextLabel";
import { apiFetch, invalidateApiCache } from "@/lib/api-client";
import DownloadButton from "@/components/ui/DownloadButton";
import { termTitle, type TermOption } from "@/lib/term-choice";
import { registrationText, thesisStatusText, thesisUrl, THESIS_PAGE_SIZE, type ThesisRegistration, type ThesisStatus, type ThesisView } from "@/lib/thesis-view";
import { useAuthStore } from "@/stores/authStore";

type ThesisClass = { classId: string | null; className: string | null; count: number };
type ThesisResult = {
  termId: string | null; termLabel: string | null; hasRuns: boolean;
  counts: { all: number; eligible: number; unregistered: number; notEligible: number };
  classes: ThesisClass[]; total: number;
  items: Array<{
    studentId: string; studentCode: string; studentName: string; className: string | null;
    cumulativeCredits: number; cumulativeGpa4: number | null; status: ThesisStatus; registration: ThesisRegistration;
  }>;
};

const LOAD_ERROR = "Không thể tải danh sách xét làm đồ án.";
const selectClass = "h-10 min-w-0 flex-1 sm:flex-none rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none transition focus:border-lime-500 focus:ring-2 focus:ring-lime-100 cursor-pointer";
const exportClass = "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 cursor-pointer";
const pageClass = "rounded-lg border border-slate-200 px-2 py-1 disabled:opacity-40 cursor-pointer";

type Props = { term: TermOption | null; view: ThesisView; onViewChange: (view: ThesisView) => void; onLatestTerm?: (termId: string | null) => void };

/** Mounted per term, so classes and figures never carry over to another term. The filters are the page's. */
export default function ThesisList({ term, view, onViewChange, onLatestTerm }: Props) {
  const { can } = useAuthStore();
  const { status, classId, keyword, page } = view;
  const [retry, setRetry] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; data: ThesisResult | null; error: string } | null>(null);
  // The class list is the same for every filter of the term, so it stays while the rows reload.
  const [classes, setClasses] = useState<ThesisClass[]>([]);

  const termId = term?.id ?? null;
  const filters = { classId, status, keyword };
  const url = thesisUrl(termId, filters, page);
  const requestKey = `${url}#${retry}`;
  const current = loaded?.key === requestKey ? loaded : null;
  const data = current?.data ?? null;

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await apiFetch(url, { signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error?.message || LOAD_ERROR);
        if (controller.signal.aborted) return;
        setClasses(body.classes ?? []);
        setLoaded({ key: requestKey, data: body, error: "" });
      } catch (error) {
        if (!controller.signal.aborted) setLoaded({ key: requestKey, data: null, error: error instanceof Error ? error.message : LOAD_ERROR });
      }
    }, keyword.trim() ? 300 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [url, requestKey, keyword]);

  // Without a chosen term the server picks one; the page names it in the selector.
  const failed = Boolean(current?.error);
  useEffect(() => {
    if (!term && (data || failed)) onLatestTerm?.(data?.termId ?? null);
  }, [term, data, failed, onLatestTerm]);

  const filterBy = (name: "status" | "classId" | "keyword") => (value: string) => onViewChange({ status, classId, keyword, [name]: value, page: 1 });
  const changeStatus = filterBy("status");
  const changeClass = filterBy("classId");
  const changeKeyword = filterBy("keyword");
  const showPage = (next: number) => onViewChange({ status, classId, keyword, page: next });

  if (current?.error) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-800">
        <AlertTriangle className="mx-auto mb-2 text-rose-600" size={24} />
        <p className="font-semibold">{current.error}</p>
        <button type="button" onClick={() => { invalidateApiCache(); setRetry(value => value + 1); }} className="mt-3 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer">Thử lại</button>
      </div>
    );
  }

  if (data && !data.hasRuns) {
    const label = term ? termTitle(term) : data.termLabel;
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 p-8 text-center">
        <FileCheck2 size={36} className="mx-auto text-slate-400 mb-2" />
        <p className="font-bold text-slate-800">{`Chưa có đợt xét tốt nghiệp ở ${label ?? "học kỳ nào"}.`}</p>
      </div>
    );
  }

  const count = (value: number | undefined) => (value ?? "…");
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / THESIS_PAGE_SIZE));
  const exportable = data?.hasRuns && can("graduation.export");
  const classOptions = classes.filter(item => item.classId);

  return (
    <section aria-label="Danh sách xét làm đồ án" className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <div className="border-b border-slate-200 bg-slate-50/80 p-4 sm:p-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900" aria-live="polite">
            {data ? `${data.counts.eligible} đủ điều kiện, ${data.counts.unregistered} chưa đăng ký đồ án, ${data.counts.notEligible} chưa đủ` : "Đang tải danh sách…"}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {data?.termLabel ? `${data.termLabel} • ` : ""}Sinh viên năm thứ 4 theo tín chỉ tích lũy (từ 105 tín chỉ) • Điều kiện: GPA tích lũy từ 2,00 (Điều 12.3a Quy chế 600)
          </p>
        </div>
        {exportable && (
          <div className="flex items-center gap-1.5">
            <DownloadButton path={thesisUrl(data.termId, filters, undefined, "xlsx")} fileName="xet_lam_do_an.xlsx" className={exportClass}>Xuất Excel</DownloadButton>
            <DownloadButton path={thesisUrl(data.termId, filters, undefined, "pdf")} fileName="xet_lam_do_an.pdf" className={exportClass}>Xuất PDF</DownloadButton>
          </div>
        )}
      </div>

      <div className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            Điều kiện:
            <select value={status} onChange={event => changeStatus(event.target.value)} className={selectClass}>
              <option value="all">Tất cả ({count(data?.counts.all)})</option>
              <option value="eligible">Đủ điều kiện ({count(data?.counts.eligible)})</option>
              <option value="unregistered">Đủ điều kiện, chưa đăng ký ({count(data?.counts.unregistered)})</option>
              <option value="not_eligible">Chưa đủ ({count(data?.counts.notEligible)})</option>
            </select>
          </label>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
            {classOptions.length > 1 && (
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                Lớp:
                <select value={classId} onChange={event => changeClass(event.target.value)} className={selectClass}>
                  <option value="all">Tất cả lớp ({classes.reduce((sum, item) => sum + item.count, 0)} SV)</option>
                  {classOptions.map(item => <option key={item.classId} value={item.classId!}>{item.className} ({item.count} SV)</option>)}
                </select>
              </label>
            )}
            <div className="relative w-full sm:w-72">
              <Search size={15} className="pointer-events-none absolute left-3.5 top-3 text-slate-400" />
              <input aria-label="Tìm sinh viên" value={keyword} onChange={event => changeKeyword(event.target.value)} placeholder="Tìm họ tên, MSSV..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-3 text-xs outline-none transition focus:border-lime-500 focus:bg-white focus:ring-2 focus:ring-lime-100" />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="table-cards w-full whitespace-nowrap text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3.5 text-left table-cell-left">Họ tên & MSSV</th>
                {["Lớp", "TC tích lũy", "GPA tích lũy", "Đồ án", "Điều kiện"].map(header => (
                  <th key={header} scope="col" className="px-3 py-3.5 text-center table-cell-center">{header}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!data ? <TableSkeletonRows columns={6} /> : data.items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center font-semibold text-slate-700">
                    {data.classes.length === 0 ? "Không có sinh viên năm thứ 4 theo tín chỉ tích lũy trong học kỳ này." : "Không có sinh viên nào phù hợp bộ lọc."}
                  </td>
                </tr>
              ) : data.items.map(item => (
                <tr key={item.studentId} className="transition hover:bg-lime-50/20">
                  <td className="px-4 py-3.5 text-left table-cell-left">
                    <Link href={`/students/${item.studentId}`} className="text-sm font-bold text-slate-900 hover:text-lime-700">{item.studentName}</Link>
                    <p className="font-mono text-xs text-slate-500 mt-0.5">MSSV: {item.studentCode}</p>
                  </td>
                  <td className="px-3 py-3.5 text-center table-cell-center font-mono font-semibold text-slate-700" data-label="Lớp">{item.className || "—"}</td>
                  <td className="px-3 py-3.5 text-center table-cell-center font-mono text-sm font-bold text-slate-900" data-label="TC tích lũy">{item.cumulativeCredits.toLocaleString("vi-VN")}</td>
                  <td className="px-3 py-3.5 text-center table-cell-center font-mono text-sm font-bold text-slate-900" data-label="GPA tích lũy">
                    {item.cumulativeGpa4 === null ? "—" : item.cumulativeGpa4.toLocaleString("vi-VN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td className={`px-3 py-3.5 text-center table-cell-center font-semibold ${item.status === "ELIGIBLE" && (item.registration.state === "NONE" || item.registration.state === "FAILED") ? "text-amber-700" : "text-slate-700"}`} data-label="Đồ án">
                    {registrationText(item.registration)}
                  </td>
                  <td className="px-3 py-3.5 text-center table-cell-center" data-label="Điều kiện">
                    <TextLabel className={`inline-flex text-xs font-bold ${item.status === "ELIGIBLE" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                      {thesisStatusText(item.status)}
                    </TextLabel>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {data && data.total > 0 && (
          <div className="flex flex-wrap items-center justify-end gap-2 text-xs text-slate-600">
            <span>{data.total} sinh viên</span>
            <button type="button" disabled={page <= 1} onClick={() => showPage(page - 1)} className={pageClass}>Trang trước</button>
            <span>{page} / {pages}</span>
            <button type="button" disabled={page >= pages} onClick={() => showPage(page + 1)} className={pageClass}>Trang sau</button>
          </div>
        )}
      </div>
    </section>
  );
}
