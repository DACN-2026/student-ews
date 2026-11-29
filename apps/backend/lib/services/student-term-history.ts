import { prisma } from "@/lib/prisma";
import { studentIdWhere } from "@/lib/utils/is-uuid";
import { courseOutcome } from "../academic-course-rules";
import { buildTermHistory, type HistoryWarning } from "../academic-timeline/term-history";
import { loadAcademicDebt } from "./academic-debt";
import { decisionTitle } from "./decision-title";
import { standingDecisionRecords } from "./academic-standing";
import { studentWarningTermSets } from "./academic-standing-rules";
import { GradesService } from "./grades";
import { loadStudentWarningSequence } from "./student-warning-sequence";

const numberOrNull = (value: unknown) => value == null ? null : Number(value);

/** Computed on read from the synced records; writes nothing. */
export async function loadStudentTermHistory(studentId: string, include: { decisions: boolean; warnings: boolean }) {
  const student = await prisma.student.findFirst({ where: { ...studentIdWhere(studentId), deletedAt: null },
    select: { id: true, sStudyProgramId: true } });
  if (!student) return { terms: [], unscoped: [] };
  const [terms, years, grades, summaryRows, totals, decisions, program] = await Promise.all([
    prisma.academicTerm.findMany({ where: { deletedAt: null } }),
    prisma.academicYear.findMany({ where: { deletedAt: null }, select: { id: true, sYearCode: true } }),
    GradesService.list(student.id, { view: "attempts" }),
    // Read directly: GradesService.summaries leaves out the accumulated credits of each term.
    prisma.studentTermSummary.findMany({ where: { studentId: student.id }, orderBy: { createdAt: "asc" } }),
    GradesService.summaries(student.id),
    include.decisions || include.warnings ? prisma.studentDecision.findMany({ where: { studentId: student.id, deletedAt: null }, orderBy: [{ sSignDate: "asc" }, { id: "asc" }] }) : [],
    student.sStudyProgramId ? prisma.trainingProgram.findFirst({ where: { sProgramCode: student.sStudyProgramId, deletedAt: null }, select: { id: true } }) : null,
  ]);
  const yearCodes = new Map(years.map(year => [year.id, year.sYearCode]));
  const timeline = terms.map(term => ({ id: term.id, academicYearId: term.academicYearId, academicYearCode: yearCodes.get(term.academicYearId) || "",
    academicYear: yearCodes.get(term.academicYearId) || "", termCode: term.sTermCode, termOrder: term.sTermOrder, isSummer: term.sIsSummer,
    startDate: term.startDate, endDate: term.endDate, isCurrent: term.isCurrent,
    label: `${term.sTermCode} ${yearCodes.get(term.academicYearId) || ""}` }));
  const termIds = new Map(timeline.map(term => [`${term.academicYear}|${term.termCode}`, term.id]));
  const attempts = grades.flatMap(item => {
    const termId = termIds.get(`${item.academicYear}|${item.termCode}`);
    return termId ? [{ offeringId: item.id, termId, programCode: item.programCode, courseCode: item.courseCode, courseName: item.courseName,
      credits: item.credits, score10: item.score10, score4: item.score4, mark: item.specialCode || item.letterGrade, outcome: courseOutcome(item) }] : [];
  });
  const summaries = summaryRows.map(row => ({ termId: row.academicTermId, programCode: row.sProgramCode,
    registeredCredits: numberOrNull(row.registeredCredits), creditsEarned: numberOrNull(row.creditsEarned),
    gpa10: numberOrNull(row.gpa10), gpa4: numberOrNull(row.gpa4), cumulativeCredits: numberOrNull(row.cumulativeCredits),
    cumulativeGpa10: numberOrNull(row.cumulativeGpa10), cumulativeGpa4: numberOrNull(row.cumulativeGpa4), classificationName: row.classificationName }));

  let warnings: Map<string, HistoryWarning[]> | null = null;
  if (include.warnings) {
    const toStanding = await standingDecisionRecords(decisions);
    const sets = studentWarningTermSets(decisions.map(toStanding), timeline);
    const marks = new Map<string, HistoryWarning[]>();
    const mark = (termIdsToMark: Iterable<string>, label: HistoryWarning) => {
      for (const id of termIdsToMark) marks.set(id, [...marks.get(id) ?? [], label]);
    };
    mark(sets.official, "DECISION");
    mark(sets.appealed, "APPEALED");
    mark(sets.leave, "LEAVE");
    const { sequence } = await loadStudentWarningSequence(student.id);
    mark(sequence?.terms.filter(term => term.kind === "PROVISIONAL").map(term => term.termId) ?? [], "PROVISIONAL");
    warnings = marks;
  }

  // Debt after a summer term is shown only when the calculation has every input it needs.
  const debtAfterSummer = new Map<string, number>();
  if (program) {
    const studied = new Set(attempts.map(item => item.termId).concat(summaries.map(item => item.termId)));
    await Promise.all(timeline.filter(term => term.isSummer && studied.has(term.id)).map(async term => {
      const debt = (await loadAcademicDebt([student.id], program.id, term.id)).get(student.id);
      if (debt?.dataStatus === "COMPLETE" && debt.accumulatedDebtCredits !== null) debtAfterSummer.set(term.id, debt.accumulatedDebtCredits);
    }));
  }

  return {
    terms: buildTermHistory({
      terms: timeline, programCode: student.sStudyProgramId, attempts, summaries, warnings, debtAfterSummer,
      decisions: include.decisions ? decisions.map(row => ({ id: row.id, termId: row.academicTermId, name: decisionTitle(row.sDecisionName, row.sFullText),
        number: row.sDecisionNumber, signedAt: row.sSignDate?.toISOString() ?? null })) : null,
    }),
    unscoped: totals.unscopedGrades,
  };
}
