import { prisma } from "@/lib/prisma";
import { compareAcademicTerms } from "../academic-terms";
import { buildWarningSequence, dismissalThreshold, type RegulatoryOutcome, type WarningSequence } from "../academic-timeline/warning-sequence";
import { incomingTransfers, studentWarningTermSets, type StandingDecision, type StandingTerm } from "./academic-standing-rules";
import { standingDecisionRecords, WARNING_DECISION_WHERE } from "./academic-standing";
import { regulatoryAssessment } from "./warning-regulatory-assessment";

export type StudentWarningSequenceView = {
  sequence: WarningSequence | null;
  lastIssuedTermLabel: string | null;
  /** Set only while the evaluated term has no warning decisions yet. */
  evaluatedTermLabel: string | null;
  insufficientTermLabels: string[];
  appealedTermLabels: string[];
  /** Set when the student transferred in and no main term since has anything to count. */
  arrivedTermLabel: string | null;
  systemResult: { runId: string; completedAt: string | null } | null;
};

/** The latest main term before the current one that already has term GPAs. */
export function latestClosedMainTermId(terms: Array<StandingTerm & { isCurrent: boolean }>, gradedTermIds: ReadonlySet<string>) {
  const current = terms.find(term => term.isCurrent && !term.isSummer) || terms.find(term => term.isCurrent);
  return terms.filter(term => !term.isSummer && !term.isCurrent && gradedTermIds.has(term.id) && (!current || compareAcademicTerms(term, current) < 0))
    .sort(compareAcademicTerms).at(-1)?.id ?? null;
}

/** The streak is read at the later of the latest closed term and the latest term with decisions. */
function sequenceEndTerm(terms: StandingTerm[], issuedTermIds: ReadonlySet<string>, closedTermId: string | null) {
  return terms.filter(term => !term.isSummer && (issuedTermIds.has(term.id) || term.id === closedTermId)).sort(compareAcademicTerms).at(-1) ?? null;
}

export function buildStudentWarningSequence(input: {
  terms: StandingTerm[]; studentDecisions: StandingDecision[]; issuedTermIds: ReadonlySet<string>; closedTermId: string | null;
  systemResult: { runId: string; completedAt: string | null; outcome: RegulatoryOutcome } | null;
}): StudentWarningSequenceView {
  const sets = studentWarningTermSets(input.studentDecisions, input.terms);
  const issued = new Set([...input.issuedTermIds, ...sets.official]);
  // A term before a transfer into the School is not the student's: it is neither a warning nor missing evidence.
  const arrival = incomingTransfers(input.studentDecisions, input.terms)[0]?.term;
  const terms = arrival ? input.terms.filter(term => compareAcademicTerms(term, arrival) >= 0) : input.terms;
  const end = sequenceEndTerm(terms, issued, input.closedTermId);
  if (!end) return { sequence: null, lastIssuedTermLabel: null, evaluatedTermLabel: null, insufficientTermLabels: [], appealedTermLabels: [],
    arrivedTermLabel: arrival?.label ?? null, systemResult: null };
  const sequence = buildWarningSequence({ terms, endTermId: end.id, officialTermIds: sets.official, issuedTermIds: issued,
    leaveTermIds: sets.leave, appealedTermIds: sets.appealed, endTermOutcome: input.systemResult?.outcome, threshold: dismissalThreshold(end) });
  const main = terms.filter(term => !term.isSummer && compareAcademicTerms(term, end) <= 0).sort(compareAcademicTerms);
  const label = (id: string | null) => main.find(term => term.id === id)?.label ?? null;
  const from = main.findIndex(term => term.id === (sequence.terms[0]?.termId ?? end.id));
  const evaluated = !issued.has(end.id);
  return {
    sequence,
    lastIssuedTermLabel: label(sequence.lastIssuedTermId),
    evaluatedTermLabel: evaluated ? end.label : null,
    insufficientTermLabels: sequence.insufficientTermIds.map(id => label(id)!),
    appealedTermLabels: main.slice(from).filter(term => sets.appealed.has(term.id)).map(term => term.label),
    arrivedTermLabel: null,
    systemResult: evaluated && input.systemResult ? { runId: input.systemResult.runId, completedAt: input.systemResult.completedAt } : null,
  };
}

/** Computed on read from the synced records and the saved runs; writes nothing. */
export async function loadStudentWarningSequence(studentId: string): Promise<StudentWarningSequenceView> {
  return (await loadStudentWarningSequences([studentId])).views.get(studentId)!;
}

/** The same view for many students. Runs and their results are read once per end term, not once per student. */
export async function loadStudentWarningSequences(studentIds: string[]) {
  const timeline: Array<StandingTerm & { isCurrent: boolean }> = [];
  const views = new Map<string, StudentWarningSequenceView>(), decisions = new Map<string, StandingDecision[]>();
  if (!studentIds.length) return { timeline, views, decisions };
  const [terms, years, storedDecisions, warningDecisions, graded] = await Promise.all([
    prisma.academicTerm.findMany({ where: { deletedAt: null } }),
    prisma.academicYear.findMany({ where: { deletedAt: null }, select: { id: true, sYearCode: true } }),
    prisma.studentDecision.findMany({ where: { studentId: { in: studentIds }, deletedAt: null } }),
    prisma.studentDecision.findMany({ where: WARNING_DECISION_WHERE }),
    prisma.studentTermSummary.findMany({ where: { gpa4: { not: null } }, distinct: ["academicTermId"], select: { academicTermId: true } }),
  ]);
  const yearCodes = new Map(years.map(year => [year.id, year.sYearCode]));
  timeline.push(...terms.map(term => ({ id: term.id, academicYearId: term.academicYearId, academicYearCode: yearCodes.get(term.academicYearId) || "",
    termOrder: term.sTermOrder, isSummer: term.sIsSummer, startDate: term.startDate, endDate: term.endDate, isCurrent: term.isCurrent,
    label: `${term.sTermCode} ${yearCodes.get(term.academicYearId) || ""}` })));
  const toStanding = await standingDecisionRecords([...storedDecisions, ...warningDecisions]);
  for (const studentId of studentIds) decisions.set(studentId, []);
  for (const decision of storedDecisions) decisions.get(decision.studentId)?.push(toStanding(decision));
  const issuedTermIds = studentWarningTermSets(warningDecisions.map(toStanding), timeline).official;
  const closedTermId = latestClosedMainTermId(timeline, new Set(graded.map(row => row.academicTermId)));

  // Students whose latest term has no warning decision yet take the saved system result of that term.
  const waiting = new Map<string, string[]>();
  for (const [studentId, own] of decisions) {
    const issued = new Set([...issuedTermIds, ...studentWarningTermSets(own, timeline).official]);
    const end = sequenceEndTerm(timeline, issued, closedTermId);
    if (end && !issued.has(end.id)) waiting.set(end.id, [...(waiting.get(end.id) || []), studentId]);
  }
  const systemResults = new Map<string, NonNullable<Parameters<typeof buildStudentWarningSequence>[0]["systemResult"]>>();
  for (const [termId, ids] of waiting) {
    const runs = await prisma.academicWarningRun.findMany({ where: { assessmentAcademicTermId: termId, status: "completed", runMode: "OFFICIAL" },
      orderBy: [{ completedAt: "desc" }, { startedAt: "desc" }], select: { id: true, completedAt: true } });
    if (!runs.length) continue;
    const results = await prisma.academicWarningStudentResult.findMany({
      where: { studentId: { in: ids }, runId: { in: runs.map(run => run.id) } }, select: { studentId: true, runId: true, ruleResults: true } });
    const byStudent = new Map<string, Map<string, unknown>>();
    for (const result of results) {
      const own = byStudent.get(result.studentId) || new Map<string, unknown>();
      byStudent.set(result.studentId, own.set(result.runId, result.ruleResults));
    }
    for (const [studentId, own] of byStudent) {
      const run = runs.find(item => own.has(item.id));
      if (run) systemResults.set(studentId, { runId: run.id, completedAt: run.completedAt?.toISOString() ?? null, outcome: regulatoryAssessment(own.get(run.id)) });
    }
  }
  for (const [studentId, studentDecisions] of decisions) {
    views.set(studentId, buildStudentWarningSequence({ terms: timeline, studentDecisions, issuedTermIds, closedTermId, systemResult: systemResults.get(studentId) ?? null }));
  }
  return { timeline, views, decisions };
}
