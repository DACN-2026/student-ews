"use client";

import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronDown, ChevronRight, FileCheck2 } from "lucide-react";
import DownloadButton from "@/components/ui/DownloadButton";
import { TableSkeletonRows } from "@/components/ui/LoadingState";
import { apiFetch, invalidateApiCache } from "@/lib/api-client";
import { loadCatalogs } from "@/lib/catalog-load";
import { lockedClassName } from "@/lib/class-filter-options";
import { electiveBlocks, retakeStateText, splitStuckRows, stuckScopeLabel, stuckStateText, stuckUrl, stuckViews, type ElectiveBlock, type StuckFilters, type StuckResult, type StuckRow, type StuckStudent, type StuckView } from "@/lib/stuck-courses-view";
import { studySemesterLabel } from "@/lib/study-semester";
import type { TermOption } from "@/lib/term-choice";
import { useAuthStore } from "@/stores/authStore";
import type { CohortOption } from "./types";

const LOAD_ERROR = "Không thể tải danh sách môn đang kẹt.";
const selectClass = "h-10 min-w-0 flex-1 sm:flex-none rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none transition focus:border-lime-500 focus:ring-2 focus:ring-lime-100 cursor-pointer";

type ClassOption = { id: string; classId: string; className: string; cohortId?: string | null };
type ProgramOption = { id: string; programCode: string; programName: string };

function Students({ students, stateOf = stuckStateText, stickyHeader = false }: { students: StuckStudent[]; stateOf?: (student: StuckStudent) => string; stickyHeader?: boolean }) {
  return (
    <table className="w-full text-left text-xs">
      <thead className={`text-slate-500 ${stickyHeader ? "sticky top-0 bg-white" : ""}`}>
        <tr>
          {["Họ tên", "MSSV", "Khóa / Lớp", "Tình trạng"].map(header => <th key={header} scope="col" className="px-1.5 sm:px-3 py-2 text-left font-semibold table-cell-left">{header}</th>)}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200/70">
        {students.map(student => (
          <tr key={student.id}>
            <td className="px-1.5 sm:px-3 py-2 text-left table-cell-left"><Link href={`/students/${student.id}`} className="font-bold text-slate-900 hover:text-lime-700">{student.fullName}</Link></td>
            <td className="px-1.5 sm:px-3 py-2 text-left table-cell-left font-mono text-slate-600 whitespace-nowrap">{student.studentCode}</td>
            <td className="px-1.5 sm:px-3 py-2 text-left table-cell-left font-mono text-slate-700 whitespace-nowrap">{student.cohortCode} / {student.className || "—"}</td>
            <td className={`px-1.5 sm:px-3 py-2 text-left table-cell-left font-semibold ${student.unregistered ? "text-sky-700" : "text-amber-700"}`}>{stateOf(student)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The button that opens a row. The row's click handler does the toggling, so the button only has to be reachable. */
function RowToggle({ open, children }: { open: boolean; children: ReactNode }) {
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <button type="button" aria-expanded={open} className="flex items-start gap-2 text-left cursor-pointer">
      <Chevron size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-slate-400" />
      <span>{children}</span>
    </button>
  );
}

function Empty({ columns, text }: { columns: number; text: string }) {
  return (
    <tr><td colSpan={columns} className="py-12 text-center text-slate-700">
      <FileCheck2 size={28} className="mx-auto mb-2 text-slate-400" />
      <span className="font-semibold">{text}</span>
    </td></tr>
  );
}

const OTHERS = "others";

/** The courses of an opened block; opening a course lists who has to retake it. */
function BlockDetail({ block }: { block: ElectiveBlock }) {
  const [openCode, setOpenCode] = useState("");
  const lines = [
    ...block.courses.map(course => ({ id: course.code, name: course.name, code: course.code, credits: `${course.credits} TC`,
      note: course.missingFor.length ? `Không có trong chương trình của ${course.missingFor.join("; ")}` : "",
      students: course.students, stateOf: (student: StuckStudent) => retakeStateText(student, course.code) })),
    { id: OTHERS, name: "Chưa rớt môn nào trong khối", code: "", credits: "", note: "Chỉ cần đăng ký thêm cho đủ tín chỉ",
      students: block.others, stateOf: stuckStateText },
  ];
  return (
    <div className="px-1 sm:px-4 py-3">
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500">
            <tr>
              <th scope="col" className="px-2 sm:px-3 py-2 text-left font-semibold table-cell-left">Môn trong khối</th>
              <th scope="col" className="hidden sm:table-cell w-36 px-3 py-2 text-left font-semibold table-cell-left">Mã HP</th>
              <th scope="col" className="hidden sm:table-cell w-20 px-3 py-2 text-center font-semibold table-cell-center">Số TC</th>
              <th scope="col" className="w-24 sm:w-44 px-1 sm:px-3 py-2 text-center font-semibold table-cell-center">Sinh viên cần học lại</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map(line => {
              const open = openCode === line.id;
              const some = line.students.length > 0;
              const title = (
                <>
                  <span className="block font-semibold text-slate-900">{line.name}</span>
                  {line.code && <span className="block font-mono text-slate-500 sm:hidden">{line.code}, {line.credits}</span>}
                  {line.note && <span className={`block ${line.id === OTHERS ? "text-slate-500" : "text-amber-700"}`}>{line.note}</span>}
                </>
              );
              return (
                <Fragment key={line.id}>
                  <tr onClick={some ? () => setOpenCode(open ? "" : line.id) : undefined} className={`${some ? "cursor-pointer transition hover:bg-lime-50/30" : ""} ${line.id === OTHERS ? "bg-slate-50/60" : ""}`}>
                    <td className="px-2 sm:px-3 py-2.5 text-left table-cell-left">
                      {some ? <RowToggle open={open}>{title}</RowToggle> : <span className="block pl-[23px]">{title}</span>}
                    </td>
                    <td className="hidden sm:table-cell px-3 py-2.5 text-left table-cell-left font-mono text-slate-500">{line.code}</td>
                    <td className="hidden sm:table-cell px-3 py-2.5 text-center table-cell-center text-slate-600">{line.credits}</td>
                    <td className={`px-1 sm:px-3 py-2.5 text-center table-cell-center font-mono text-sm font-bold ${some ? "text-slate-900" : "text-slate-400"}`}>{line.students.length}</td>
                  </tr>
                  {open && (
                    <tr className="bg-slate-50/70">
                      <td colSpan={4} className="px-1 sm:px-6 py-2">
                        <div className="max-h-96 overflow-auto rounded-lg border border-slate-200 bg-white"><Students students={line.students} stateOf={line.stateOf} stickyHeader /></div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Elective credits are short in a block, not in one course: each block opens onto the courses it can be filled with. */
function Electives({ rows, emptyText, openKey, onToggle }: { rows: StuckRow[] | null; emptyText: string; openKey: string; onToggle: (key: string) => void }) {
  const blocks = electiveBlocks(rows ?? []);
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-500 sm:uppercase sm:tracking-wider">
          <tr>
            <th scope="col" className="px-2 sm:px-4 py-3.5 text-left table-cell-left">Khối kiến thức</th>
            <th scope="col" className="w-24 sm:w-40 px-1 sm:px-3 py-3.5 text-center table-cell-center">Sinh viên thiếu</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {!rows ? <TableSkeletonRows columns={2} /> : blocks.length === 0 ? <Empty columns={2} text={emptyText} /> : blocks.map(block => {
            const open = openKey === block.key;
            return (
              <Fragment key={block.key}>
                <tr onClick={() => onToggle(block.key)} className="transition hover:bg-lime-50/20 cursor-pointer">
                  <td className="px-2 sm:px-4 py-3 text-left table-cell-left">
                    <RowToggle open={open}>
                      <span className="block text-sm font-bold text-slate-900">{block.name}</span>
                      {block.specialization && <span className="block text-xs text-slate-500">Chuyên ngành {block.specialization}</span>}
                    </RowToggle>
                  </td>
                  <td className="px-1 sm:px-3 py-3 text-center table-cell-center font-mono text-sm font-bold text-slate-900">{block.total}</td>
                </tr>
                {open && (
                  <tr className="bg-slate-50/70">
                    <td colSpan={2}><BlockDetail block={block} /></td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Which required courses and elective credits students still have to study, for the cohort, class and program chosen. */
export default function StuckCoursesTab({ term }: { term: TermOption | null }) {
  const { user, can } = useAuthStore();
  const [filters, setFilters] = useState<StuckFilters>({ cohortId: "", classId: "", programId: "" });
  const [cohorts, setCohorts] = useState<CohortOption[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [programs, setPrograms] = useState<ProgramOption[]>([]);
  const [catalogError, setCatalogError] = useState("");
  const [retry, setRetry] = useState(0);
  const [openKey, setOpenKey] = useState("");
  const [view, setView] = useState<StuckView>("courses");
  const [loaded, setLoaded] = useState<{ key: string; data: StuckResult | null; error: string } | null>(null);

  useEffect(() => {
    void loadCatalogs({
      cohorts: ["/api/v1/cohorts", "khóa"],
      classes: ["/api/v1/classes", "lớp"],
      programs: ["/api/v1/training-programs", "chương trình đào tạo"],
    }).then(({ data, message }) => {
      if (data.cohorts) setCohorts(data.cohorts as CohortOption[]);
      if (data.classes) setClasses(data.classes as ClassOption[]);
      if (data.programs) setPrograms(data.programs as ProgramOption[]);
      setCatalogError(message);
    });
  }, []);

  const url = stuckUrl(term?.id, filters);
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
        if (!controller.signal.aborted) setLoaded({ key: requestKey, data: body, error: "" });
      } catch (error) {
        if (!controller.signal.aborted) setLoaded({ key: requestKey, data: null, error: error instanceof Error ? error.message : LOAD_ERROR });
      }
    })();
    return () => controller.abort();
  }, [url, requestKey]);

  const visibleClasses = useMemo(() => filters.cohortId ? classes.filter(item => item.cohortId === filters.cohortId) : classes, [classes, filters.cohortId]);
  const lockedClass = lockedClassName(user?.role === "CLASS_ADVISOR", classes, user?.className);
  const scopeLabel = stuckScopeLabel({
    cohort: cohorts.find(item => item.id === filters.cohortId)?.cohortCode ?? "",
    className: classes.find(item => item.classId === filters.classId)?.className ?? "",
    program: programs.find(item => item.programCode === filters.programId)?.programCode ?? "",
  });
  const split = splitStuckRows(data?.rows ?? []);
  const { courses, electives } = split;
  const noStudents = data?.totalStudents === 0 ? "Không có sinh viên nào trong phạm vi đã chọn." : "";
  const toggle = (key: string) => setOpenKey(openKey === key ? "" : key);

  if (current?.error) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-800">
        <AlertTriangle className="mx-auto mb-2 text-rose-600" size={24} />
        <p className="font-semibold">{current.error}</p>
        <button type="button" onClick={() => { invalidateApiCache(); setRetry(value => value + 1); }} className="mt-3 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer">Thử lại</button>
      </div>
    );
  }

  return (
    <section aria-label="Môn đang kẹt của sinh viên" className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <div className="border-b border-slate-200 bg-slate-50/80 p-4 sm:p-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-base font-bold text-slate-900" aria-live="polite">
            {data ? `${data.stuckStudents} trên ${data.totalStudents} sinh viên còn phải học` : "Đang tải danh sách…"}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {view === "courses"
              ? "Môn bắt buộc đã rớt hoặc vắng thi, hay thuộc các học kỳ đã qua mà chưa đăng ký; không tính môn đang học hoặc chờ điểm"
              : "Sinh viên còn thiếu tín chỉ tự chọn của các học kỳ đã qua, theo khối kiến thức; không tính sinh viên đang học hoặc chờ điểm đủ số tín chỉ còn thiếu"} • {scopeLabel}
          </p>
        </div>
        {data && data.rows.length > 0 && can("student.export") && (
          <DownloadButton path={stuckUrl(term?.id, filters, scopeLabel)} fileName="mon_dang_ket.xlsx" className="inline-flex w-fit shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 hover:text-emerald-700 cursor-pointer">
            Xuất Excel
          </DownloadButton>
        )}
      </div>

      <div className="p-4 sm:p-5 space-y-4">
        {catalogError && <p role="alert" className="text-xs font-semibold text-amber-700">{catalogError}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Khóa sinh viên" value={filters.cohortId} onChange={event => { setFilters({ cohortId: event.target.value, classId: "", programId: filters.programId }); setOpenKey(""); }} className={selectClass}>
            <option value="">Tất cả các khóa</option>
            {cohorts.map(item => <option key={item.id} value={item.id}>Khóa {item.cohortCode}</option>)}
          </select>
          {lockedClass ? (
            <span className="flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 text-xs font-semibold text-slate-700"><span className="font-normal text-slate-400">Lớp:</span>{lockedClass}</span>
          ) : (
            <select aria-label="Lớp học" value={filters.classId} onChange={event => { setFilters({ ...filters, classId: event.target.value }); setOpenKey(""); }} className={selectClass}>
              <option value="">Tất cả các lớp</option>
              {visibleClasses.map(item => <option key={item.id || item.classId} value={item.classId}>{item.className || item.classId}</option>)}
            </select>
          )}
          <select aria-label="Chương trình đào tạo" value={filters.programId} onChange={event => { setFilters({ ...filters, programId: event.target.value }); setOpenKey(""); }} className={selectClass}>
            <option value="">Tất cả CTĐT</option>
            {programs.map(item => <option key={item.id || item.programCode} value={item.programCode}>{item.programCode}{item.programName ? ` - ${item.programName}` : ""}</option>)}
          </select>
        </div>

        <div className="flex flex-wrap gap-2">
          {stuckViews(split).map(item => (
            <button key={item.id} type="button" aria-pressed={view === item.id} onClick={() => { setView(item.id); setOpenKey(""); }} className={`rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${view === item.id ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
              {item.label}{data && <span className={`ml-1.5 font-mono ${view === item.id ? "text-slate-300" : "text-slate-400"}`}>{item.count}</span>}
            </button>
          ))}
        </div>

        {view === "electives" ? (
          <Electives rows={data ? electives : null} emptyText={noStudents || "Không còn sinh viên nào thiếu tín chỉ tự chọn."} openKey={openKey} onToggle={toggle} />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-500 sm:uppercase sm:tracking-wider">
                <tr>
                  <th scope="col" className="px-2 sm:px-4 py-3.5 text-left table-cell-left">Học phần bắt buộc</th>
                  <th scope="col" className="w-24 sm:w-40 px-1 sm:px-3 py-3.5 text-center table-cell-center">Sinh viên cần học</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {!data ? <TableSkeletonRows columns={2} /> : courses.length === 0 ? (
                  <Empty columns={2} text={noStudents || "Không còn sinh viên nào phải học thêm môn bắt buộc."} />
                ) : courses.map(row => {
                  const open = openKey === row.key;
                  return (
                    <Fragment key={row.key}>
                      <tr onClick={() => toggle(row.key)} className="transition hover:bg-lime-50/20 cursor-pointer">
                        <td className="px-2 sm:px-4 py-3 text-left table-cell-left">
                          <RowToggle open={open}>
                            <span className="block text-sm font-bold text-slate-900">{row.name}</span>
                            {row.code && <span className="block font-mono text-xs text-slate-500">{row.code}{row.semesterNo ? ` · ${studySemesterLabel(row.semesterNo)}` : ""}</span>}
                          </RowToggle>
                        </td>
                        <td className="px-1 sm:px-3 py-3 text-center table-cell-center font-mono text-sm font-bold text-slate-900">{row.students.length}</td>
                      </tr>
                      {open && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={2} className="px-1 sm:px-6 py-2"><Students students={row.students} /></td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
