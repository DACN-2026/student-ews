import React, { useState } from "react";
import { ChevronDown, ChevronRight, Layers } from "lucide-react";
import TranscriptContext from "@/components/students/TranscriptContext";
import SemesterTermSummary from "@/components/training-progress/SemesterTermSummary";
import type { StudentTrainingProgressData } from "@/components/training-progress/types";
import TextLabel from "@/components/ui/TextLabel";
import { academicExplanation } from "@/lib/academic-explanation";
import { decimal } from "@/lib/format-number";
import { courseResultLabel, displayedCourseOutcome } from "@/lib/student-academic-display";
import { shortTerm } from "@/lib/term-choice";
import { termTranscript, type TermAttempt, type TermSummary } from "@/lib/term-transcript";

type Term = ReturnType<typeof termTranscript>[number];
type CurriculumCourse = { courseCode: string; requirementType?: string; isConditional?: boolean };

const code = (value: string) => value.trim().toUpperCase();
const score = (value: number | null) => value == null ? "—" : decimal(value, 1);
const STATUS_TONE = { passed: "text-emerald-800", failed: "text-rose-800", pending: "text-amber-800", unknown: "text-slate-600" };
const COLUMNS = [["Mã HP", "left"], ["Tên học phần", "left"], ["TC", "center"], ["Loại HP", "center"], ["Trạng thái", "center"],
  ["Điểm 10", "center"], ["Điểm 4", "center"], ["Chữ", "center"], ["Ghi chú", "left"]] as const;

function status(attempt: TermAttempt) {
  const outcome = displayedCourseOutcome(attempt);
  const mark = attempt.specialCode || attempt.letterGrade || null;
  const label = mark?.trim().toUpperCase() === "VT" ? courseResultLabel(outcome, mark)
    : outcome === "passed" ? "Đã đạt" : outcome === "failed" ? "Chưa đạt (Rớt)"
    : outcome === "pending" ? "Chưa có điểm" : "Chưa rõ kết quả";
  return { outcome, mark, label };
}

function kind(course: CurriculumCourse | undefined) {
  if (!course) return <span className="text-slate-500">—</span>;
  if (course.isConditional || course.requirementType === "conditional") return <TextLabel className="inline-flex text-xs font-semibold text-amber-800">GDTC/GDQP</TextLabel>;
  return course.requirementType === "mandatory" ? <span className="font-semibold text-slate-700">Bắt buộc</span> : <span className="font-medium text-purple-700">Tự chọn</span>;
}

/** What a closed term shows beside its name: the School's term GPA and the courses not passed. */
function highlights(term: Term) {
  const gpa4 = term.summaries[0]?.gpa4;
  const failed = term.courses.filter(attempt => displayedCourseOutcome(attempt) === "failed").length;
  return [gpa4 == null ? "chưa có GPA" : `GPA ${decimal(gpa4, 2)}`, failed ? `${failed} môn chưa đạt` : ""].filter(Boolean);
}

function TermCard({ term, curriculum, expanded, onToggle }: { term: Term; curriculum: Map<string, CurriculumCourse>; expanded: boolean; onToggle: () => void }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
      <button type="button" onClick={onToggle} aria-expanded={expanded} className="flex w-full cursor-pointer flex-col gap-3 bg-white px-4 py-3.5 text-left transition hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between">
        <span className="flex items-center gap-3">
          <span className="text-slate-500">{expanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}</span>
          <strong className="text-sm font-bold text-slate-900">{term.name}</strong>
        </span>
        <span className="flex flex-wrap justify-end gap-x-3 gap-y-1 self-end text-xs sm:self-auto">
          {term.earnedCredits != null && <span className="font-mono font-bold text-slate-900">{term.earnedCredits} TC đạt</span>}
          {!expanded && highlights(term).map(item => <span key={item} className={item.endsWith("chưa đạt") ? "font-semibold text-rose-800" : "text-slate-600"}>{item}</span>)}
        </span>
      </button>
      {expanded && (
        <div className="space-y-3 border-t border-slate-100 px-4 py-3">
          {term.courses.length === 0 ? <p className="py-2 text-center text-xs text-slate-500">Không có học phần trong học kỳ này.</p> : <div className="overflow-x-auto">
            <table className="table-cards table-compact w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
                  {COLUMNS.map(([title, align]) => <th key={title} scope="col" className={`px-2 py-2.5 ${align === "left" ? "text-left table-cell-left" : "text-center table-cell-center"}`}>{title}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {term.courses.map(attempt => {
                  const { outcome, mark, label } = status(attempt);
                  return (
                    <tr key={attempt.id} className={`transition-colors hover:bg-slate-50 ${outcome === "failed" ? "bg-rose-50/40" : ""}`}>
                      <td className="px-2 py-2.5 font-mono font-bold text-slate-900 text-left table-cell-left">{attempt.courseCode}</td>
                      <td className="px-2 py-2.5 font-medium text-slate-800 text-left table-cell-left">{attempt.courseName}</td>
                      <td data-label="TC" className="px-2 py-2.5 font-mono text-center text-slate-700 table-cell-center">{attempt.credits == null ? "—" : Number(attempt.credits)}</td>
                      <td data-label="Loại" className="px-2 py-2.5 text-center text-slate-600 table-cell-center">{kind(curriculum.get(code(attempt.courseCode)))}</td>
                      <td data-label="Trạng thái" className="px-2 py-2.5 text-center table-cell-center"><TextLabel className={`inline-flex text-xs font-bold ${STATUS_TONE[outcome]}`}>{label}</TextLabel></td>
                      <td data-label="Điểm 10" className="px-2 py-2.5 font-mono text-center text-slate-800 table-cell-center">{score(attempt.score10)}</td>
                      <td data-label="Điểm 4" className="px-2 py-2.5 font-mono text-center text-slate-800 table-cell-center">{score(attempt.score4)}</td>
                      <td data-label="Chữ" className="px-2 py-2.5 font-mono font-bold text-center text-slate-900 table-cell-center">{mark || "—"}</td>
                      <td className={`px-2 py-2.5 text-slate-600 text-left table-cell-left md:w-56 ${attempt.note ? "" : "max-md:hidden!"}`}>{attempt.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>}
          {term.summaries.map(row => <SemesterTermSummary key={row.programCode} summary={row} />)}
        </div>
      )}
    </div>
  );
}

/** The transcript term by term, as the School records it: a course studied again appears in each term it was taken. */
export default function TermTranscript({ data, attempts, termSummaries = [], open, onOpenChange }: {
  data: StudentTrainingProgressData; attempts: TermAttempt[]; termSummaries?: TermSummary[];
  /** Terms the reader opened or closed; a page that holds them keeps them across its tabs. */
  open?: Record<string, boolean>; onOpenChange?: (next: Record<string, boolean>) => void;
}) {
  const [own, setOwn] = useState<Record<string, boolean>>({});
  const chosen = open ?? own;
  const choose = onOpenChange ?? setOwn;
  const { student } = data;
  // Newest first: the term being asked about is at the top, and only it starts open.
  const terms = termTranscript(attempts, termSummaries, student.historicalOnly ? student.historyCutoff : undefined).reverse();
  const latest = (terms.find(term => term.courses.length) ?? terms[0])?.key;
  const expanded = (key: string) => chosen[key] ?? key === latest;
  const curriculum = new Map<string, CurriculumCourse>(data.semesters.flatMap(semester => semester.courses).map(course => [code(course.courseCode), course]));
  const control = "cursor-pointer text-xs font-semibold max-md:min-h-11 max-md:px-2 text-slate-600 underline underline-offset-2 hover:text-slate-900";

  return (
    <div className="space-y-4">
      {student.isInClass === false && <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-700">Đã ngừng theo dõi. Các học phần bên dưới được giữ để tra cứu lịch sử.</p>}
      {student.historicalOnly && <p role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-6 text-slate-700">
        Chỉ hiển thị kết quả đến {student.historyCutoff || "mốc trước khi ngừng theo dõi"}.{student.suspension && ` Nghỉ từ ${shortTerm(student.suspension.fromTerm, student.suspension.fromYear)}, theo quyết định ${student.suspension.decisionNumber}.`}
      </p>}
      {data.reconciliation?.issues.length ? <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs leading-6 text-amber-900"><strong>Học phần cần kiểm tra trước khi tính tiến độ</strong><ul className="mt-1 list-disc pl-4">{data.reconciliation.issues.map((issue, index) => <li key={`${issue.code}:${index}`}>{academicExplanation(issue.message)}</li>)}</ul></div> : null}
      <TranscriptContext recognizedCourses={data.reconciliation?.recognizedCourses} />

      <section aria-labelledby="section-terms" className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 id="section-terms" className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-600"><Layers size={16} className="text-indigo-600" />Bảng điểm theo từng học kỳ</h3>
            <p className="mt-0.5 text-xs text-slate-600">Học kỳ mới nhất ở trên. Mỗi lần học nằm ở học kỳ đã học.</p>
          </div>
          {terms.length > 0 && <div className="flex items-center gap-2">
            <button type="button" onClick={() => choose(Object.fromEntries(terms.map(term => [term.key, true])))} className={control}>Mở tất cả</button>
            <span className="text-slate-300">•</span>
            <button type="button" onClick={() => choose(Object.fromEntries(terms.map(term => [term.key, false])))} className={control}>Thu gọn</button>
          </div>}
        </div>
        {terms.length === 0 && <p className="rounded-xl border border-slate-200 bg-white p-4 text-center text-xs text-slate-500">Chưa có học phần nào trong dữ liệu của Trường.</p>}
        {terms.map(term => <TermCard key={term.key} term={term} curriculum={curriculum} expanded={expanded(term.key)}
          onToggle={() => choose({ ...chosen, [term.key]: !expanded(term.key) })} />)}
      </section>
    </div>
  );
}
