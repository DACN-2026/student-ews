/** A cohort is in its final stretch from the ninth semester of the term being viewed (K46 in HK01 2026-2027). */
export function isFinalCohortTerm(cohortCode: string | null | undefined, academicYearCode: string | null | undefined, termCode: string | null | undefined) {
  const cohort = /^K(\d+)/i.exec(cohortCode ?? "")?.[1];
  const startYear = /^(\d{4})/.exec(academicYearCode ?? "")?.[1];
  const term = Number(/(\d)$/.exec(termCode ?? "")?.[1]);
  if (!cohort || !startYear || !term) return false;
  const studyYear = Math.max(1, Number(startYear) - (1976 + Number(cohort)) + 1);
  return (studyYear - 1) * 2 + Math.min(term, 2) >= 9;
}
