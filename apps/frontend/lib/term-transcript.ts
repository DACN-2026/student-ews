import { displayedCourseOutcome, type DisplayGrade } from "./student-academic-display";
import { shortTerm } from "./term-choice";

/** One term of GET /api/v1/students/{id}/grades/summary, as the School recorded it. */
export type TermSummary = {
  academicYear?: string | null; termCode?: string | null; isSummer?: boolean; programCode?: string | null; creditsEarned?: number | null;
  gpa10: number | null; gpa4: number | null; cumulativeGpa10: number | null; cumulativeGpa4: number | null;
  classificationName: string | null; conductScore: number | null;
};

/** One entry of GET /api/v1/students/{id}/grades?view=attempts. */
export type TermAttempt = DisplayGrade & {
  id: string; courseCode: string; courseName: string; credits: number | string | null;
  academicYear?: string | null; termCode?: string | null; score10: number | null; score4: number | null;
};

type Period = { academicYear?: string | null; termCode?: string | null };
const periodKey = (row: Period) => `${row.academicYear || ""}|${row.termCode || ""}`;
const periodLabel = (row: Period) => shortTerm(row.termCode, row.academicYear);

/** "HK1 • 2023-2024": the term, then its School year. */
function termName(period: Period) {
  return `HK${Number(period.termCode?.slice(2))} • ${period.academicYear}`;
}

/**
 * QĐ600 Điều 13.6: a course studied several times counts once, with its highest passing result;
 * one never passed claims no counted result. `attempts` are one course's, oldest first.
 * Returns what to say beside each of them.
 */
function repeatNotes(attempts: TermAttempt[]) {
  const outcomes = attempts.map(displayedCourseOutcome);
  const last = attempts.length - 1;
  const passed = outcomes.flatMap((outcome, index) => outcome === "passed" ? [index] : []);
  // Equal or missing scores fall to the later attempt.
  const counted = passed.length
    ? passed.reduce((best, index) => Number(attempts[index].score10 ?? -1) >= Number(attempts[best].score10 ?? -1) ? index : best)
    : null;

  return attempts.map((_, index) => {
    const improving = outcomes.slice(0, index).includes("passed");
    const kind = improving ? "cải thiện" : "lại";
    if (index === counted) return index === 0 ? "Điểm được tính" : `Học ${kind}, điểm được tính`;
    if (counted !== null && index < counted) return `Đã học ${outcomes[index] === "passed" ? "cải thiện" : "lại"} ở ${periodLabel(attempts[counted])}`;
    if (counted === null && index < last) return `${outcomes[last] === "pending" ? "Đang" : "Đã"} học lại ở ${periodLabel(attempts[last])}`;
    if (outcomes[index] === "pending") return `Đang học ${kind}`;
    if (counted === null) return outcomes[index] === "failed" ? "Học lại, chưa đạt" : "Học lại";
    if (outcomes[index] === "unknown") return `Học ${kind}`;
    return `Không tính, giữ điểm ${periodLabel(attempts[counted])}`;
  });
}

/**
 * The transcript term by term, oldest first: each attempt in the term it was taken, with the figures
 * the School closed that term with. `cutoff` ("HK02 2024-2025") hides what follows a frozen record.
 */
export function termTranscript(attempts: TermAttempt[], summaries: TermSummary[], cutoff?: string) {
  const [cutoffTerm, cutoffYear] = cutoff?.split(" ") ?? [];
  const until = cutoff ? periodKey({ academicYear: cutoffYear, termCode: cutoffTerm }) : null;
  const shown = (row: Period) => !until || periodKey(row) <= until;

  const ordered = attempts.filter(shown).sort((a, b) => periodKey(a).localeCompare(periodKey(b)) || a.courseCode.localeCompare(b.courseCode));
  const byCourse = new Map<string, TermAttempt[]>();
  for (const item of ordered) {
    const code = item.courseCode.trim().toUpperCase();
    byCourse.set(code, [...byCourse.get(code) ?? [], item]);
  }
  const noteOf = new Map<TermAttempt, string>();
  for (const group of byCourse.values()) {
    if (group.length > 1) repeatNotes(group).forEach((note, index) => noteOf.set(group[index], note));
  }

  const recorded = summaries.filter(shown);
  return [...new Set([...ordered, ...recorded].map(periodKey))].sort().map(key => {
    const courses = ordered.filter(item => periodKey(item) === key).map(item => ({ ...item, note: noteOf.get(item) ?? null }));
    const closing = recorded.filter(row => periodKey(row) === key);
    const period: Period = courses[0] ?? closing[0];
    return {
      key,
      name: termName(period),
      courses,
      summaries: closing,
      earnedCredits: closing[0]?.creditsEarned ?? null,
    };
  });
}
