/** Standing and expected rank of the students saved with a graduation run. Read only; nothing is stored. */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { expectedRank, retakenCredits, standingAt, standingTermIds, thesisStatus, type ExpectedRank, type RetakeAttempt, type Standing } from "@/lib/graduation-standing";
import { evaluationClassFilter, GraduationEvaluationsService } from "@/lib/services/graduation-evaluations";

type Candidate = { studentId: string; sProgramCode: string | null };

/** Terms that count at the assessed term, oldest first, with the whole timeline and its labels. */
export async function loadStandingTerms(assessmentTermId: string) {
  const [terms, years] = await Promise.all([
    prisma.academicTerm.findMany({ where: { deletedAt: null } }),
    prisma.academicYear.findMany({ where: { deletedAt: null }, select: { id: true, sYearCode: true } }),
  ]);
  const yearCodes = new Map(years.map(year => [year.id, year.sYearCode]));
  const timeline = terms.map(term => ({ id: term.id, academicYearId: term.academicYearId,
    academicYearCode: yearCodes.get(term.academicYearId) || "", termOrder: term.sTermOrder, isSummer: term.sIsSummer,
    startDate: term.startDate, endDate: term.endDate }));
  const labels = new Map(terms.map(term => [term.id, `${term.sTermCode} ${yearCodes.get(term.academicYearId) || ""}`]));
  const codes = new Map(terms.map(term => [term.id, { termCode: term.sTermCode, yearCode: yearCodes.get(term.academicYearId) || "" }]));
  return { ids: standingTermIds(timeline, assessmentTermId), labels, codes, timeline };
}

/** The School's cumulative credits and GPA as of the assessed term, read in one batch. */
export async function loadStandings(students: Candidate[], assessmentTermId: string): Promise<Map<string, Standing>> {
  if (!students.length) return new Map();
  const { ids: termIds } = await loadStandingTerms(assessmentTermId);
  const summaries = await prisma.studentTermSummary.findMany({
    where: { studentId: { in: students.map(student => student.studentId) }, academicTermId: { in: termIds } },
    select: { studentId: true, sProgramCode: true, academicTermId: true, cumulativeCredits: true, cumulativeGpa4: true },
  });
  const rows = new Map<string, typeof summaries>();
  for (const row of summaries) rows.set(row.studentId, [...rows.get(row.studentId) ?? [], row]);
  return new Map(students.map(student => [student.studentId, standingAt((rows.get(student.studentId) ?? [])
    .filter(row => !student.sProgramCode || row.sProgramCode === student.sProgramCode)
    .map(row => ({ academicTermId: row.academicTermId,
      cumulativeCredits: row.cumulativeCredits === null ? null : Number(row.cumulativeCredits),
      cumulativeGpa4: row.cumulativeGpa4 === null ? null : Number(row.cumulativeGpa4) })), termIds)]));
}

/** The programme total of the run's own TOTAL_CREDITS rule. */
function programCreditsOf(sourceSnapshot: unknown): number | null {
  const rules = (sourceSnapshot as { rules?: Array<{ code?: string; requiredValue?: unknown }> } | null)?.rules;
  const value = Number(Array.isArray(rules) ? rules.find(rule => rule.code === "TOTAL_CREDITS")?.requiredValue : null);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * Expected ranks of the wanted rows. `showRank` says whether anyone in `scope` is in year four,
 * so a screen of younger students gets no empty column.
 */
async function expectedRanks(evaluationId: string, scope: Prisma.GraduationEvaluationStudentWhereInput, wanted: string[]) {
  const byId = new Map<string, ExpectedRank>();
  const evaluation = await prisma.graduationEvaluation.findUnique({ where: { id: evaluationId },
    select: { assessmentAcademicTermId: true, sourceSnapshot: true } });
  if (!evaluation) return { showRank: false, byId };
  const students = await prisma.graduationEvaluationStudent.findMany({ where: { AND: [{ evaluationId }, scope] },
    select: { id: true, studentId: true, sProgramCode: true } });
  const standings = await loadStandings(students, evaluation.assessmentAcademicTermId);
  const asked = new Set(wanted);
  const eligible = students.filter(student => asked.has(student.id) && thesisStatus(standings.get(student.studentId)!) === "ELIGIBLE");
  // The 5% rule only touches Giỏi and Xuất sắc, so other transcripts are not read.
  const transcriptIds = eligible.filter(student => standings.get(student.studentId)!.cumulativeGpa4! >= 3.2).map(student => student.id);
  const transcripts = new Map((transcriptIds.length ? await prisma.graduationEvaluationStudent.findMany({
    where: { id: { in: transcriptIds } }, select: { id: true, gradeSnapshot: true } }) : []).map(row => [row.id, row.gradeSnapshot]));
  const programCredits = programCreditsOf(evaluation.sourceSnapshot);
  for (const student of eligible) {
    const attempts = transcripts.get(student.id);
    const rank = expectedRank({ standing: standings.get(student.studentId)!, programCredits,
      retakenCredits: retakenCredits(Array.isArray(attempts) ? attempts as RetakeAttempt[] : []) });
    if (rank) byId.set(student.id, rank);
  }
  return { showRank: students.some(student => thesisStatus(standings.get(student.studentId)!) !== null), byId };
}

export async function listStudentsWithRank(...args: Parameters<typeof GraduationEvaluationsService.listStudents>) {
  const [evaluationId, filters, , , allowedClassIds] = args;
  const result = await GraduationEvaluationsService.listStudents(...args);
  const classId = evaluationClassFilter(filters.classId, allowedClassIds);
  // With a status or search filter the page may hold none of the class, so the column looks at the whole class.
  const ranks = await expectedRanks(evaluationId, classId === undefined ? {} : { classId }, result.items.map(item => item.id));
  return { ...result, showRank: ranks.showRank, items: result.items.map(item => ({ ...item, expectedRank: ranks.byId.get(item.id) ?? null })) };
}

export async function studentWithRank<T extends { student: { id: string } }>(evaluationId: string, result: T) {
  const ranks = await expectedRanks(evaluationId, { id: { in: [result.student.id] } }, [result.student.id]);
  return { ...result, student: { ...result.student, expectedRank: ranks.byId.get(result.student.id) ?? null } };
}
