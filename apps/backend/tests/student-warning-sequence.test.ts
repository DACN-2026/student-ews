import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../lib/prisma";
import { buildStudentWarningSequence, latestClosedMainTermId, loadStudentWarningSequence, loadStudentWarningSequences } from "../lib/services/student-warning-sequence";

const terms = ["2024-2025:2", "2025-2026:1", "2025-2026:2", "2026-2027:1"].map(id => { const [year, order] = id.split(":");
  return { id, label: id, academicYearId: year, academicYearCode: year, termOrder: Number(order), isSummer: false, isCurrent: id === "2026-2027:1" }; });
const warning = (id: string, fullText: string) => ({ id, termId: "2025-2026:2", number: id, signedAt: "2026-02-01", name: "Quyết định khác", typeName: "Quyết định khác", fullText });
const decisions = [warning("a", "Cảnh báo học vụ(HK 2, 2024-2025)"), warning("b", "Cảnh báo học vụ(HK1, 2025-2026)")];
const issuedTermIds = new Set(["2024-2025:2", "2025-2026:1"]);

test("the closed term is the latest graded main term before the current one", () => {
  assert.equal(latestClosedMainTermId(terms, new Set(["2025-2026:1", "2025-2026:2", "2026-2027:1"])), "2025-2026:2");
  assert.equal(latestClosedMainTermId(terms, new Set()), null);
});

test("profile view combines decisions with the latest system result", () => {
  const view = buildStudentWarningSequence({ terms, studentDecisions: decisions, issuedTermIds, closedTermId: "2025-2026:2",
    systemResult: { runId: "r", completedAt: null, outcome: "BREACHED" } });
  assert.deepEqual([view.sequence?.official, view.sequence?.provisional, view.sequence?.level], [2, 1, 3]);
  assert.equal(view.sequence?.threshold, 2);
  assert.equal(view.lastIssuedTermLabel, "2025-2026:1");
  assert.equal(view.evaluatedTermLabel, "2025-2026:2");
  assert.deepEqual(view.systemResult, { runId: "r", completedAt: null });
});

test("no system result is insufficient and keeps the decided count", () => {
  const view = buildStudentWarningSequence({ terms, studentDecisions: decisions, issuedTermIds, closedTermId: "2025-2026:2", systemResult: null });
  assert.equal(view.sequence?.official, 2);
  assert.deepEqual(view.insufficientTermLabels, ["2025-2026:2"]);
  assert.equal(buildStudentWarningSequence({ terms, studentDecisions: [], issuedTermIds: new Set(), closedTermId: null, systemResult: null }).sequence, null);
});

test("an issued latest term shows no system result and labels appeals", () => {
  const appeal = warning("c", "Cảnh báo học vụ(Cứu xét HK1, 2025-2026)");
  const view = buildStudentWarningSequence({ terms, studentDecisions: [...decisions, appeal], issuedTermIds, closedTermId: "2025-2026:1",
    systemResult: { runId: "r", completedAt: null, outcome: "BREACHED" } });
  assert.equal(view.evaluatedTermLabel, null);
  assert.equal(view.systemResult, null);
  assert.deepEqual([view.sequence?.official, view.sequence?.provisional], [2, 0]);
  assert.deepEqual(view.appealedTermLabels, ["2025-2026:1"]);
});

test("terms before a transfer into the School are not read as missing evidence", () => {
  const withSummer = [...terms, { id: "2025-2026:3", label: "2025-2026:3", academicYearId: "2025-2026", academicYearCode: "2025-2026", termOrder: 3, isSummer: true, isCurrent: false }];
  const arrival = { id: "t", termId: "2025-2026:3", number: "t", signedAt: "2026-06-25", name: "Tiếp nhận Chuyển trường", typeName: "Khác", fullText: "Chuyển trường đến" };
  const view = buildStudentWarningSequence({ terms: withSummer, studentDecisions: [arrival], issuedTermIds, closedTermId: "2025-2026:2", systemResult: null });
  assert.equal(view.sequence, null);
  assert.deepEqual(view.insufficientTermLabels, []);
  assert.equal(view.arrivedTermLabel, "2025-2026:3");
  // Once a main term after the arrival has closed, the streak is read from the arrival on.
  const later = buildStudentWarningSequence({ terms: withSummer, studentDecisions: [arrival], issuedTermIds, closedTermId: "2026-2027:1", systemResult: null });
  assert.deepEqual(later.insufficientTermLabels, ["2026-2027:1"]);
  assert.equal(later.arrivedTermLabel, null);
});

/** Two made-up students: one with a signed warning, one only breached in the saved official run. */
function fakeDatabase(t: { after: (fn: () => void) => void }) {
  const calls = new Map<string, number>();
  const mock = (name: string, target: object, key: string, replacement: (query: never) => Promise<unknown>) => {
    const record = target as Record<string, unknown>, old = record[key];
    record[key] = async (query: never) => { calls.set(name, (calls.get(name) || 0) + 1); return replacement(query); };
    t.after(() => { record[key] = old; });
  };
  const years = [...new Set(terms.map(term => term.academicYearCode))].map(code => ({ id: code, sYearCode: code }));
  const row = (id: string, studentId: string, fullText: string) => ({ id, studentId, academicTermId: "2025-2026:2", decisionTypeId: 1, sDecisionNumber: id,
    sSignDate: new Date("2026-02-01"), sDecisionName: "Quyết định khác", sFullText: fullText, sourcePayload: {} });
  const stored = [row("a", "warned", "Cảnh báo học vụ(HK 2, 2024-2025)"), row("b", "warned", "Cảnh báo học vụ(HK1, 2025-2026)")];
  const breached = { rules: [{ sourceType: "REGULATORY", evaluationStatus: "EVALUATED", isThresholdBreached: true }] };
  mock("terms", prisma.academicTerm, "findMany", async () => terms.map(term => ({ id: term.id, academicYearId: term.academicYearId,
    sTermCode: `HK0${term.termOrder}`, sTermOrder: term.termOrder, sIsSummer: false, startDate: null, endDate: null, isCurrent: term.isCurrent })));
  mock("years", prisma.academicYear, "findMany", async () => years);
  mock("decisions", prisma.studentDecision, "findMany", async (query: { where: { studentId?: { in: string[] } } }) =>
    query.where.studentId ? stored.filter(item => query.where.studentId!.in.includes(item.studentId)) : stored);
  mock("types", prisma.decisionType, "findMany", async () => [{ decisionTypeId: 1, decisionName: "Quyết định khác" }]);
  mock("graded", prisma.studentTermSummary, "findMany", async () => [{ academicTermId: "2025-2026:2" }]);
  mock("runs", prisma.academicWarningRun, "findMany", async () => [{ id: "run", completedAt: new Date("2026-07-01T00:00:00Z") }]);
  mock("results", prisma.academicWarningStudentResult, "findMany", async (query: { where: { studentId: { in: string[] } } }) =>
    query.where.studentId.in.map(studentId => ({ studentId, runId: "run", ruleResults: breached })));
  return calls;
}

test("the batch loader matches the single loader and does not query per student", async t => {
  const calls = fakeDatabase(t);
  const warned = await loadStudentWarningSequence("warned");
  const alone = new Map(calls);
  const flagged = await loadStudentWarningSequence("flagged");

  calls.clear();
  const batch = await loadStudentWarningSequences(["warned", "flagged"]);
  assert.deepEqual(batch.views.get("warned"), warned);
  assert.deepEqual(batch.views.get("flagged"), flagged);
  assert.deepEqual([warned.sequence?.official, warned.sequence?.provisional], [2, 1]);
  assert.deepEqual([flagged.sequence?.official, flagged.sequence?.provisional], [0, 1]);
  assert.deepEqual(flagged.systemResult, { runId: "run", completedAt: "2026-07-01T00:00:00.000Z" });
  for (const name of ["decisions", "runs", "results"]) assert.equal(calls.get(name), alone.get(name), name);
  assert.deepEqual(batch.decisions.get("warned")?.map(decision => decision.id), ["a", "b"]);
  assert.deepEqual(batch.decisions.get("flagged"), []);
  assert.equal(batch.timeline.length, terms.length);
});

test("no students means no queries", async t => {
  const calls = fakeDatabase(t);
  const batch = await loadStudentWarningSequences([]);
  assert.equal(batch.views.size, 0);
  assert.equal(calls.size, 0);
});
