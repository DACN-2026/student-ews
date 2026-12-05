import { shortTerm } from "./term-choice";

type PolicyRow = { termId?: string | null; yearStudy?: string | null };

/** The term in progress when no policy row is recorded for it; null when one is, or the term is unknown. */
export function missingCurrentFeePolicy(rows: PolicyRow[], terms: Array<{ academicYear: string; termCode: string; isCurrent: boolean }>) {
  const current = terms.find(term => term.isCurrent);
  if (!current) return null;
  const label = shortTerm(current.termCode, current.academicYear);
  return rows.some(row => shortTerm(row.termId, row.yearStudy) === label) ? null : label;
}
