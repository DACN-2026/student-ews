import { normalizeProgramCourseCode } from "../academic-course-rules";
import { buildAcademicTermLinks, compareAcademicTerms, type AcademicTermLinkInput } from "../academic-terms";
import { classifyQd600YearLevel } from "../services/academic-warning-capabilities";

export type HistoryTerm = AcademicTermLinkInput & { academicYear: string; termCode: string; isCurrent: boolean };
export type HistoryAttempt = {
  offeringId: string; termId: string; programCode: string | null; courseCode: string; courseName: string;
  credits: number | null; score10: number | null; score4: number | null; mark: string | null; outcome: "passed" | "failed" | "pending" | "unknown";
};
export type HistorySummary = {
  termId: string; programCode: string; registeredCredits: number | null; creditsEarned: number | null;
  gpa10: number | null; gpa4: number | null; cumulativeCredits: number | null; cumulativeGpa10: number | null; cumulativeGpa4: number | null; classificationName: string | null;
};
export type HistoryDecision = { id: string; termId: string; name: string; number: string; signedAt: string | null };
export type HistoryWarning = "DECISION" | "APPEALED" | "LEAVE" | "PROVISIONAL";
export type TermBlock = {
  term: { id: string; academicYear: string; termCode: string; isSummer: boolean; isCurrent: boolean };
  summary: HistorySummary | null;
  yearLevel: { level: 1 | 2 | 3 | 4; afterSummer: boolean } | null;
  warnings: HistoryWarning[] | null;
  decisions: HistoryDecision[] | null;
  attempts: Array<HistoryAttempt & { attemptNo: number }>;
  summers: TermBlock[];
  afterSummer: { cumulativeCredits: number | null; debtCredits: number | null } | null;
};

/** A student's studied terms, newest first. Summer terms sit under the main term before them. */
export function buildTermHistory(input: {
  terms: HistoryTerm[]; programCode: string | null; attempts: HistoryAttempt[]; summaries: HistorySummary[];
  decisions: HistoryDecision[] | null; warnings: Map<string, HistoryWarning[]> | null; debtAfterSummer: Map<string, number>;
}): TermBlock[] {
  const ordered = [...input.terms].sort(compareAcademicTerms);
  const links = buildAcademicTermLinks(ordered);
  const withData = new Set([...input.attempts, ...input.summaries, ...(input.decisions ?? [])].map(item => item.termId));
  // The student's own programme first; another programme's figures only when that is all the term has.
  const summaryFor = (termId: string) => input.summaries.find(item => item.termId === termId && item.programCode === input.programCode)
    ?? input.summaries.find(item => item.termId === termId) ?? null;

  // An attempt's number counts the earlier terms that hold the same course.
  const termsByCourse = new Map<string, Set<string>>();
  const attemptsByTerm = new Map<string, TermBlock["attempts"]>();
  for (const term of ordered) {
    const rows = input.attempts.filter(item => item.termId === term.id)
      .sort((a, b) => a.courseCode.localeCompare(b.courseCode) || a.offeringId.localeCompare(b.offeringId));
    const course = (row: HistoryAttempt) => normalizeProgramCourseCode(row.courseCode, input.programCode);
    attemptsByTerm.set(term.id, rows.map(row => ({ ...row, attemptNo: 1 + (termsByCourse.get(course(row))?.size ?? 0) })));
    for (const row of rows) termsByCourse.set(course(row), (termsByCourse.get(course(row)) ?? new Set<string>()).add(term.id));
  }

  const block = (term: HistoryTerm): TermBlock => ({
    term: { id: term.id, academicYear: term.academicYear, termCode: term.termCode, isSummer: term.isSummer, isCurrent: term.isCurrent },
    summary: summaryFor(term.id),
    yearLevel: null,
    warnings: input.warnings ? input.warnings.get(term.id) ?? [] : null,
    decisions: input.decisions ? input.decisions.filter(item => item.termId === term.id) : null,
    attempts: attemptsByTerm.get(term.id) ?? [],
    summers: [],
    afterSummer: null,
  });

  const mainBlocks = new Map<string, TermBlock>();
  const top: TermBlock[] = [];
  const mainBlock = (term: HistoryTerm) => {
    let found = mainBlocks.get(term.id);
    if (!found) {
      found = block(term);
      mainBlocks.set(term.id, found);
      top.push(found);
    }
    return found;
  };
  for (const term of ordered) {
    if (!withData.has(term.id)) continue;
    if (!term.isSummer) { mainBlock(term); continue; }
    const summer = block(term);
    const cumulativeCredits = summer.summary?.cumulativeCredits ?? null;
    const debtCredits = input.debtAfterSummer.get(term.id) ?? null;
    if (cumulativeCredits !== null || debtCredits !== null) summer.afterSummer = { cumulativeCredits, debtCredits };
    const main = ordered.find(item => item.id === links.get(term.id)?.previousMainTermId);
    if (main) mainBlock(main).summers.unshift(summer);
    else top.push(summer);
  }

  // Điều 15.8: the year level after a main term counts the summer that follows it.
  for (const main of mainBlocks.values()) {
    const fromSummer = main.summers.find(item => item.summary?.cumulativeCredits != null)?.summary?.cumulativeCredits ?? null;
    const level = classifyQd600YearLevel(fromSummer ?? main.summary?.cumulativeCredits ?? null).yearLevel;
    main.yearLevel = level ? { level, afterSummer: fromSummer !== null } : null;
  }

  const position = new Map(ordered.map((term, index) => [term.id, index]));
  return top.sort((a, b) => position.get(b.term.id)! - position.get(a.term.id)!);
}
