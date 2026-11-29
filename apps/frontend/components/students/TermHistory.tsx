import React from "react";
import { formatDate } from "@/lib/dates";
import { shortTerm } from "@/lib/term-choice";
import { courseResultLabel, displayedCourseOutcome, type DisplayGrade } from "@/lib/student-academic-display";

type Outcome = "passed" | "failed" | "pending" | "unknown";
type Warning = "DECISION" | "APPEALED" | "LEAVE" | "PROVISIONAL";
/** One term of GET /api/v1/students/{id}/timeline. */
export type TermBlock = {
  term: { id: string; academicYear: string; termCode: string; isSummer: boolean; isCurrent: boolean };
  summary: { registeredCredits: number | null; creditsEarned: number | null; gpa10: number | null; gpa4: number | null;
    cumulativeCredits: number | null; cumulativeGpa10: number | null; cumulativeGpa4: number | null; classificationName: string | null } | null;
  yearLevel: { level: number; afterSummer: boolean } | null;
  warnings: Warning[] | null;
  decisions: Array<{ id: string; name: string; number: string; signedAt: string | null }> | null;
  attempts: Array<{ offeringId: string; courseCode: string; courseName: string; credits: number | null; score10: number | null;
    score4: number | null; mark: string | null; outcome: Outcome; attemptNo: number }>;
  summers: TermBlock[];
  afterSummer: { cumulativeCredits: number | null; debtCredits: number | null } | null;
};
type Recognised = DisplayGrade & { id: string; courseCode: string | null; courseName: string | null; credits: number | null; recognitionCode?: string };

const WARNINGS: Record<Warning, { label: string; tone: string }> = {
  DECISION: { label: "Cảnh báo: quyết định", tone: "text-red-700" },
  APPEALED: { label: "Đã được cứu xét", tone: "text-slate-700" },
  LEAVE: { label: "Nghỉ học có phép", tone: "text-slate-700" },
  PROVISIONAL: { label: "Cảnh báo: dự kiến", tone: "text-amber-800" },
};
const OUTCOME_TONE: Record<Outcome, string> = { passed: "text-emerald-700", failed: "text-red-700", pending: "text-amber-800", unknown: "text-slate-600" };
const number = (value: number | null | undefined) => value == null ? "—" : value.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
const termName = (term: TermBlock["term"]) => term.isSummer ? "Học kỳ hè" : shortTerm(term.termCode, term.academicYear);
/** Columns a phone has no room for; their figures move under the course name. */
const WIDE_ONLY = "hidden sm:table-cell px-3 py-2";
const CELL = "px-2 py-2 sm:px-3";
const underName = (parts: Array<string | false>) => parts.filter(Boolean).join(" · ");

/** The figures the School recorded for the term; a missing one is left out. */
function summaryFigures(summary: NonNullable<TermBlock["summary"]>) {
  const averages = (label: string, scale4: number | null, scale10: number | null) => {
    const values = [scale4 != null && `${number(scale4)} (hệ 4)`, scale10 != null && `${number(scale10)} (hệ 10)`].filter(Boolean);
    return values.length > 0 && `${label} ${values.join(" · ")}`;
  };
  const { registeredCredits: registered, creditsEarned: earned } = summary;
  const credits = registered != null && earned != null ? `Tín chỉ đăng ký/đạt ${number(registered)}/${number(earned)}`
    : registered != null ? `Tín chỉ đăng ký ${number(registered)}` : earned != null && `Tín chỉ đạt ${number(earned)}`;
  return [averages("GPA kỳ", summary.gpa4, summary.gpa10), averages("Tích lũy", summary.cumulativeGpa4, summary.cumulativeGpa10), credits]
    .filter(Boolean).join(" · ");
}

function Figures({ block }: { block: TermBlock }) {
  const figures = block.summary && summaryFigures(block.summary);
  return <p className={figures ? "text-slate-600" : "text-slate-500"}>{figures || "Trường chưa có tổng kết kỳ này."}</p>;
}

function Attempts({ block }: { block: TermBlock }) {
  if (!block.attempts.length) return <p className="py-2 text-slate-500">Không có lượt học nào trong kỳ này.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
          <tr>{["Mã HP", "Tên học phần", "TC", "Điểm 10", "Điểm 4", "Chữ", "Kết quả"].map(label => <th key={label} scope="col" className={["Mã HP", "TC", "Điểm 10", "Điểm 4"].includes(label) ? WIDE_ONLY : CELL}>{label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {block.attempts.map(attempt => (
            <tr key={attempt.offeringId}>
              <td className={`${WIDE_ONLY} font-mono`}>{attempt.courseCode}</td>
              <td className={CELL}>{attempt.courseName}{attempt.attemptNo > 1 && <span className="ml-2 text-amber-800">lần học thứ {attempt.attemptNo}</span>}
                <span className="block text-slate-500 sm:hidden">{underName([attempt.courseCode, attempt.credits != null && `${number(attempt.credits)} TC`, attempt.score10 != null && `Điểm 10: ${number(attempt.score10)}`, attempt.score4 != null && `Điểm 4: ${number(attempt.score4)}`])}</span>
              </td>
              <td className={WIDE_ONLY}>{number(attempt.credits)}</td>
              <td className={WIDE_ONLY}>{number(attempt.score10)}</td>
              <td className={WIDE_ONLY}>{number(attempt.score4)}</td>
              <td className={`${CELL} font-mono`}>{attempt.mark || "—"}</td>
              <td className={`${CELL} ${OUTCOME_TONE[attempt.outcome]}`}>{courseResultLabel(attempt.outcome, attempt.mark)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Decisions({ block }: { block: TermBlock }) {
  if (!block.decisions?.length) return null;
  return (
    <div>
      <p className="font-semibold text-slate-800">Quyết định trong kỳ</p>
      <ul className="mt-1 space-y-1 text-slate-600">
        {block.decisions.map(decision => (
          <li key={decision.id}>{decision.name || "Quyết định"} · {decision.number || "chưa có số"} · {decision.signedAt ? formatDate(decision.signedAt) : "chưa có ngày ký"}</li>
        ))}
      </ul>
    </div>
  );
}

const Marks = ({ block }: { block: TermBlock }) => (
  <>
    {block.term.isCurrent && <span className="font-semibold text-blue-800">Đang học</span>}
    {block.yearLevel && <span className="text-slate-600">Năm {block.yearLevel.level}{block.yearLevel.afterSummer ? " (sau hè)" : ""}</span>}
    {block.warnings?.map(warning => <span key={warning} className={`font-semibold ${WARNINGS[warning].tone}`}>{WARNINGS[warning].label}</span>)}
  </>
);

function Body({ block }: { block: TermBlock }) {
  // A term the School only attached decisions to has no results to report as missing.
  const decisionsOnly = !block.attempts.length && !(block.summary && summaryFigures(block.summary)) && Boolean(block.decisions?.length);
  const after = block.afterSummer && [
    block.afterSummer.cumulativeCredits != null && `tích lũy ${number(block.afterSummer.cumulativeCredits)} TC`,
    block.afterSummer.debtCredits != null && `nợ còn lại ${number(block.afterSummer.debtCredits)} TC`,
  ].filter(Boolean).join(", ");
  return (
    <div className="space-y-3">
      {!decisionsOnly && <Figures block={block} />}
      {after && <p className="font-semibold text-slate-800">{`Sau hè: ${after}`}</p>}
      {!decisionsOnly && <Attempts block={block} />}
      <Decisions block={block} />
    </div>
  );
}

/** The terms a student actually studied, newest first; a summer sits under the main term before it. */
export default function TermHistory({ terms, unscoped }: { terms: TermBlock[]; unscoped: Recognised[] }) {
  return (
    <div className="space-y-3 text-xs leading-5">
      {terms.length === 0 && <p className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-500">Chưa có học kỳ nào được ghi nhận.</p>}
      {terms.map((block, index) => (
        <details key={block.term.id} open={index === 0} className="rounded-2xl border border-slate-200 bg-white">
          <summary className="cursor-pointer px-4 py-3">
            <span className="inline-flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-x-3 gap-y-1 align-top">
              <strong className="text-sm text-slate-900">{shortTerm(block.term.termCode, block.term.academicYear)}</strong>
              <Marks block={block} />
            </span>
          </summary>
          <div className="space-y-4 border-t border-slate-100 px-4 py-3">
            <Body block={block} />
            {block.summers.map(summer => (
              <div key={summer.term.id} className="space-y-3 border-l-4 border-amber-200 pl-3">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><strong className="text-slate-900">{termName(summer.term)}</strong><Marks block={summer} /></p>
                <Body block={summer} />
              </div>
            ))}
          </div>
        </details>
      ))}
      {unscoped.length > 0 && (
        <section className="rounded-2xl border border-blue-100 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-900">Công nhận, chưa gắn học kỳ</h3>
          <p className="mt-1 text-slate-500">Trường không ghi học kỳ gốc cho các kết quả này, nên chúng không được tính lại vào GPA của kỳ nào.</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>{["Mã HP", "Tên học phần", "TC", "Ký hiệu", "Kết quả"].map(label => <th key={label} scope="col" className={["Mã HP", "TC"].includes(label) ? WIDE_ONLY : CELL}>{label}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {unscoped.map(item => {
                  const outcome = displayedCourseOutcome(item);
                  return (
                    <tr key={item.id}>
                      <td className={`${WIDE_ONLY} font-mono`}>{item.courseCode || "—"}</td>
                      <td className={CELL}>{item.courseName || "—"}<span className="block text-slate-500 sm:hidden">{underName([item.courseCode || false, item.credits != null && `${number(item.credits)} TC`])}</span></td>
                      <td className={WIDE_ONLY}>{number(item.credits)}</td>
                      <td className={`${CELL} font-mono`}>{item.recognitionCode || "—"}</td>
                      <td className={`${CELL} ${OUTCOME_TONE[outcome]}`}>{courseResultLabel(outcome, item.recognitionCode ?? null)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
