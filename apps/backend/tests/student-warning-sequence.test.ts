import assert from "node:assert/strict";
import test from "node:test";
import { buildStudentWarningSequence, latestClosedMainTermId } from "../lib/services/student-warning-sequence";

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
