import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../lib/prisma";
import { AcademicWarningAutomationService, endedMainTerms } from "../lib/services/academic-warning-automation";
import { defaultSteps } from "../lib/sync/recalculate";

// Nobody marks a term as finalized by hand: the data update does, once the School's data has moved past it.

function mockMethod<T extends object>(target: T, key: keyof T, replacement: unknown) {
  const record = target as Record<string | symbol, unknown>;
  const original = record[key as string | symbol];
  record[key as string | symbol] = replacement;
  return () => { record[key as string | symbol] = original; };
}

async function withMocks<T>(cleanups: Array<() => void>, work: () => Promise<T>) {
  try { return await work(); } finally { cleanups.reverse().forEach(cleanup => cleanup()); }
}

const term = (year: string, order: number, extra: { current?: boolean; finalized?: boolean } = {}) => ({
  id: `${year}|${order}`, academicYearId: year, academicYearCode: year, termOrder: order, isSummer: order === 3,
  isCurrent: extra.current ?? false, gradesFinalizedAt: extra.finalized ? new Date("2026-09-01T00:00:00Z") : null, startDate: null, endDate: null,
});
const ids = (terms: Array<{ id: string }>) => terms.map(item => item.id);
const terms = [
  term("2026-2027", 2, { current: true }), term("2026-2027", 1), term("2025-2026", 3), term("2025-2026", 2),
  term("2025-2026", 1, { finalized: true }), term("2024-2025", 2),
];
const everyTerm = new Set(ids(terms));

test("a main term the School's data has moved past is ready, oldest first", () => {
  assert.deepEqual(ids(endedMainTerms(terms, everyTerm)), ["2025-2026|2", "2026-2027|1"]);
});

test("a term without a single grade waits, and so does everything while no term is current", () => {
  assert.deepEqual(ids(endedMainTerms(terms, new Set(["2025-2026|2", "2026-2027|2"]))), ["2025-2026|2"]);
  assert.deepEqual(endedMainTerms(terms.map(item => ({ ...item, isCurrent: false })), everyTerm), []);
});

const stored = (id: string, year: string, order: number, extra: { current?: boolean; finalized?: boolean } = {}) => ({
  id, academicYearId: year, sTermCode: `HK0${order}`, sTermOrder: order, sIsSummer: order === 3, isCurrent: extra.current ?? false,
  gradesFinalizedAt: extra.finalized ? new Date("2026-09-01T00:00:00Z") : null, startDate: null, endDate: null,
});
const years = [{ id: "y1", sYearCode: "2025-2026" }, { id: "y2", sYearCode: "2026-2027" }];

test("finalizing an ended term records that the data update did it", async () => {
  const marked: unknown[] = [], audit: Array<{ action: string; resourceId: string; actorId: string | null }> = [];
  const finalized = await withMocks([
    mockMethod(prisma.academicTerm, "findMany", async () => [stored("ended", "y2", 1), stored("current", "y2", 2, { current: true }), stored("older", "y1", 2, { finalized: true })]),
    mockMethod(prisma.academicYear, "findMany", async () => years),
    mockMethod(prisma.studentCourseOffering, "findMany", async () => [{ id: "offering" }]),
    mockMethod(prisma.studentCourseGrade, "count", async () => 1),
    mockMethod(prisma, "$transaction", async (work: (tx: unknown) => Promise<unknown>) => work({
      academicTerm: { updateMany: async (query: { where: unknown }) => { marked.push(query.where); return { count: 1 }; } },
      auditLog: { create: async (query: { data: (typeof audit)[number] }) => { audit.push(query.data); } },
    })),
  ], () => AcademicWarningAutomationService.finalizeEndedTerms("actor"));
  assert.deepEqual(finalized, ["ended"]);
  assert.deepEqual(marked, [{ id: "ended", gradesFinalizedAt: null }]);
  assert.deepEqual(audit.map(item => [item.action, item.resourceId, item.actorId]), [["academic_term.grades_auto_finalize", "ended", "actor"]]);
});

test("the ended term is evaluated even when the update's changes name only the new term", async () => {
  const evaluated: string[] = [];
  await withMocks([
    mockMethod(AcademicWarningAutomationService, "finalizeEndedTerms", async () => ["ended"]),
    mockMethod(prisma.academicTerm, "findMany", async () => [stored("older", "y1", 2, { finalized: true }),
      stored("ended", "y2", 1, { finalized: true }), stored("current", "y2", 2, { current: true })]),
    mockMethod(prisma.academicYear, "findMany", async () => years),
    mockMethod(AcademicWarningAutomationService, "runForFinalizedMainTerm", async (input: { termId: string }) => {
      evaluated.push(input.termId);
      return { failed: 0, results: [] };
    }),
  ], () => defaultSteps.warnings({ terms: ["2026-2027|HK02"], any: true }, null));
  assert.deepEqual(evaluated, ["ended"]);
});

test("results are behind while a term waits, uses older rules or has a group without a result", async () => {
  const behind = async (waiting: unknown[], outdated: unknown) => {
    const asked: unknown[] = [];
    const answer = await withMocks([
      mockMethod(AcademicWarningAutomationService, "endedTermsAwaitingFinalization", async () => waiting),
      mockMethod(AcademicWarningAutomationService, "outdatedResultsTerm", async (_: unknown, options: unknown) => { asked.push(options); return outdated; }),
    ], () => AcademicWarningAutomationService.resultsBehind());
    return { answer, asked };
  };
  assert.equal((await behind([{ id: "ended" }], null)).answer, true);
  assert.equal((await behind([], { id: "term" })).answer, true);
  assert.deepEqual(await behind([], null), { answer: false, asked: [{ countMissing: true }] });
});
