import { compareAcademicTerms } from "../academic-terms";
import { summerScope, type SummerAnchor } from "../services/dashboard-period";

export type TermOption = { id: string; academicYear: string; termCode: string; isSummer: boolean; isCurrent: boolean; anchor: SummerAnchor | null };
type SourceTerm = { id: string; academicYearId: string; sTermCode: string; sTermOrder: number; sIsSummer: boolean; isCurrent: boolean;
  startDate?: Date | null; endDate?: Date | null };

/** Terms a page may be read at: nothing after the current term; newest year first, main terms before the summer one. */
export function buildTermOptions(terms: SourceTerm[], years: Array<{ id: string; sYearCode: string }>): TermOption[] {
  const yearCodes = new Map(years.map(year => [year.id, year.sYearCode]));
  const timeline = terms.map(term => ({ term, id: term.id, academicYearId: term.academicYearId, academicYearCode: yearCodes.get(term.academicYearId) || "",
    termOrder: term.sTermOrder, isSummer: term.sIsSummer, startDate: term.startDate, endDate: term.endDate }));
  const current = timeline.find(item => item.term.isCurrent);
  return timeline.filter(item => !current || compareAcademicTerms(item, current) <= 0)
    .sort((left, right) => right.academicYearCode.localeCompare(left.academicYearCode)
      || Number(left.isSummer) - Number(right.isSummer) || right.termOrder - left.termOrder)
    .map(({ term, academicYearCode }) => ({ id: term.id, academicYear: academicYearCode, termCode: term.sTermCode, isSummer: term.sIsSummer,
      isCurrent: term.isCurrent, anchor: summerScope(term.id, terms, years)?.anchor ?? null }));
}
