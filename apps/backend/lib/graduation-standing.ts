/** Rules of QĐ 600 for the final year: graduation project (Điều 12.3a) and expected rank (Điều 17.3). */
import { classifyCumulativeGpa4 } from "./academic-bands";
import { courseOutcome, isConditionalCourse, type CourseOutcomeInput } from "./academic-course-rules";
import { buildAcademicTermLinks, compareAcademicTerms, type AcademicTermLinkInput } from "./academic-terms";
import { classifyQd600YearLevel } from "./services/academic-warning-capabilities";

export type Standing = { cumulativeCredits: number | null; cumulativeGpa4: number | null };

/** Điều 15.8: results of the summer that follows a main term belong to that term. */
export function standingTermIds(terms: AcademicTermLinkInput[], assessmentTermId: string): string[] {
  const assessment = terms.find(term => term.id === assessmentTermId);
  if (!assessment) return [];
  const links = buildAcademicTermLinks(terms);
  return terms
    .filter(term => compareAcademicTerms(term, assessment) <= 0
      || (term.isSummer && links.get(term.id)?.previousMainTermId === assessmentTermId))
    .sort(compareAcademicTerms)
    .map(term => term.id);
}

/** The newest row, in the order of `orderedTermIds`, that records cumulative credits. */
export function standingAt(rows: Array<Standing & { academicTermId: string }>, orderedTermIds: string[]): Standing {
  const byTerm = new Map(rows.filter(row => row.cumulativeCredits !== null).map(row => [row.academicTermId, row]));
  const latest = [...orderedTermIds].reverse().map(id => byTerm.get(id)).find(Boolean);
  return { cumulativeCredits: latest?.cumulativeCredits ?? null, cumulativeGpa4: latest?.cumulativeGpa4 ?? null };
}

export type ThesisStatus = "ELIGIBLE" | "LOW_GPA" | "NO_GPA";

/** `null` means the student is not yet in year four. Engineer programmes need a GPA of 2.00. */
export function thesisStatus(standing: Standing): ThesisStatus | null {
  if (classifyQd600YearLevel(standing.cumulativeCredits).yearLevel !== 4) return null;
  if (standing.cumulativeGpa4 === null) return "NO_GPA";
  return standing.cumulativeGpa4 >= 2 ? "ELIGIBLE" : "LOW_GPA";
}

/** One saved attempt of a graduation run. */
export type RetakeAttempt = CourseOutcomeInput & {
  courseCode?: string | null; courseName?: string | null; credits?: unknown;
  academicYear?: string | null; termCode?: string | null;
};

/**
 * Điều 17.3a with Điều 8.3a: a course not passed and registered again in a later term, counted once.
 * Registering a passed course again is an improvement, and recognised courses are not studied again.
 */
export function retakenCredits(attempts: RetakeAttempt[]): number {
  const courses = new Map<string, Array<{ term: string; row: RetakeAttempt }>>();
  for (const row of attempts) {
    const code = row.courseCode?.trim().toUpperCase();
    if (!code || !row.academicYear || !row.termCode || row.specialCode === "M" || row.specialCode === "R") continue;
    if (isConditionalCourse(code, row.courseName)) continue;
    const list = courses.get(code) ?? [];
    list.push({ term: `${row.academicYear}|${row.termCode}`, row });
    courses.set(code, list);
  }
  let total = 0;
  for (const list of courses.values()) {
    list.sort((a, b) => a.term.localeCompare(b.term));
    const failed = list.find(item => courseOutcome(item.row) === "failed");
    const again = failed && list.find(item => item.term > failed.term);
    if (again) total += Number(again.row.credits) || 0;
  }
  return total;
}

export type ExpectedRank = {
  rank: "Xuất sắc" | "Giỏi" | "Khá" | "Trung bình";
  reducedFrom: "Xuất sắc" | "Giỏi" | null;
  retakenCredits: number;
  programCredits: number | null;
};

/** Điều 15.6 on the cumulative GPA, one level lower for XS and Giỏi above 5% retaken credits. */
export function expectedRank(input: { standing: Standing; retakenCredits: number; programCredits: number | null }): ExpectedRank | null {
  if (thesisStatus(input.standing) !== "ELIGIBLE") return null;
  const band = classifyCumulativeGpa4(input.standing.cumulativeGpa4!) as ExpectedRank["rank"];
  const reducible = band === "Xuất sắc" || band === "Giỏi";
  // Without the programme total the 5% rule cannot be applied, so no rank is claimed.
  if (reducible && !input.programCredits) return null;
  const reducedFrom = reducible && input.retakenCredits * 20 > input.programCredits! ? band : null;
  return {
    rank: reducedFrom === "Xuất sắc" ? "Giỏi" : reducedFrom === "Giỏi" ? "Khá" : band,
    reducedFrom,
    retakenCredits: input.retakenCredits,
    programCredits: input.programCredits,
  };
}
