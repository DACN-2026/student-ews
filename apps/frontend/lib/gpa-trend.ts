import type { TermSummary } from "./term-transcript";

/**
 * One point per main term the School has closed with a term GPA, in the order given. Summer terms
 * are left to the transcript: their few credits would swing the line. A term still in progress only
 * carries the previous cumulative figure, so it is not a point.
 */
export function gpaTrend(summaries: TermSummary[]) {
  return summaries.filter(row => !row.isSummer && row.gpa4 != null).map(row => ({
    term: `HK${Number(row.termCode?.slice(2))} • ${row.academicYear}`,
    gpa4: row.gpa4,
    cumulativeGpa4: row.cumulativeGpa4,
  }));
}
