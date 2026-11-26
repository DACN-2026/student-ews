import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@prisma/client";
import { diffTable, emptiedClasses, shrinkingTables } from "../lib/sync/diff";
import type { SyncTable } from "../lib/sync/dataset";

const row = (key: string, data: object, refs: Record<string, [SyncTable, string]> = {}) => ({ key, data: { ...data } as Record<string, unknown>, refs });
const old = (key: string, data: object, deletedAt: Date | null = null) => ({ id: `id-${key}`, key, data: { ...data } as Record<string, unknown>, deletedAt });

test("changes are found by natural key and keep the internal id", () => {
  const changes = diffTable("students", [old("A", { sClassStudentId: "L1" }), old("B", { sClassStudentId: "L1" })],
    [row("A", { sClassStudentId: "L2" }), row("C", { sClassStudentId: "L1" })]);
  assert.deepEqual(changes.map(c => [c.key, c.action, c.id]), [["A", "update", "id-A"], ["B", "remove", "id-B"], ["C", "insert", undefined]]);
  assert.deepEqual([changes[0].before, changes[0].after], [{ sClassStudentId: "L1" }, { sClassStudentId: "L2" }]);
});

test("equal values in different shapes are not changes", () => {
  assert.deepEqual(diffTable("studentTermSummaries", [old("k", { gpa4: new Prisma.Decimal("2.50"), sourcePayload: { b: 1, a: 2 } })],
    [row("k", { gpa4: 2.5, sourcePayload: { a: 2, b: 1 } })]), []);
  assert.deepEqual(diffTable("studentTermSummaries", [old("k", { gpa10: new Prisma.Decimal("7.13") })], [row("k", { gpa10: 7.125 })]), [], "the column keeps two decimals");
  assert.deepEqual(diffTable("students", [old("k", { sBirthDate: new Date("2004-10-19T00:00:00Z") })], [row("k", { sBirthDate: new Date("2004-10-19T00:00:00Z") })]), []);
});

test("references are compared by the key they point at", () => {
  const stored = [old("k", { studentId: "SV01" })];
  assert.deepEqual(diffTable("studentTermSummaries", stored, [row("k", {}, { studentId: ["students", "SV01"] })]), []);
  assert.equal(diffTable("studentTermSummaries", stored, [row("k", {}, { studentId: ["students", "SV02"] })])[0].action, "update");
});

test("system-owned fields are neither compared nor overwritten", () => {
  const review = { effect: "RETURNED" };
  const [change] = diffTable("studentDecisions", [old("A|1", { sReason: "x", sourcePayload: { Reason: "x", academicStandingReview: review } })],
    [row("A|1", { sReason: "y", sourcePayload: { Reason: "y" } })]);
  assert.deepEqual((change.after!.sourcePayload as Record<string, unknown>).academicStandingReview, review);
  assert.deepEqual(diffTable("studentDecisions", [old("A|1", { sourcePayload: { Reason: "x", academicStandingReview: review } })], [row("A|1", { sourcePayload: { Reason: "x" } })]), []);
  assert.deepEqual(diffTable("students", [old("A", { progressCohortCode: "K47" })], [row("A", {})]), []);
  assert.deepEqual(diffTable("studentFeePolicies", [old("A|7", { sFeeObjectId: BigInt(8) })], [row("A|7", { sFeeObjectId: BigInt(7) })]), []);
});

test("a returning row is revived and reference tables are never removed", () => {
  assert.equal(diffTable("studentDecisions", [old("A|1", {}, new Date())], [row("A|1", {})])[0].action, "revive");
  assert.deepEqual(diffTable("studentDecisions", [old("A|1", {}, new Date())], []), []);
  assert.deepEqual(diffTable("academicTerms", [old("t", {})], []), []);
});

test("a second stored row with the same key is removed, the live one is kept", () => {
  const changes = diffTable("unscopedGradeRecords", [{ ...old("k", {}), id: "first" }, { ...old("k", {}), id: "second" }], [row("k", {})]);
  assert.deepEqual(changes.map(c => [c.action, c.id]), [["remove", "second"]]);
});

test("a table shrinking below 95% needs confirmation", () => {
  const counts = (students: number, terms: number) => ({ students, academicTerms: terms }) as Record<SyncTable, number>;
  assert.deepEqual(shrinkingTables(counts(100, 12), counts(95, 1)), []);
  assert.deepEqual(shrinkingTables(counts(100, 12), counts(94, 12)), [{ table: "students", before: 100, after: 94 }]);
});

test("a class that comes back empty needs confirmation even when the table barely shrinks", () => {
  assert.deepEqual(emptiedClasses([old("A", { sClassStudentId: "L1" }), old("B", { sClassStudentId: "L2" }), old("C", { sClassStudentId: "L3" }, new Date())],
    [row("A", { sClassStudentId: "L1" })]), ["L2"]);
});
