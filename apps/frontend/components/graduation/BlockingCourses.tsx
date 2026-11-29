"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronDown, ChevronRight, FileCheck2 } from "lucide-react";
import { TableSkeletonRows } from "@/components/ui/LoadingState";
import { apiFetch, invalidateApiCache } from "@/lib/api-client";
import DownloadButton from "@/components/ui/DownloadButton";
import { blockingClassOptions, blockingUrl, type BlockingClass, type BlockingResult, type BlockingRow } from "@/lib/graduation-blocking-view";
import { formatTermParam, termTitle, withTerm, type TermOption } from "@/lib/term-choice";
import { useAuthStore } from "@/stores/authStore";

const LOAD_ERROR = "Không thể tải danh sách môn còn vướng.";
const selectClass = "h-10 min-w-0 flex-1 sm:flex-none rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none transition focus:border-lime-500 focus:ring-2 focus:ring-lime-100 cursor-pointer";

type Props = { term: TermOption | null; classId: string; onClassChange: (classId: string, classes: BlockingClass[]) => void;
  onLatestTerm?: (termId: string | null) => void };

function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 p-8 text-center">
      <FileCheck2 size={36} className="mx-auto text-slate-400 mb-2" />
      <p className="font-bold text-slate-800">{title}</p>
      {children}
    </div>
  );
}

function Students({ row }: { row: BlockingRow }) {
  return (
    <table className="w-full text-left text-xs">
      <thead className="text-slate-500">
        <tr>
          {["Họ tên", "MSSV", "Lớp", "Tình trạng"].map(header => <th key={header} scope="col" className="px-1.5 sm:px-3 py-2 text-left font-semibold table-cell-left">{header}</th>)}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200/70">
        {row.students.map(student => (
          <tr key={student.studentId}>
            <td className="px-1.5 sm:px-3 py-2 text-left table-cell-left"><Link href={`/students/${student.studentId}`} className="font-bold text-slate-900 hover:text-lime-700">{student.studentName}</Link></td>
            <td className="px-1.5 sm:px-3 py-2 text-left table-cell-left font-mono text-slate-600 whitespace-nowrap">{student.studentCode}</td>
            <td className="px-1.5 sm:px-3 py-2 text-left table-cell-left font-mono text-slate-700 whitespace-nowrap">{student.className || "—"}</td>
            <td className={`px-1.5 sm:px-3 py-2 text-left table-cell-left font-semibold ${student.waiting ? "text-sky-700" : "text-amber-700"}`}>
              {student.waiting ? "Đang học lại hoặc chờ điểm" : "Chưa đạt, chưa đăng ký lại"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Mounted per term, so classes, open rows and figures never carry over to another term. The class is the page's. */
export default function BlockingCourses({ term, classId, onClassChange, onLatestTerm }: Props) {
  const { can } = useAuthStore();
  const [retry, setRetry] = useState(0);
  const [openKey, setOpenKey] = useState("");
  const [loaded, setLoaded] = useState<{ key: string; data: BlockingResult | null; error: string } | null>(null);
  // The class list is the same for every class of the term, so it stays while the rows reload.
  const [classes, setClasses] = useState<BlockingClass[]>([]);

  const url = blockingUrl(term?.id, classId);
  const requestKey = `${url}#${retry}`;
  const current = loaded?.key === requestKey ? loaded : null;
  const data = current?.data ?? null;

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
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
    })();
    return () => controller.abort();
  }, [url, requestKey]);

  // Without a chosen term the server picks one; the page names it in the selector.
  const failed = Boolean(current?.error);
  useEffect(() => {
    if (!term && (data || failed)) onLatestTerm?.(data?.termId ?? null);
  }, [term, data, failed, onLatestTerm]);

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
    return <Empty title={`Chưa có đợt xét tốt nghiệp ở ${label ?? "học kỳ nào"}.`} />;
  }

  if (data && !data.hasFinalCohort) {
    const label = term ? termTitle(term) : data.termLabel;
    return (
      <Empty title={label ? `Chưa có khóa năm cuối ở ${label}` : "Các đợt xét hiện có chưa có khóa năm cuối"}>
        {can("progress.read") && (
          <Link href={withTerm("/training-progress", term ? formatTermParam(term) : "")} className="mt-2 inline-block text-xs font-semibold text-lime-800 underline underline-offset-4">Xem Tiến độ đào tạo</Link>
        )}
      </Empty>
    );
  }

  const options = blockingClassOptions(classes);
  const courses = data?.rows.filter(row => row.kind === "course").length ?? 0;
  const electives = (data?.rows.length ?? 0) - courses;

  return (
    <section aria-label="Môn còn vướng của khóa năm cuối" className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <div className="border-b border-slate-200 bg-slate-50/80 p-4 sm:p-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900" aria-live="polite">
            {data ? `${courses} học phần và ${electives} nhóm tự chọn còn vướng` : "Đang tải danh sách…"}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {data ? `${data.termLabel ? `${data.termLabel} • ` : ""}${data.totalStudents} sinh viên khóa cuối • ` : ""}Tính từ kết quả xét tốt nghiệp đã lưu
          </p>
        </div>
        {data && data.rows.length > 0 && can("graduation.export") && (
          <DownloadButton path={blockingUrl(data.termId, classId, "xlsx")} fileName="mon_con_vuong.xlsx" className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 hover:text-emerald-700 cursor-pointer">
            Xuất Excel
          </DownloadButton>
        )}
      </div>

      <div className="p-4 sm:p-5 space-y-4">
        {(options.length > 1 || classId !== "all") && (
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            Lớp:
            <select value={classId} onChange={event => onClassChange(event.target.value, classes)} className={selectClass}>
              <option value="all">Tất cả lớp ({classes.reduce((sum, item) => sum + item.count, 0)} SV)</option>
              {options.map(item => <option key={item.classId} value={item.classId}>{item.className} ({item.count} SV)</option>)}
            </select>
          </label>
        )}

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-500 sm:uppercase sm:tracking-wider">
              <tr>
                <th scope="col" className="px-2 sm:px-4 py-3.5 text-left table-cell-left">Học phần / yêu cầu</th>
                <th scope="col" className="w-20 sm:w-48 px-1 sm:px-3 py-3.5 text-center table-cell-center">Chưa đạt, chưa đăng ký lại</th>
                <th scope="col" className="w-20 sm:w-48 px-1 sm:px-3 py-3.5 text-center table-cell-center">Đang học lại hoặc chờ điểm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!data ? <TableSkeletonRows columns={3} /> : data.rows.length === 0 ? (
                <tr><td colSpan={3} className="py-16 text-center font-semibold text-slate-700">Không còn học phần hay nhóm tự chọn nào bị vướng.</td></tr>
              ) : data.rows.map(row => {
                const open = openKey === row.key;
                const Chevron = open ? ChevronDown : ChevronRight;
                return (
                  <Fragment key={row.key}>
                    <tr onClick={() => setOpenKey(open ? "" : row.key)} className="transition hover:bg-lime-50/20 cursor-pointer">
                      <td className="px-2 sm:px-4 py-3 text-left table-cell-left">
                        {/* The row's click handler does the toggling, so the button only has to be reachable. */}
                        <button type="button" aria-expanded={open} className="flex items-start gap-2 text-left cursor-pointer">
                          <Chevron size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-slate-400" />
                          <span>
                            <span className="block text-sm font-bold text-slate-900">{row.name}</span>
                            {row.code && <span className="block font-mono text-xs text-slate-500">{row.code}{row.semesterNo ? ` · Học kỳ ${row.semesterNo} của CTĐT` : ""}</span>}
                          </span>
                        </button>
                      </td>
                      <td className="px-1 sm:px-3 py-3 text-center table-cell-center font-mono text-sm font-bold text-amber-700">{row.notRegistered}</td>
                      <td className="px-1 sm:px-3 py-3 text-center table-cell-center font-mono text-sm font-bold text-sky-700">{row.waiting}</td>
                    </tr>
                    {open && (
                      <tr className="bg-slate-50/70">
                        <td colSpan={3} className="px-1 sm:px-6 py-2"><Students row={row} /></td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
