import { buildAcademicTermLinks } from "../academic-terms";

export type SummerAnchor = { academicTermId: string; academicYear: string; termCode: string; label: string };
type PeriodTerm = { id: string; academicYearId: string; sTermOrder: number; sTermCode: string; sIsSummer: boolean };

/** Warnings and graduation are assessed on main terms; a summer term points at the one before it. */
export function summerScope(termId: string, terms: PeriodTerm[], years: Array<{ id: string; sYearCode: string }>): null | { anchor: SummerAnchor | null; reason: string } {
  const term = terms.find(item => item.id === termId);
  if (!term?.sIsSummer) return null;
  const yearCodes = new Map(years.map(year => [year.id, year.sYearCode]));
  const links = buildAcademicTermLinks(terms.map(item => ({ id: item.id, academicYearId: item.academicYearId,
    academicYearCode: yearCodes.get(item.academicYearId) || "", termOrder: item.sTermOrder, isSummer: item.sIsSummer })));
  const main = terms.find(item => item.id === links.get(termId)?.previousMainTermId);
  if (!main) return { reason: "Kỳ hè không xét cảnh báo", anchor: null };
  const academicYear = yearCodes.get(main.academicYearId) || "";
  const label = `${main.sTermCode} ${academicYear}`;
  return { reason: `Xét theo kỳ chính ${label}`, anchor: { academicTermId: main.id, academicYear, termCode: main.sTermCode, label } };
}

/** A period with nobody evaluated has no warning count, which is different from zero warnings. */
export function warningStudentsMetric({ red, yellow, evaluated, scoped }: { red: number; yellow: number; evaluated: number; scoped: number }) {
  if (!evaluated) return { value: null, status: "unavailable", reason: "Chưa đánh giá" };
  const value = red + yellow;
  return { value, numerator: value, denominator: scoped, status: "available", evaluated, unassessed: Math.max(0, scoped - evaluated) };
}

/** Counts come only from graduation evaluations; progress results never stand in for them. */
export function graduationForecastCounts(rows: Array<{ finalStatus: string; cohortId: string | null }>, cohortCodes: Map<string, string>, hasCohortFilter: boolean) {
  if (!rows.length) return null;
  const finalYear = rows.filter(row => {
    const code = (cohortCodes.get(row.cohortId || "") || "").toUpperCase();
    const match = code.match(/^K(\d+)/);
    if (match) return parseInt(match[1], 10) <= 46;
    return code.includes("K46") || code.includes("K45") || code.includes("K44");
  });
  const useFinalYear = !hasCohortFilter && finalYear.length > 0;
  const target = useFinalYear ? finalYear : rows;
  const count = (...statuses: string[]) => target.filter(row => statuses.includes(row.finalStatus)).length;
  return {
    total: target.length,
    onTime: count("EXPECTED_ELIGIBLE", "PENDING_GRADE"),
    eligible: count("EXPECTED_ELIGIBLE"),
    pendingGrade: count("PENDING_GRADE"),
    conditional: count("PENDING_REQUIREMENT"),
    incomplete: count("NOT_ELIGIBLE"),
    cannotDetermine: count("MANUAL_REVIEW"),
    ...(useFinalYear ? { scopeLabel: "Khóa tốt nghiệp" } : {}),
  };
}
