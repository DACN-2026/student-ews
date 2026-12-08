"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { readApiJson } from "@/lib/api-data";
import { LoadingIndicator } from "@/components/ui/LoadingState";
import { warningOutdatedThresholdNote, warningReasonSummary, warningRuleCode, type ProfileWarningReason } from "@/lib/student-warning-view";
import { shortSignal, type TermSignal } from "@/lib/term-signals";
import { sequenceTermLines, warningSequenceText, type StudentWarningSequenceView } from "@/lib/warning-sequence";
import { getLegalInfo } from "@/lib/warning-rule-details";
import { provisionalCauses, warningReasonStatement } from "@/lib/warning-reason-cause";
import { reasonGroups, type ReasonGroup } from "@/lib/warning-reason-groups";
import ProofTable, { CELL, CODE_CELL, CODE_COLUMN, CREDIT_COLUMN, NAME_CELL, NAME_COLUMN, NARROW_ONLY, NUMBER_CELL, RESULT_CELL, RESULT_COLUMN } from "./ProofTable";
import { WarningReasonCause, WarningReasonNotes, WarningReasonProof, WarningVerificationOverview, WarningVerificationProvider } from "./WarningVerification";

type Absence = { offeringId: string; courseCode: string; courseName: string; credits: number; isPass?: boolean | null; conditional?: boolean };
type Repeated = { courseCode: string; courseName: string; failedAttempts: number };

const LIST = "divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white";
const COURSES = "list-disc space-y-1 pl-5 text-xs leading-5 text-slate-800";
const SEQUENCE_BASIS = "Quyết định 600 và Thông báo 1270";

/** The regulation behind a line and how its figures are counted, kept one tap away. */
function Basis({ rules, children }: { rules: Array<{ name: string; text: string }>; children?: ReactNode }) {
  const lines = [...new Set(rules.map((rule) => `Căn cứ: ${rule.name}. ${rule.text}`))];
  return (
    <details className="text-xs leading-5 text-slate-600">
      <summary className="cursor-pointer text-slate-500 max-md:min-h-10">Căn cứ và cách tính</summary>
      <div className="mt-1 space-y-1">{children}{lines.map((line) => <p key={line}>{line}</p>)}</div>
    </details>
  );
}

function reasonBasis(reason: ProfileWarningReason) {
  const code = warningRuleCode(reason);
  const regulatory = reason.details.sourceType === "REGULATORY";
  const name = code.startsWith("ACADEMIC_") || code.includes("NO_REGISTRATION") ? SEQUENCE_BASIS
    : regulatory ? "Điều 18 – Quyết định 600/QĐ-ĐHĐL" : code.includes("PROGRESS") ? "Chuẩn tiến độ đào tạo của Trường" : "Tiêu chí theo dõi của hệ thống";
  return { name, text: `${getLegalInfo(reason).summary}${regulatory ? " Đây là thông tin đối chiếu, không thay thế quyết định xử lý học vụ." : ""}` };
}

/** A line that opens onto the data behind it; `note` is the little that cannot wait for that. */
function Opening({ title, note, aside, children }: { title: string; note?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3 py-2.5 text-xs hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--color-primary)] max-md:min-h-10">
        <span className="flex min-w-0 flex-1 basis-52 items-start gap-1.5 leading-5 text-slate-800">
          <ChevronDown size={14} aria-hidden="true" className="mt-0.5 shrink-0 -rotate-90 text-slate-500 group-open:rotate-0" />
          <span className="min-w-0"><span className="block font-semibold text-slate-900">{title}</span>{note && <span className="block text-slate-600">{note}</span>}</span>
        </span>
        {aside}
      </summary>
      <div className="space-y-3 border-t border-slate-100 px-3 py-3">{children}</div>
    </details>
  );
}

/** `assessed` names what the system found in the term it counts as expected. */
function SequenceTerms({ studentId, withNotes, assessed }: { studentId: string; withNotes?: boolean; assessed?: { term: string; causes: string } }) {
  const [view, setView] = useState<StudentWarningSequenceView | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    apiFetch(`/api/v1/academic-warnings/students/${encodeURIComponent(studentId)}/sequence`, { signal: controller.signal })
      .then((response) => readApiJson<StudentWarningSequenceView>(response))
      .then((data) => { if (!controller.signal.aborted) setView(data); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [studentId]);
  if (failed) return <p role="alert" className="text-xs text-red-700">Chưa tải được các học kỳ của chuỗi cảnh báo.</p>;
  if (!view) return <LoadingIndicator label="Đang tải các học kỳ…" />;
  const lines = sequenceTermLines(view.sequence?.terms).map((line) =>
    assessed?.causes && line.startsWith(`${assessed.term}: dự kiến`) ? `${line}, vì ${assessed.causes}` : line);
  const notes = withNotes ? warningSequenceText(view).notes : [];
  return (
    <>
      {lines.length ? <ul className={COURSES}>{lines.map((line) => <li key={line}>{line}</li>)}</ul>
        : !notes.length && <p className="text-xs text-slate-500">Hiện không có học kỳ nào trong chuỗi cảnh báo.</p>}
      {notes.length > 0 && <ul className="space-y-1 text-xs leading-5 text-slate-600">{notes.map((note) => <li key={note}>{note}</li>)}</ul>}
      {withNotes && <Basis rules={[{ name: SEQUENCE_BASIS, text: getLegalInfo({ reasonCode: "ACADEMIC_WARNING_SEQUENCE_REVIEW" }).summary }]} />}
    </>
  );
}

const SEQUENCE = "ACADEMIC_WARNING_SEQUENCE_REVIEW";
const absencesOf = (reason: ProfileWarningReason) => Array.isArray(reason.details.absenceCourses) ? reason.details.absenceCourses as Absence[] : [];
const repeatedOf = (reason: ProfileWarningReason) => Array.isArray(reason.details.affectedCourses) ? reason.details.affectedCourses as Repeated[] : [];
/** Rules whose records can be laid out; the others say why in a sentence. */
const hasRecords = (reason: ProfileWarningReason) => /ACCUMULATED_DEBT|PROGRESS|FAILED_CREDIT_RATIO|CUMULATIVE_GPA|TERM_GPA/.test(warningRuleCode(reason))
  || warningRuleCode(reason) === SEQUENCE || absencesOf(reason).length > 0 || repeatedOf(reason).length > 0;

function ReasonLine({ group, studentId, verifiable, termLabel, causes }: { group: ReasonGroup; studentId: string; verifiable: boolean; termLabel: string; causes: string }) {
  const codes = group.reasons.map(warningRuleCode);
  const absences = group.reasons.flatMap(absencesOf);
  const repeated = group.reasons.flatMap(repeatedOf);
  const sequence = codes.includes(SEQUENCE);
  // The rules whose grade or debt records are fetched; one table serves all of them.
  const fetched = codes.filter((code) => code !== "EARLY_EXAM_ABSENCE" && !(group.kind === "debt" && code !== codes[0]));
  const gradesShown = verifiable && group.kind === "term" && fetched.length > 0;
  return (
    <Opening title={group.title}
      note={sequence ? "Diện xét thôi học, chưa phải quyết định." : undefined}
      aside={group.figures.length > 0 && (
        // Thresholds keep one column, so the figures of every line end on the same edge.
        <span className="ml-auto grid grid-cols-[auto_11rem] items-baseline gap-x-3 leading-5 max-sm:ml-5 max-sm:w-full max-sm:grid-cols-[auto_minmax(0,1fr)]">
          {group.figures.map((figure) => <Fragment key={`${figure.label}-${figure.figure}`}>
            <span className="text-right max-sm:text-left">
              {figure.label && <span className="mr-1.5 text-slate-500">{figure.label}</span>}
              <strong className="font-semibold text-slate-900">{figure.figure}</strong>
            </span>
            <span className="text-slate-500">{figure.threshold && `ngưỡng ${figure.threshold}`}</span>
          </Fragment>)}
        </span>
      )}>
      {verifiable && !sequence && <WarningReasonCause ruleCodes={codes} />}
      {group.reasons.map((reason) => {
        const outdated = warningOutdatedThresholdNote(reason);
        return <Fragment key={reason.reasonCode}>
          {(!verifiable || !hasRecords(reason)) && <p className="text-xs leading-5 text-slate-800"><span className="font-semibold">Lý do:</span> {warningReasonStatement(reason, termLabel) ?? warningReasonSummary(reason)}</p>}
          {outdated && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">{outdated}</p>}
        </Fragment>;
      })}
      {absences.length > 0 && !gradesShown && <ProofTable columns={[CODE_COLUMN, NAME_COLUMN, CREDIT_COLUMN, RESULT_COLUMN]}>
        {absences.map((course) => <tr key={course.offeringId}>
          <td className={CODE_CELL}>{course.courseCode}</td>
          <td className={NAME_CELL}>{course.courseName}<span className={NARROW_ONLY}>{course.courseCode}</span>{course.conditional && <span className="block font-normal text-slate-500">Học phần điều kiện, không tính GPA</span>}</td>
          <td className={NUMBER_CELL}>{course.credits}</td>
          <td className={RESULT_CELL}>{typeof course.isPass !== "boolean" ? <span className="text-slate-500">Chưa rõ</span> : <span className={course.isPass ? "text-emerald-700" : "text-red-700"}>{course.isPass ? "Đạt" : "Không đạt"}</span>}</td>
        </tr>)}
      </ProofTable>}
      {repeated.length > 0 && <ProofTable columns={[CODE_COLUMN, NAME_COLUMN, { label: "Số lần không đạt", className: "w-44 text-center @max-2xl:w-28" }]}>
        {repeated.map((course) => <tr key={course.courseCode}>
          <td className={CODE_CELL}>{course.courseCode}</td>
          <td className={NAME_CELL}>{course.courseName}<span className={NARROW_ONLY}>{course.courseCode}</span></td>
          <td className={`${CELL} text-center font-mono font-bold text-red-700`}>{course.failedAttempts}</td>
        </tr>)}
      </ProofTable>}
      {sequence && <div className="space-y-1.5">
        <p className="text-xs font-semibold text-slate-800">Các học kỳ được tính</p>
        <SequenceTerms studentId={studentId} assessed={{ term: termLabel, causes }} />
      </div>}
      {verifiable && fetched.length > 0 && <WarningReasonProof ruleCode={fetched[0]} alsoCodes={fetched.slice(1)} absences={gradesShown ? absences : undefined} studentId={studentId} />}
      <Basis rules={group.reasons.map(reasonBasis)}>
        {group.reasons.map((reason) => <p key={reason.reasonCode}>{warningReasonSummary(reason)}</p>)}
        {verifiable && fetched.length > 0 && <WarningReasonNotes ruleCode={fetched[0]} />}
      </Basis>
    </Opening>
  );
}

/**
 * Why the student is on the list, each reason with the figures it was drawn from. The comparison with the
 * School's data belongs to a support case, so without one a line shows what was saved.
 */
export function CaseReasons({ caseId, studentId, resultId, termLabel, reasons, title = "Lý do cảnh báo", empty = "Kết quả mới nhất không còn lý do cảnh báo." }: {
  caseId?: string; studentId: string; resultId?: string; termLabel: string; reasons: ProfileWarningReason[]; title?: string; empty?: string;
}) {
  const list = <ul className={LIST}>{reasonGroups(reasons).map((group) => <li key={group.key}><ReasonLine group={group} studentId={studentId} verifiable={Boolean(caseId)} termLabel={termLabel} causes={provisionalCauses(reasons)} /></li>)}</ul>;
  return (
    <section aria-label="Lý do cảnh báo">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        {reasons.length > 0 && termLabel && <p className="text-xs text-slate-500">Số liệu {termLabel}</p>}
      </div>
      {!reasons.length ? <p className="text-xs text-slate-500">{empty}</p> : !caseId ? list : (
        <WarningVerificationProvider caseId={caseId} resultId={resultId}>
          <div className="space-y-2">
            <WarningVerificationOverview onlyProblems />
            {list}
          </div>
        </WarningVerificationProvider>
      )}
    </section>
  );
}

/** What is seen in the term in progress. Only lines with more to show open. */
export function TermSection({ studentId, label, signals, notes, empty, title }: { studentId: string; label?: string; signals?: TermSignal[]; notes?: string[]; empty?: string; title?: string }) {
  if (!signals?.length && !notes?.length && !empty) return null;
  return (
    <section aria-label="Việc kỳ này">
      <h3 className="mb-2 text-sm font-bold text-slate-900">{title ?? `Kỳ này${label ? ` (${label})` : ""}`}</h3>
      {!signals?.length ? empty && <p className="text-xs text-slate-500">{empty}</p> : <ul className={LIST}>
        {signals.map((signal) => (
          <li key={signal.code}>
            {signal.courses?.length ? (
              <Opening title={shortSignal(signal)}>
                <ul className={COURSES}>{signal.courses.map((course) => <li key={course.code}>{course.name} (<span className="font-mono">{course.code}</span>)</li>)}</ul>
              </Opening>
            ) : signal.code.startsWith("CHAIN_") ? (
              <Opening title={signal.text}><SequenceTerms studentId={studentId} withNotes /></Opening>
            ) : <p className="py-2.5 pl-8 pr-3 text-xs leading-5 text-slate-800">{signal.text}</p>}
          </li>
        ))}
      </ul>}
      {notes && notes.length > 0 && <ul className="mt-2 space-y-1 text-xs leading-5 text-slate-600">{notes.map((note) => <li key={note}>{note}</li>)}</ul>}
    </section>
  );
}
