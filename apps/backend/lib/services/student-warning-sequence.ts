import { prisma } from "@/lib/prisma";
import { compareAcademicTerms } from "../academic-terms";
import { buildWarningSequence, type RegulatoryOutcome, type WarningSequence } from "../academic-timeline/warning-sequence";
import { studentWarningTermSets, type StandingDecision, type StandingTerm } from "./academic-standing-rules";
import { standingDecisionRecords, WARNING_DECISION_WHERE } from "./academic-standing";
import { regulatoryAssessment } from "./warning-regulatory-assessment";

export type StudentWarningSequenceView = {
  sequence: WarningSequence | null;
  lastIssuedTermLabel: string | null;
  /** Set only while the evaluated term has no warning decisions yet. */
  evaluatedTermLabel: string | null;
  insufficientTermLabels: string[];
  appealedTermLabels: string[];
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
  const end = sequenceEndTerm(input.terms, issued, input.closedTermId);
  if (!end) return { sequence: null, lastIssuedTermLabel: null, evaluatedTermLabel: null, insufficientTermLabels: [], appealedTermLabels: [], systemResult: null };
  const sequence = buildWarningSequence({ terms: input.terms, endTermId: end.id, officialTermIds: sets.official, issuedTermIds: issued,
    leaveTermIds: sets.leave, appealedTermIds: sets.appealed, endTermOutcome: input.systemResult?.outcome, threshold: 3 });
  const main = input.terms.filter(term => !term.isSummer && compareAcademicTerms(term, end) <= 0).sort(compareAcademicTerms);
  const label = (id: string | null) => main.find(term => term.id === id)?.label ?? null;
  const from = main.findIndex(term => term.id === (sequence.terms[0]?.termId ?? end.id));
  const evaluated = !issued.has(end.id);
  return {
    sequence,
    lastIssuedTermLabel: label(sequence.lastIssuedTermId),
    evaluatedTermLabel: evaluated ? end.label : null,
    insufficientTermLabels: sequence.insufficientTermIds.map(id => label(id)!),
    appealedTermLabels: main.slice(from).filter(term => sets.appealed.has(term.id)).map(term => term.label),
    systemResult: evaluated && input.systemResult ? { runId: input.systemResult.runId, completedAt: input.systemResult.completedAt } : null,
  };
}

/** Computed on read from the synced records and the saved runs; writes nothing. */
export async function loadStudentWarningSequence(studentId: string): Promise<StudentWarningSequenceView> {
  const [terms, years, decisions, warningDecisions, graded] = await Promise.all([
    prisma.academicTerm.findMany({ where: { deletedAt: null } }),
    prisma.academicYear.findMany({ where: { deletedAt: null }, select: { id: true, sYearCode: true } }),
    prisma.studentDecision.findMany({ where: { studentId, deletedAt: null } }),
    prisma.studentDecision.findMany({ where: WARNING_DECISION_WHERE }),
    prisma.studentTermSummary.findMany({ where: { gpa4: { not: null } }, distinct: ["academicTermId"], select: { academicTermId: true } }),
  ]);
  const yearCodes = new Map(years.map(year => [year.id, year.sYearCode]));
  const timeline = terms.map(term => ({ id: term.id, academicYearId: term.academicYearId, academicYearCode: yearCodes.get(term.academicYearId) || "",
    termOrder: term.sTermOrder, isSummer: term.sIsSummer, startDate: term.startDate, endDate: term.endDate, isCurrent: term.isCurrent,
    label: `${term.sTermCode} ${yearCodes.get(term.academicYearId) || ""}` }));
  const toStanding = await standingDecisionRecords([...decisions, ...warningDecisions]);
  const studentDecisions = decisions.map(toStanding);
  const issuedTermIds = studentWarningTermSets(warningDecisions.map(toStanding), timeline).official;
  const closedTermId = latestClosedMainTermId(timeline, new Set(graded.map(row => row.academicTermId)));
  const issued = new Set([...issuedTermIds, ...studentWarningTermSets(studentDecisions, timeline).official]);
  const end = sequenceEndTerm(timeline, issued, closedTermId);

  let systemResult: Parameters<typeof buildStudentWarningSequence>[0]["systemResult"] = null;
  if (end && !issued.has(end.id)) {
    const runs = await prisma.academicWarningRun.findMany({ where: { assessmentAcademicTermId: end.id, status: "completed", runMode: "OFFICIAL" },
      orderBy: [{ completedAt: "desc" }, { startedAt: "desc" }], select: { id: true, completedAt: true } });
    const results = runs.length ? await prisma.academicWarningStudentResult.findMany({
      where: { studentId, runId: { in: runs.map(run => run.id) } }, select: { runId: true, ruleResults: true } }) : [];
    const run = runs.find(item => results.some(result => result.runId === item.id));
    if (run) systemResult = { runId: run.id, completedAt: run.completedAt?.toISOString() ?? null,
      outcome: regulatoryAssessment(results.find(result => result.runId === run.id)!.ruleResults) };
  }
  return buildStudentWarningSequence({ terms: timeline, studentDecisions, issuedTermIds, closedTermId, systemResult });
}
