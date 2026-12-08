import type { Prisma } from "@prisma/client";
import { buildAcademicTermLinks } from "../academic-terms";
import { isBeforeCohortAdmission } from "./academic-standing";

export type SummerAnchor = { academicTermId: string; academicYear: string; termCode: string; label: string };
type PeriodTerm = { id: string; academicYearId: string; sTermOrder: number; sTermCode: string; sIsSummer: boolean };

export function termAnchor(termId: string, terms: PeriodTerm[], years: Array<{ id: string; sYearCode: string }>): SummerAnchor | null {
  const term = terms.find(item => item.id === termId);
  if (!term) return null;
  const academicYear = years.find(item => item.id === term.academicYearId)?.sYearCode || "";
  return { academicTermId: term.id, academicYear, termCode: term.sTermCode, label: `${term.sTermCode} ${academicYear}` };
}

/** Classes whose cohort starts after the academic year: their students did not study in it yet. */
export function classesAdmittedAfter(classes: Array<{ classId: string; cohortId: string | null }>,
  cohorts: Array<{ id: string; sCohortName: string }>, academicYearCode: string) {
  const names = new Map(cohorts.map(cohort => [cohort.id, cohort.sCohortName]));
  return classes.filter(item => isBeforeCohortAdmission(academicYearCode, names.get(item.cohortId || "") || "")).map(item => item.classId);
}

/** The current term is read as today (before it ends); any other term is read to its end. */
export function progressAssessmentFor(term: { sTermCode: string; sTermOrder: number; isCurrent: boolean }, academicYear: string) {
  return term.isCurrent ? undefined
    : { academicYear, termCode: term.sTermCode, termOrder: term.sTermOrder, boundary: "END_OF_TERM" as const };
}

/** Narrows a student filter to those admitted by the chosen term; students without a class stay. */
export function excludeClasses(scope: Prisma.StudentWhereInput, classIds: string[]): Prisma.StudentWhereInput {
  return classIds.length ? { AND: [scope, { OR: [{ sClassStudentId: null }, { sClassStudentId: { notIn: classIds } }] }] } : scope;
}

/** Warnings are assessed on main terms; a summer term points at the one before it. */
export function summerScope(termId: string, terms: PeriodTerm[], years: Array<{ id: string; sYearCode: string }>): null | { anchor: SummerAnchor | null; reason: string } {
  const term = terms.find(item => item.id === termId);
  if (!term?.sIsSummer) return null;
  const yearCodes = new Map(years.map(year => [year.id, year.sYearCode]));
  const links = buildAcademicTermLinks(terms.map(item => ({ id: item.id, academicYearId: item.academicYearId,
    academicYearCode: yearCodes.get(item.academicYearId) || "", termOrder: item.sTermOrder, isSummer: item.sIsSummer })));
  const main = terms.find(item => item.id === links.get(termId)?.previousMainTermId);
  if (!main) return { reason: "Kỳ hè không xét cảnh báo", anchor: null };
  const anchor = termAnchor(main.id, terms, years)!;
  return { reason: `Xét theo kỳ chính ${anchor.label}`, anchor };
}

/** A period with nobody evaluated has no warning count, which is different from zero warnings. */
export function warningStudentsMetric({ red, yellow, evaluated, scoped }: { red: number; yellow: number; evaluated: number; scoped: number }) {
  if (!evaluated) return { value: null, status: "unavailable", reason: "Chưa đánh giá" };
  const value = red + yellow;
  return { value, numerator: value, denominator: scoped, status: "available", evaluated, unassessed: Math.max(0, scoped - evaluated) };
}
