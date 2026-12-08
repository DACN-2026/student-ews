"use client";

import { formatHistoryDate } from "@/lib/warning-history";
import { shortTerm } from "@/lib/term-choice";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, ChevronDown, RefreshCw } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { LoadingIndicator } from "@/components/ui/LoadingState";
import { standingEvidenceNote } from "@/lib/warning-standing-note";
import { studySemesterLabel } from "@/lib/study-semester";
import { decimal } from "@/lib/format-number";
import { readApiJson } from "@/lib/api-data";
import { cumulativeCause, debtCause, gpaHistory, termCoursesCause, termDropCause } from "@/lib/warning-reason-cause";
import type { TermSummary } from "@/lib/term-transcript";
import ProofTable, { CELL, CODE_CELL, CODE_COLUMN, CREDIT_COLUMN, MARK_COLUMNS, NAME_CELL, NAME_COLUMN, NARROW_ONLY, NUMBER_CELL, SCORE4_CELL, WIDE_ONLY } from "./ProofTable";

type EvidenceCheck = { key: string; label: string; status: "MATCHED" | "CHANGED" | "UNAVAILABLE"; recorded: number | null; current: number | null };
type Course = { isPass?: boolean | null; courseCode: string; courseName: string; credits: number; semesterNo?: number | null; status?: string; letter?: string | null; requirementType?: string; score10?: number | null; score4?: number | null; attemptCount?: number };
export type WarningEvidence = {
  context: { resultId: string; academicYear: string; termCode: string; programCode: string | null; capturedAt: string; checkedAt: string };
  checks: EvidenceCheck[];
  unavailableSources: string[];
  courseNames: Record<string, string>;
  debt: {
    accumulatedDebtCredits?: number | null;
    outstandingCourses?: string[];
    electiveSelections?: Array<{ semesterNo: number; requiredCredits: number | null; passedCredits: number; failedCredits?: number; initialDebtCredits?: number; remainingDebtCredits: number; failedCourseCodes: string[]; choiceCourses?: Course[] }>;
    replacements?: Array<{ semesterNo: number; donorCourseCode: string; settledDebtCredits: number; settledCourses: Array<{ courseCode: string; credits: number }> }>;
  } | null;
  term: { gpa4: number | null; cumulativeGpa4: number | null; registeredCredits: number | null; failedCredits: number | null; courses: Array<Course & { id: string; score4: number | null; score10: number | null; excludedFromGpa: boolean }> };
  progress: { latestSemester: number; expectedCredits: number; earnedCredits: number; electiveMissingCredits: number; missingRequiredCourses: Course[]; semesters: Array<{ semesterNo: number; plannedCredits: number | null; earnedCredits: number; mandatoryCredits: number | null; electivePlannedCredits: number | null; courses: Course[] }> } | null;
};
type Verification = { data: WarningEvidence | null; error: string; retry: () => void };
const VerificationContext = createContext<Verification>({ data: null, error: "", retry: () => {} });

export function WarningVerificationProvider({ caseId, resultId, children }: { caseId: string; resultId?: string; children: ReactNode }) {
  const [data, setData] = useState<WarningEvidence | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const query = resultId ? `?${new URLSearchParams({ resultId })}` : "";
        const response = await apiFetch(`/api/v1/academic-warnings/interventions/${caseId}/evidence${query}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error(response.status === 403 ? "Không có quyền xem dữ liệu đối chiếu." : "Chưa tải được dữ liệu đối chiếu. Kết quả cảnh báo vẫn được giữ nguyên.");
        const result: WarningEvidence = await response.json();
        if (resultId && result.context.resultId !== resultId) throw new Error("Kết quả cảnh báo đã được cập nhật. Đóng và mở lại bảng chi tiết để xem đúng lần đánh giá.");
        if (!controller.signal.aborted) setData(result);
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Không thể tải dữ liệu đối chiếu.");
      }
    })();
    return () => controller.abort();
  }, [caseId, resultId, attempt]);
  const retry = () => { setError(""); setData(null); setAttempt((value) => value + 1); };
  return <VerificationContext.Provider value={{ data, error, retry }}>{children}</VerificationContext.Provider>;
}

const period = (year: string, term: string) => shortTerm(term, year);
const date = (value: string) => formatHistoryDate(value);
function numeric(value: number | null | undefined) { return value == null || !Number.isFinite(value) ? "—" : String(value).replace(".", ","); }
function CheckStatus({ check }: { check?: EvidenceCheck }) {
  if (!check) return null;
  return <span className={`inline-flex shrink-0 items-center gap-1 text-xs font-medium ${check.status === "MATCHED" ? "text-slate-600" : check.status === "CHANGED" ? "text-red-700" : "text-slate-500"}`}>
    {check.status === "MATCHED" ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
    {check.status === "MATCHED" ? "Đúng với số liệu kỳ xét" : check.status === "CHANGED" ? "Số liệu đã thay đổi sau khi đánh giá" : "Chưa kiểm tra xong"}
  </span>;
}

export function WarningVerificationOverview({ onlyProblems }: { onlyProblems?: boolean }) {
  const { data, error, retry } = useContext(VerificationContext);
  if (error) return <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"><p>{error}</p><button type="button" onClick={retry} className="mt-2 inline-flex items-center gap-1 font-semibold underline cursor-pointer"><RefreshCw size={12} />Thử đối chiếu lại</button></div>;
  // The student panel says nothing while all is well: each reason shows its own check when opened.
  if (onlyProblems && (!data || (data.checks.every((check) => check.status === "MATCHED") && !data.unavailableSources.length))) return null;
  if (!data) return <div className="rounded-xl border border-slate-200 bg-slate-50 p-3"><LoadingIndicator label="Đang kiểm tra dữ liệu của học kỳ cảnh báo…" /></div>;
  const changed = data.checks.filter((check) => check.status === "CHANGED");
  const matched = data.checks.filter((check) => check.status === "MATCHED");
  const unavailable = data.checks.filter((check) => check.status === "UNAVAILABLE");
  return <section aria-label="Mốc và kết quả đối chiếu cảnh báo" className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-xs space-y-2.5">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-slate-900">Cảnh báo tại {period(data.context.academicYear, data.context.termCode)}</h3><span className="text-slate-500">Chương trình đào tạo: {data.context.programCode || "Chưa xác định"}</span></div>
    <p className="text-xs text-slate-500">Ghi nhận {date(data.context.capturedAt)} · Đối chiếu {date(data.context.checkedAt)}</p>
    {(changed.length > 0 || matched.length === 0 || unavailable.length > 0 || data.unavailableSources.length > 0) && <div className="border-t border-slate-200 pt-2.5 space-y-1.5">
      {changed.length > 0 ? <p className="font-semibold text-red-700">Có {changed.length} chỉ số đã thay đổi sau khi đánh giá. Hãy kiểm tra và đánh giá lại cảnh báo trước khi kết luận.</p> : matched.length === 0 ? <p className="font-medium text-slate-600">Chưa hoàn tất kiểm tra số liệu của lần cảnh báo này. Hãy thử đối chiếu lại.</p> : null}
      {(unavailable.length > 0 || data.unavailableSources.length > 0) && <p className="text-amber-800">Chưa đối chiếu đủ: {[...new Set([...unavailable.map((check) => check.label), ...data.unavailableSources])].join(", ")}.</p>}
    </div>}
  </section>;
}

/** What a letter cannot say by itself about a curriculum course. */
function courseNote(course: Course) {
  if (course.status === "PASSED") return course.letter ? null : "Đạt";
  if (course.letter === "VT") return null;
  if (course.status === "FAILED") return course.letter ? null : "Chưa đạt";
  if (course.status === "NO_SCORE" || course.status === "PENDING") return "Chờ điểm";
  return course.status === "NOT_COMPLETED" && course.attemptCount === 0 ? "Chưa học" : "Chưa hoàn thành";
}

function MarkCells({ score10, score4, letter, passed, failed, notes }: { score10?: number | null; score4?: number | null; letter?: string | null; passed: boolean; failed: boolean; notes: Array<string | false | null> }) {
  return <>
    <td className={NUMBER_CELL}>{numeric(score10)}</td>
    <td className={SCORE4_CELL}>{numeric(score4)}</td>
    <td className={`${CELL} text-center`}>{letter && <span className={`font-mono font-bold ${failed ? "text-red-700" : passed ? "text-emerald-700" : "text-slate-500"}`}>{letter}</span>}{notes.filter(Boolean).map((note) => <span key={String(note)} className={`block ${!letter && failed ? "text-red-700" : "text-slate-500"}`}>{note}</span>)}</td>
  </>;
}

/** Under the name on a narrow table: the scale-4 score once its column is gone. */
function NarrowScore4({ value }: { value?: number | null }) {
  return value == null ? null : <span className="@sm:hidden">{` · hệ 4: ${numeric(value)}`}</span>;
}

/** What in the data below produced the figure. */
function Cause({ text }: { text: string | null }) {
  return text ? <p className="leading-5 text-slate-800"><span className="font-semibold">Nguyên nhân:</span> {text}</p> : null;
}
const creditsOf = (courses: Array<{ credits: number }>) => courses.reduce((total, course) => total + course.credits, 0);

/** The side column is the semester a course is planned for, or, within one semester, whether it is required. */
function CourseTable({ courses, side = "semester" }: { courses: Course[]; side?: "semester" | "kind" | "none" }) {
  const sideText = (course: Course) => side === "kind" ? course.requirementType === "mandatory" ? "Bắt buộc" : "Tự chọn"
    : course.semesterNo != null ? studySemesterLabel(course.semesterNo) : "—";
  return <ProofTable columns={[CODE_COLUMN, NAME_COLUMN, ...(side === "none" ? [] : [{ label: side === "kind" ? "Loại" : "Học kỳ", className: `w-32 ${WIDE_ONLY}` }]), CREDIT_COLUMN, ...MARK_COLUMNS]}>
    {courses.map((course) => <tr key={course.courseCode} data-course-code={course.courseCode} data-course-status={course.status}>
      <td className={CODE_CELL}>{course.courseCode}</td>
      <td className={NAME_CELL}>{course.courseName}<span className={NARROW_ONLY}>{course.courseCode}{side !== "none" && <> · <span className="whitespace-nowrap">{sideText(course)}</span></>}<NarrowScore4 value={course.score4} /></span></td>
      {side !== "none" && <td className={`${CELL} text-slate-600 ${WIDE_ONLY}`}>{sideText(course)}</td>}
      <td className={NUMBER_CELL}>{course.credits}</td>
      <MarkCells score10={course.score10} score4={course.score4} letter={course.letter} passed={course.status === "PASSED"} failed={course.status === "FAILED" || course.letter === "VT"}
        notes={[courseNote(course), (course.attemptCount ?? 0) > 1 && `${course.attemptCount} lượt học`]} />
    </tr>)}
  </ProofTable>;
}

/** The debt split into the required courses not passed and the elective choices still short. */
function debtParts(data: WarningEvidence) {
  const debt = data.debt;
  const selections = debt?.electiveSelections;
  const elective = selections?.reduce((sum, selection) => sum + selection.remainingDebtCredits, 0);
  const outstanding = new Set(debt?.outstandingCourses || []);
  return {
    elective: elective ?? null,
    mandatory: elective != null && debt?.accumulatedDebtCredits != null ? debt.accumulatedDebtCredits - elective : null,
    owed: selections?.filter((selection) => selection.remainingDebtCredits > 0) || [],
    courses: data.progress?.missingRequiredCourses.filter((course) => outstanding.has(course.courseCode)) || [],
  };
}

type ElectiveSelection = NonNullable<NonNullable<WarningEvidence["debt"]>["electiveSelections"]>[number];

/** Said only when other credits cover part of a listed choice: its three figures alone would not add up. */
const coveredNote = ({ initialDebtCredits, remainingDebtCredits }: ElectiveSelection) =>
  initialDebtCredits != null && initialDebtCredits > remainingDebtCredits ? ` Đã được bù ${initialDebtCredits - remainingDebtCredits} tín chỉ.` : "";

/** How debt is counted, and the failed electives that another semester's extra credits cover. */
export function DebtNotes({ data }: { data: WarningEvidence | null }) {
  const list = data?.debt?.replacements ?? [];
  const name = (code: string) => data?.courseNames[code] || code;
  const planned = (code: string) => {
    const semester = data?.progress?.semesters.find((item) => item.courses.some((course) => course.courseCode === code));
    return semester ? ` (${studySemesterLabel(semester.semesterNo)})` : "";
  };
  return <>
    <p>Nợ tự chọn tính theo số tín chỉ cần chọn của từng kỳ và phần đã được bù; không cộng toàn bộ tín chỉ của các môn từng không đạt.</p>
    {list.length > 0 && <>
      <p>Đã được bù, không còn tính nợ: {list.reduce((sum, item) => sum + item.settledDebtCredits, 0)} tín chỉ</p>
      <ul className="list-disc space-y-1 pl-5">{list.map((item, index) => <li key={index}>
        {`${item.settledCourses.map((course) => `${name(course.courseCode)}${planned(course.courseCode)}`).join(", ")}: bù bằng ${name(item.donorCourseCode)}, học dư ở ${studySemesterLabel(item.semesterNo)}.`}
      </li>)}</ul>
    </>}
  </>;
}

function DebtEvidence({ data }: { data: WarningEvidence }) {
  const debt = data.debt;
  if (!debt) return <p className="text-slate-500">Lần đánh giá này chưa lưu đủ bằng chứng nợ tín chỉ.</p>;
  const { elective: electiveDebt, owed, courses: mandatory } = debtParts(data);
  return <div className="space-y-2">
    {mandatory.length > 0 && <div className="space-y-1.5"><h4 className="font-semibold text-slate-700">{`Học phần bắt buộc còn nợ: ${mandatory.length} môn, ${creditsOf(mandatory)} tín chỉ`}</h4><CourseTable courses={mandatory} /></div>}
    {owed.length > 0 && <div className="space-y-2"><h4 className="font-semibold text-slate-700">{`Tự chọn còn thiếu: ${electiveDebt} tín chỉ`}</h4>
      {owed.map((selection, index) => <div key={`${selection.semesterNo}-${index}`} className="space-y-1.5">
        <p className="leading-5 text-slate-700">{`${studySemesterLabel(selection.semesterNo)}: ${selection.requiredCredits == null ? "" : `cần chọn ${selection.requiredCredits} tín chỉ, đã đạt ${selection.passedCredits}, `}còn nợ ${selection.remainingDebtCredits}.${coveredNote(selection)}`}</p>
        {selection.choiceCourses?.length
          // Courses taken first, then the ones still open to choose.
          ? <CourseTable side="none" courses={[...selection.choiceCourses].sort((a, b) => Number(!a.attemptCount) - Number(!b.attemptCount))} />
          : <p className="leading-5 text-slate-600">Không đạt: {selection.failedCourseCodes.map((code) => `${data.courseNames[code] || code} (${code})`).join("; ") || "—"}</p>}
      </div>)}
    </div>}
  </div>;
}

type TermCourse = WarningEvidence["term"]["courses"][number];

function gradeNote(course: TermCourse) {
  if (course.letter === "VT") return null;
  if (course.status === "PASSED") return course.letter ? null : "Đạt";
  if (course.status === "FAILED") return course.letter ? null : "Không đạt";
  return course.status === "PENDING" ? "Chờ điểm" : "Chưa xác định kết quả";
}

function GradeTable({ courses }: { courses: TermCourse[] }) {
  return <ProofTable columns={[CODE_COLUMN, NAME_COLUMN, CREDIT_COLUMN, ...MARK_COLUMNS]}>
    {courses.map((course) => <tr key={course.id}>
      <td className={CODE_CELL}>{course.courseCode}</td>
      <td className={NAME_CELL}>{course.courseName}<span className={NARROW_ONLY}>{course.courseCode}<NarrowScore4 value={course.score4} /></span></td>
      <td className={NUMBER_CELL}>{course.credits}</td>
      <MarkCells score10={course.score10} score4={course.score4} letter={course.letter} passed={course.status === "PASSED" || course.isPass === true}
        failed={course.status === "FAILED" || course.isPass === false} notes={[gradeNote(course), course.excludedFromGpa && "Không tính GPA"]} />
    </tr>)}
  </ProofTable>;
}

type AbsentCourse = { courseCode: string; courseName: string; conditional?: boolean };

/** `absences` names missed exams the rule counted that the term table leaves out. */
function GradeEvidence({ data, absences = [] }: { data: WarningEvidence; absences?: AbsentCourse[] }) {
  const { courses } = data.term;
  if (!courses.length) return <p className="text-slate-500">Chưa có bảng điểm học phần ở học kỳ này.</p>;
  const failed = courses.filter((course) => course.isPass === false || course.status === "FAILED");
  const passed = courses.filter((course) => !failed.includes(course) && (course.isPass === true || course.status === "PASSED"));
  const groups: Array<[string, TermCourse[]]> = [["Không đạt", failed], ["Đạt", passed], ["Chưa có kết quả", courses.filter((course) => !failed.includes(course) && !passed.includes(course))]];
  const outside = absences.filter((absent) => !courses.some((course) => course.courseCode === absent.courseCode));
  return <div className="space-y-2">
    {groups.filter(([, list]) => list.length).map(([label, list]) => <div key={label} className="space-y-1.5">
      <h4 className="font-semibold text-slate-700">{`${label}: ${list.length} môn, ${creditsOf(list)} tín chỉ`}</h4>
      <GradeTable courses={list} />
    </div>)}
    {outside.length > 0 && <p className="leading-5 text-slate-600">Ngoài bảng, còn vắng thi: {outside.map((course) => `${course.courseName} (${course.courseCode})${course.conditional ? ", học phần điều kiện, không tính GPA" : ""}`).join("; ")}.</p>}
  </div>;
}

export function GpaHistoryTable({ rows, cumulative }: { rows: TermSummary[]; cumulative: boolean }) {
  if (!rows.length) return <p className="text-slate-500">Chưa có GPA của học kỳ nào.</p>;
  const value = (gpa: number | null) => gpa == null ? "—" : decimal(gpa);
  return <div className="space-y-2">
    <Cause text={cumulative ? cumulativeCause(rows) : termDropCause(rows)} />
    <ProofTable columns={[{ label: "Học kỳ" }, { label: "GPA học kỳ", className: "w-32 text-center @max-2xl:w-24" }, { label: "GPA tích lũy", className: "w-32 text-center @max-2xl:w-24" }]}>
      {rows.map((row, index) => <tr key={`${row.academicYear}-${row.termCode}`} className={index === rows.length - 1 ? "bg-slate-50 font-bold" : ""}>
        <td className={NAME_CELL}>{period(String(row.academicYear), String(row.termCode))}</td>
        <td className={NUMBER_CELL}>{value(row.gpa4)}</td>
        <td className={NUMBER_CELL}>{value(row.cumulativeGpa4)}</td>
      </tr>)}
    </ProofTable>
  </div>;
}

/** The School's term GPAs up to the term assessed: what a cumulative figure, or a fall, is made of. */
function GpaHistory({ studentId, context, cumulative }: { studentId: string; context: WarningEvidence["context"]; cumulative: boolean }) {
  const [rows, setRows] = useState<TermSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const { academicYear, termCode, programCode } = context;
  useEffect(() => {
    const controller = new AbortController();
    apiFetch(`/api/v1/students/${encodeURIComponent(studentId)}/grades/summary`, { signal: controller.signal })
      .then((response) => readApiJson<{ terms?: TermSummary[] }>(response))
      .then((result) => { if (!controller.signal.aborted) setRows(gpaHistory(result.terms ?? [], { academicYear, termCode, programCode })); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [studentId, academicYear, termCode, programCode]);
  return <div className="space-y-2">
    {failed ? <p role="alert" className="text-red-700">Chưa tải được GPA các học kỳ.</p> : !rows ? <LoadingIndicator label="Đang tải GPA các học kỳ…" /> : <GpaHistoryTable rows={rows} cumulative={cumulative} />}
    <p><Link href={`/students/${encodeURIComponent(studentId)}?tab=grades`} className="inline-flex items-center font-semibold text-[var(--color-primary)] underline max-md:min-h-10">Xem điểm từng học kỳ trong Bảng điểm</Link></p>
  </div>;
}

const SEMESTER_ROW = "grid grid-cols-[minmax(0,1fr)_6rem_5rem_4rem] items-center gap-2 px-3 @max-2xl:grid-cols-[minmax(0,1fr)_4.5rem_3.5rem_2.5rem]";

function ProgressEvidence({ data }: { data: WarningEvidence }) {
  const progress = data.progress;
  if (!progress) return <p className="text-slate-500">Chưa đối chiếu được tiến độ của đúng chương trình đào tạo tại học kỳ này.</p>;
  const requiredMissing = progress.missingRequiredCourses.reduce((sum, course) => sum + course.credits, 0);
  return <div className="space-y-2">
    <Cause text={`${progress.latestSemester ? `Đến hết ${studySemesterLabel(progress.latestSemester)}` : "Chưa có kỳ kết thúc"}: ${progress.expectedCredits} TC theo lộ trình − ${progress.earnedCredits} TC đã đạt = ${Math.max(0, progress.expectedCredits - progress.earnedCredits)} TC thiếu tiến độ.`} />
    <div className="@container"><div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className={`${SEMESTER_ROW} border-b border-slate-200 bg-slate-50 py-2 font-bold uppercase tracking-wider text-slate-500 @max-2xl:tracking-normal`}><span>Học kỳ</span><span className="text-center">Kế hoạch</span><span className="text-center">Đã đạt</span><span className="text-center">Lệch</span></div>
      <div className="divide-y divide-slate-100">
        {progress.semesters.map((semester) => <details key={semester.semesterNo} className="group">
          <summary className={`${SEMESTER_ROW} list-none cursor-pointer py-2 hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-primary)] max-md:min-h-10`} aria-label={`Xem học phần ${studySemesterLabel(semester.semesterNo)}`}>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-medium text-slate-800"><ChevronDown size={14} aria-hidden="true" className="shrink-0 -rotate-90 text-slate-500 group-open:rotate-0" />{studySemesterLabel(semester.semesterNo)}</span><span className="text-center font-mono text-slate-700">{numeric(semester.plannedCredits)}</span><span className="text-center font-mono text-slate-700">{semester.earnedCredits}</span><span className={`text-center font-mono font-bold ${semester.plannedCredits != null && semester.earnedCredits < semester.plannedCredits ? "text-red-700" : "text-emerald-700"}`}>{semester.plannedCredits == null ? "—" : `${semester.earnedCredits > semester.plannedCredits ? "+" : ""}${semester.earnedCredits - semester.plannedCredits}`}</span>
          </summary>
          <div className="space-y-1.5 border-t border-slate-100 bg-slate-50/60 p-2">
            <p className="text-slate-500">Kế hoạch: {numeric(semester.mandatoryCredits)} TC bắt buộc + {numeric(semester.electivePlannedCredits)} TC tự chọn.</p>
            <CourseTable courses={semester.courses} side="kind" />
          </div>
        </details>)}
      </div>
    </div></div>
    {progress.missingRequiredCourses.length > 0 && <div className="space-y-1.5"><h4 className="font-semibold text-slate-800">{progress.missingRequiredCourses.length} môn bắt buộc của các học kỳ đã qua chưa hoàn thành ({requiredMissing} TC)</h4><CourseTable courses={progress.missingRequiredCourses} /></div>}
  </div>;
}

const evidenceKind = (ruleCode: string) => ruleCode.includes("ACCUMULATED_DEBT") ? "debt" : ruleCode.includes("PROGRESS") ? "progress" : ruleCode.includes("FAILED_CREDIT_RATIO") ? "failedRatio" : ruleCode.includes("CUMULATIVE_GPA") ? "cumulativeGpa" : ruleCode.includes("TERM_GPA") ? "termGpa" : null;
type EvidenceKind = NonNullable<ReturnType<typeof evidenceKind>>;
function StandingProof({ ruleCode }: { ruleCode: string }) {
  const { data, error } = useContext(VerificationContext);
  if (!data) return error ? <p className="text-xs text-slate-500">Chưa tải được nguồn đối chiếu hồ sơ học vụ.</p> : <LoadingIndicator label="Đang đối chiếu hồ sơ học vụ…" />;
  const check = data.checks.find(item => item.key === "standing");
  return <div className="space-y-1 text-xs"><p><CheckStatus check={check} /></p>{check?.status === "CHANGED" && <p role="alert" className="rounded-lg bg-amber-50 p-2.5 leading-5 text-amber-900">{standingEvidenceNote(ruleCode, true)}</p>}</div>;
}

export function WarningEvidenceDetail({ data, kind, studentId, drop = false, also = [], absences }: { data: WarningEvidence; kind: EvidenceKind; studentId: string; drop?: boolean; also?: EvidenceKind[]; absences?: AbsentCourse[] }) {
  // Several rules can share one body of records; the check shown is the one furthest from matching.
  const checks = data.checks.filter((item) => item.key === kind || also.some((other) => other === item.key));
  const check = checks.find((item) => item.status === "CHANGED") ?? checks.find((item) => item.status === "UNAVAILABLE") ?? checks[0];
  return <div className="space-y-2 text-xs">
    {checks.filter((item) => item.status === "CHANGED").map((item) => <p key={item.key} role="alert" className="rounded-lg bg-amber-50 p-2.5 leading-5 text-amber-900">{checks.length > 1 && `${item.label}. `}Lúc đánh giá: {numeric(item.recorded)}. Số liệu hiện tại của cùng kỳ: {numeric(item.current)}. {item.recorded === item.current && "Tổng số không đổi nhưng học phần hoặc cách phân bổ đã thay đổi. "}Cảnh báo vẫn theo lần đánh giá cũ cho đến khi được đánh giá lại.</p>)}
    {kind === "debt" ? <DebtEvidence data={data} />
      : kind === "progress" ? <ProgressEvidence data={data} />
      // One term's grades cannot show a figure drawn from every term, or a fall between two.
      : drop || kind === "cumulativeGpa" ? <GpaHistory studentId={studentId} context={data.context} cumulative={kind === "cumulativeGpa"} />
      : <GradeEvidence data={data} absences={absences} />}
    {check && <p><CheckStatus check={check} /></p>}
  </div>;
}

/** In one sentence, what in the records produced the figure; null where the records themselves must be read. */
export function evidenceCause(data: WarningEvidence, kind: EvidenceKind, gpa = false) {
  if (kind === "debt") return data.debt ? debtCause(debtParts(data)) : null;
  return kind === "failedRatio" || kind === "termGpa" ? termCoursesCause(data.term, gpa) : null;
}

/** The cause under a closed line, once the records have arrived. */
export function WarningReasonCause({ ruleCodes }: { ruleCodes: string[] }) {
  const { data } = useContext(VerificationContext);
  const codes = ruleCodes.filter((code) => !code.includes("DROP"));
  const kind = codes.map(evidenceKind).find(Boolean);
  const text = data && kind ? evidenceCause(data, kind, codes.some((code) => evidenceKind(code) === "termGpa")) : null;
  return text ? <span className="block text-slate-600">{text}</span> : null;
}

/** How the figures of one reason are counted; kept with its basis, out of the way of the figures. */
export function WarningReasonNotes({ ruleCode }: { ruleCode: string }) {
  const { data } = useContext(VerificationContext);
  const standing = standingEvidenceNote(ruleCode, false);
  // Records that moved are already announced beside the check.
  if (standing) return data?.checks.find((item) => item.key === "standing")?.status === "CHANGED" ? null : <p>{standing}</p>;
  const kind = evidenceKind(ruleCode);
  if (kind === "debt") return <DebtNotes data={data} />;
  if (kind === "termGpa" || kind === "cumulativeGpa") return <p>GPA lấy theo bảng tổng hợp điểm của Trường, không tính lại bằng điểm tốt nhất qua các lần học.</p>;
  if (kind !== "progress") return null;
  const progress = data?.progress;
  return <p>Các cột tín chỉ không tính học phần điều kiện. Môn tự chọn là danh sách để chọn, không cần học hết; môn có một lượt học đạt là được ghi nhận tín chỉ.{progress && ` Tính theo từng môn và nhóm môn của chương trình đào tạo, còn thiếu ${progress.missingRequiredCourses.reduce((sum, course) => sum + course.credits, 0)} TC bắt buộc và ${progress.electiveMissingCredits} TC tự chọn; số này có thể khác tổng tín chỉ theo lộ trình.`}</p>;
}

/** The data behind one line already opened; `alsoCodes` are the other rules read from the same records. */
export function WarningReasonProof({ ruleCode, studentId, alsoCodes = [], absences }: { ruleCode: string; studentId: string; alsoCodes?: string[]; absences?: AbsentCourse[] }) {
  const { data, error } = useContext(VerificationContext);
  if (standingEvidenceNote(ruleCode, false)) return <StandingProof ruleCode={ruleCode} />;
  const kind = evidenceKind(ruleCode);
  if (!kind) return null;
  if (!data) return error ? <p className="text-xs text-slate-500">Chưa tải được bằng chứng; bấm thử đối chiếu lại ở trên.</p> : <LoadingIndicator label="Đang tải bằng chứng đối chiếu…" />;
  return <WarningEvidenceDetail data={data} kind={kind} studentId={studentId} drop={ruleCode.includes("DROP")} also={alsoCodes.flatMap((code) => evidenceKind(code) ?? [])} absences={absences} />;
}
