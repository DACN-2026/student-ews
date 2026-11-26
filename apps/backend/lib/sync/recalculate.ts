import { prisma } from "@/lib/prisma";
import { AcademicWarningAutomationService } from "@/lib/services/academic-warning-automation";
import { GraduationEvaluationsService } from "@/lib/services/graduation-evaluations";
import { syncStudentClassDepartures } from "@/lib/services/student-class-departure";
import { TrainingProgressService } from "@/lib/services/training-progress";
import type { Change } from "./diff";

/** What an update touched: terms named by their natural key (`year|code`). */
export type RecalculationScope = { terms: string[]; any: boolean; fromPreviousOf?: string[]; latest?: true };
export type RecalculationStep = "departures" | "progress" | "warnings" | "graduation";
export type RecalculationResult = { step: RecalculationStep; ok: boolean; message?: string };
export type RecalculationSteps = Record<RecalculationStep, (scope: RecalculationScope, actorId: string | null) => Promise<void>>;

const ROSTER = new Set<Change["table"]>(["students", "classes", "trainingPrograms", "courses", "trainingProgramCourses"]);

export function recalculationScope(changes: Array<Pick<Change, "table" | "key" | "before" | "after" | "refs">>): RecalculationScope {
  const terms = new Set<string>(), fromPreviousOf = new Set<string>();
  let latest = false;
  for (const change of changes) {
    if (ROSTER.has(change.table)) { latest = true; continue; }
    // A new row of a plan still holds its references apart from its values.
    const named = [change.before?.academicTermId, change.before?.sourceAcademicTermId, change.after?.academicTermId, change.after?.sourceAcademicTermId,
      change.refs?.academicTermId?.[1], change.refs?.sourceAcademicTermId?.[1]].filter((value): value is string => typeof value === "string");
    // A grade's key carries its attempt: student|year|term|…
    if (change.table === "studentCourseGrades") named.push(change.key.split("|").slice(1, 3).join("|"));
    // A decision is usually recorded in the term after the one it concerns.
    for (const key of named) (change.table === "studentDecisions" ? fromPreviousOf : terms).add(key);
  }
  return { terms: [...terms].sort(), any: changes.length > 0, ...(fromPreviousOf.size ? { fromPreviousOf: [...fromPreviousOf].sort() } : {}), ...(latest ? { latest: true as const } : {}) };
}

/** Finalized main terms from the earliest affected one onwards: later results build on earlier ones. */
export function termsToRecalculate(termKeys: string[], terms: Array<{ id: string; key: string; isSummer: boolean; finalized: boolean }>,
  fromPreviousOf: string[] = [], latest = false) {
  const main = terms.filter(term => !term.isSummer).sort((a, b) => a.key.localeCompare(b.key));
  const finalized = main.filter(term => term.finalized);
  const previous = (key: string) => main.filter(term => term.key.localeCompare(key) < 0).at(-1)?.key ?? key;
  const summer = new Set(terms.filter(term => term.isSummer).map(term => term.key));
  const starts = [...termKeys.map(key => summer.has(key) ? previous(key) : key), ...fromPreviousOf.map(previous)];
  if (latest || !starts.length) { const last = finalized.at(-1); if (last) starts.push(last.key); }
  const start = starts.sort((a, b) => a.localeCompare(b))[0];
  return start ? finalized.filter(term => term.key.localeCompare(start) >= 0).map(term => term.id) : [];
}

/** A saved run whose group has no students any more cannot be run again. */
export function evaluableScopes<T extends Pick<Scope, "cohortId" | "trainingProgramId">>(scopes: T[], groups: Array<Pick<Scope, "cohortId" | "trainingProgramId">>) {
  return scopes.filter(scope => groups.some(group => group.cohortId === scope.cohortId && group.trainingProgramId === scope.trainingProgramId));
}

/** Groups that have students but no saved run among the given ones. */
export function unevaluatedGroups<T extends Pick<Scope, "cohortId" | "trainingProgramId">>(groups: T[], evaluated: Array<Pick<Scope, "cohortId" | "trainingProgramId">>) {
  return groups.filter(group => !evaluated.some(scope => scope.cohortId === group.cohortId && scope.trainingProgramId === group.trainingProgramId));
}

async function currentTermId() {
  return (await prisma.academicTerm.findFirst({ where: { isCurrent: true, deletedAt: null }, select: { id: true } }))?.id ?? null;
}

/** Runs every item and reports the failures together, so one broken scope does not hide the others. */
async function each<T>(items: T[], work: (item: T) => Promise<unknown>) {
  const failures: string[] = [];
  for (const item of items) {
    try { await work(item); } catch (error) { failures.push(error instanceof Error ? error.message : String(error)); }
  }
  if (failures.length) throw new Error(`${failures.length}/${items.length} phạm vi lỗi: ${[...new Set(failures)].slice(0, 3).join("; ")}`);
}

type Scope = { cohortId: string; trainingProgramId: string; specialization?: string | null; targetType?: string | null };
const scopeKey = (item: Scope) => JSON.stringify([item.cohortId, item.trainingProgramId, item.specialization ?? null, item.targetType ?? null]);
/** The first row of each scope; rows come newest first. A graduation scope includes its specialization and target group. */
export const latestPerScope = <T extends Scope>(rows: T[]) => [...new Map([...rows].reverse().map(row => [scopeKey(row), row])).values()];

export const defaultSteps: RecalculationSteps = {
  departures: async (_, actorId) => { await syncStudentClassDepartures(undefined, true, actorId ?? undefined); },
  // Progress is refreshed only where the current term already has a result.
  progress: async () => {
    const termId = await currentTermId();
    if (!termId) return;
    const runs = await prisma.trainingProgressCompletionRun.findMany({ where: { status: "completed", publicationStatus: "active", evaluationMode: "standard", assessmentAcademicTermId: termId },
      orderBy: [{ completedAt: "desc" }, { startedAt: "desc" }], select: { cohortId: true, trainingProgramId: true } });
    await each(latestPerScope(runs), scope => TrainingProgressService.triggerCompletionRun({ ...scope, assessmentAcademicTermId: termId }));
  },
  // A finalized term gets a new evaluation only when its input changed. Finalizing a term stays a person's action.
  warnings: async (scope, actorId) => {
    const [terms, years] = await Promise.all([
      prisma.academicTerm.findMany({ where: { deletedAt: null } }),
      prisma.academicYear.findMany({ where: { deletedAt: null }, select: { id: true, sYearCode: true } }),
    ]);
    const yearCodes = new Map(years.map(year => [year.id, year.sYearCode]));
    const affected = termsToRecalculate(scope.terms, terms.map(term => ({ id: term.id, key: `${yearCodes.get(term.academicYearId)}|${term.sTermCode}`,
      isSummer: term.sIsSummer, finalized: Boolean(term.gradesFinalizedAt) && !term.isCurrent })), scope.fromPreviousOf, scope.latest);
    await each(affected, async termId => {
      const result = await AcademicWarningAutomationService.runForFinalizedMainTerm({ termId, actorId, refreshSources: true, syncInterventions: true });
      if (result.failed) throw new Error(result.results.find(item => item.status === "failed")?.errorMessage || "Không đánh giá được một phạm vi.");
    });
  },
  graduation: async (_, actorId) => {
    const termId = await currentTermId();
    if (!termId) return;
    const evaluations = await prisma.graduationEvaluation.findMany({ where: { status: "completed", assessmentAcademicTermId: termId },
      orderBy: [{ evaluatedAt: "desc" }, { createdAt: "desc" }], select: { cohortId: true, trainingProgramId: true, specialization: true, targetType: true } });
    const groups = await GraduationEvaluationsService.listGroups(termId);
    const run = (scope: (typeof evaluations)[number] | Pick<Scope, "cohortId" | "trainingProgramId">) => GraduationEvaluationsService.createEvaluation({ ...scope, assessmentAcademicTermId: termId, evaluatedBy: actorId });
    // A saved scope runs again. A group without one gets its first run as soon as its data allows;
    // until then that is not a failure of the update.
    await each([
      ...evaluableScopes(latestPerScope(evaluations), groups).map(scope => ({ scope, first: false })),
      ...unevaluatedGroups(groups, evaluations).map(({ cohortId, trainingProgramId }) => ({ scope: { cohortId, trainingProgramId }, first: true })),
    ], async ({ scope, first }) => {
      if (first && !(await GraduationEvaluationsService.preview({ ...scope, assessmentAcademicTermId: termId })).canRun) return;
      await run(scope);
    });
  },
};

/** Every step is attempted; the data stays updated whatever happens here.
 * Without changes only the graduation forecast runs again: it is what people expect
 * an update to refresh, while the other results cannot differ. */
export async function recalculate(scope: RecalculationScope, actorId: string | null, steps: RecalculationSteps = defaultSteps) {
  const results: RecalculationResult[] = [];
  const wanted = scope.any ? ["departures", "progress", "warnings", "graduation"] as const : ["graduation"] as const;
  for (const step of wanted) {
    try {
      await steps[step](scope, actorId);
      results.push({ step, ok: true });
    } catch (error) {
      results.push({ step, ok: false, message: (error instanceof Error ? error.message : String(error)).slice(0, 500) });
    }
  }
  return results;
}
