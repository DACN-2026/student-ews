import { prisma } from "../prisma";
import { compareAcademicTerms } from "../academic-terms";
import { incomingTransfers, type StandingDecision, type StandingTerm } from "./academic-standing-rules";
import { standingDecisionRecords } from "./academic-standing";

export type AwaitingTransferCredit = { decisionNumber: string; signedAt: string; academicYear: string; termCode: string };

/**
 * A student who transferred into the School and has nothing yet to set against the cohort's plan: no credit the School
 * recognised, no study cohort set for them and no registration from before their arrival. Comparing them with the plan
 * would report every earlier semester of the cohort as owed.
 */
export function awaitingTransferCredit(input: {
  decisions: StandingDecision[]; terms: StandingTerm[]; registrationTermIds: string[];
  recognizedRecordCount: number; hasConfiguredCohort: boolean;
}): AwaitingTransferCredit | null {
  if (input.recognizedRecordCount > 0 || input.hasConfiguredCohort) return null;
  const arrival = incomingTransfers(input.decisions, input.terms)[0];
  if (!arrival) return null;
  const registered = new Set(input.registrationTermIds);
  if (input.terms.some(term => registered.has(term.id) && compareAcademicTerms(term, arrival.term) < 0)) return null;
  return { decisionNumber: arrival.decision.number.trim(), signedAt: arrival.decision.signedAt!,
    academicYear: arrival.term.academicYearCode, termCode: `HK0${arrival.term.termOrder}` };
}

export function transferAwaitingReason(arrival: AwaitingTransferCredit) {
  return `Chuyển trường đến từ ${arrival.termCode} ${arrival.academicYear} (QĐ ${arrival.decisionNumber}), chưa có kết quả công nhận tín chỉ nên chưa xét tiến độ.`;
}

/** The students of the list who are waiting; everyone else is absent from the map. */
export async function loadAwaitingTransferCredits(studentIds: string[]): Promise<Map<string, AwaitingTransferCredit>> {
  const waiting = new Map<string, AwaitingTransferCredit>();
  if (!studentIds.length) return waiting;
  const decisions = await prisma.studentDecision.findMany({ where: { studentId: { in: studentIds }, deletedAt: null } });
  if (!decisions.length) return waiting;
  const [terms, years, toStanding] = await Promise.all([
    prisma.academicTerm.findMany({ where: { deletedAt: null } }),
    prisma.academicYear.findMany({ where: { deletedAt: null }, select: { id: true, sYearCode: true } }),
    standingDecisionRecords(decisions),
  ]);
  const yearCodes = new Map(years.map(year => [year.id, year.sYearCode]));
  const timeline: StandingTerm[] = terms.map(term => ({ id: term.id, academicYearId: term.academicYearId,
    academicYearCode: yearCodes.get(term.academicYearId) || "", termOrder: term.sTermOrder, isSummer: term.sIsSummer,
    startDate: term.startDate, endDate: term.endDate, label: `${term.sTermCode} ${yearCodes.get(term.academicYearId) || ""}` }));
  const own = new Map<string, StandingDecision[]>();
  for (const decision of decisions) own.set(decision.studentId, [...(own.get(decision.studentId) || []), toStanding(decision)]);
  // Only a student with a transfer into the School needs the rest of the evidence.
  const arrived = [...own].filter(([, list]) => incomingTransfers(list, timeline).length).map(([studentId]) => studentId);
  if (!arrived.length) return waiting;
  const [students, offerings, records] = await Promise.all([
    prisma.student.findMany({ where: { id: { in: arrived } }, select: { id: true, progressCohortCode: true } }),
    prisma.studentCourseOffering.findMany({ where: { studentId: { in: arrived } }, select: { studentId: true, academicTermId: true } }),
    prisma.unscopedGradeRecord.findMany({ where: { studentId: { in: arrived } }, select: { studentId: true, sourcePayload: true } }),
  ]);
  const recognized = (payload: unknown) => String((payload as { DiemChuyenMien?: unknown } | null)?.DiemChuyenMien ?? "").trim().toUpperCase() === "R";
  for (const student of students) {
    const found = awaitingTransferCredit({ decisions: own.get(student.id)!, terms: timeline,
      registrationTermIds: offerings.filter(item => item.studentId === student.id).map(item => item.academicTermId),
      recognizedRecordCount: records.filter(item => item.studentId === student.id && recognized(item.sourcePayload)).length,
      hasConfiguredCohort: Boolean(student.progressCohortCode) });
    if (found) waiting.set(student.id, found);
  }
  return waiting;
}
