import assert from "node:assert/strict";
import test from "node:test";
import { gpaTrend } from "../lib/gpa-trend";
import type { TermSummary } from "../lib/term-transcript";

const summary = (academicYear: string, termCode: string, gpa4: number | null, cumulativeGpa4: number | null, isSummer = false): TermSummary => ({
  academicYear, termCode, isSummer, gpa4, cumulativeGpa4, gpa10: null, cumulativeGpa10: null, classificationName: null, conductScore: null });

test("only main terms are plotted: a few summer credits would swing the line", () => {
  assert.deepEqual(gpaTrend([summary("2024-2025", "HK02", 2.38, 1.9), summary("2024-2025", "HK03", 3.67, 2.05, true), summary("2025-2026", "HK01", 2, 2.1), summary("2025-2026", "HK03", 0, 2.11, true)]), [
    { term: "HK2 • 2024-2025", gpa4: 2.38, cumulativeGpa4: 1.9 },
    { term: "HK1 • 2025-2026", gpa4: 2, cumulativeGpa4: 2.1 }]);
});

test("a term still without results is not plotted, though the cumulative figure is carried into it", () => {
  assert.deepEqual(gpaTrend([summary("2025-2026", "HK02", 2.17, 2.11), summary("2026-2027", "HK01", null, 2.11)]).map(point => point.term), ["HK2 • 2025-2026"]);
});
