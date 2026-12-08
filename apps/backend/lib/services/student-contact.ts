/** Student phone numbers, shown only to the people who contact the student. Never logged or exported. */
import { prisma } from "@/lib/prisma";
import type { Actor } from "../auth/types";
import { compareAcademicTerms } from "../academic-terms";

const seesEveryStudent = (actor: Actor) => actor.grants.some(grant => grant.role === "admin" || grant.scope === "system");

export function canViewStudentPhones(actor: Actor) {
  return seesEveryStudent(actor) || actor.grants.some(grant => grant.role === "class_advisor");
}

/** The number on the newest term summary that carries one, for the students the actor may contact. */
export async function loadStudentPhones(actor: Actor, students: Array<{ studentId: string; classId: string | null }>) {
  const phones = new Map<string, string>();
  if (!students.length || !canViewStudentPhones(actor)) return phones;
  let allowed = students;
  if (!seesEveryStudent(actor)) {
    const assignments = await prisma.classAdvisorAssignment.findMany({ where: { userId: actor.userId, status: "active", revokedAt: null }, select: { classId: true } });
    const own = new Set(assignments.map(assignment => assignment.classId));
    allowed = students.filter(student => student.classId && own.has(student.classId));
  }
  if (!allowed.length) return phones;
  const [summaries, terms, years] = await Promise.all([
    prisma.studentTermSummary.findMany({ where: { studentId: { in: allowed.map(student => student.studentId) } },
      select: { studentId: true, academicTermId: true, sourcePayload: true } }),
    prisma.academicTerm.findMany({ select: { id: true, academicYearId: true, sTermOrder: true, sIsSummer: true } }),
    prisma.academicYear.findMany({ select: { id: true, sYearCode: true } }),
  ]);
  const yearCodes = new Map(years.map(year => [year.id, year.sYearCode]));
  const order = new Map(terms.map(term => [term.id, { id: term.id, academicYearId: term.academicYearId,
    academicYearCode: yearCodes.get(term.academicYearId) || "", termOrder: term.sTermOrder, isSummer: term.sIsSummer }]));
  summaries.sort((a, b) => compareAcademicTerms(order.get(b.academicTermId)!, order.get(a.academicTermId)!));
  for (const summary of summaries) {
    const value = (summary.sourcePayload as Record<string, unknown> | null)?.MobilePhone;
    const phone = typeof value === "string" ? value.trim() : "";
    if (phone && !phones.has(summary.studentId)) phones.set(summary.studentId, phone);
  }
  return phones;
}
