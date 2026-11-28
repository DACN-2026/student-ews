import assert from "node:assert/strict";
import test from "node:test";
import { buildTermOptions } from "../lib/academic-timeline/term-options";
import { requiredPermission } from "../lib/auth/api-permissions";

const years = [{ id: "y25", sYearCode: "2025-2026" }, { id: "y26", sYearCode: "2026-2027" }];
const term = (id: string, academicYearId: string, order: number, isCurrent = false) =>
  ({ id, academicYearId, sTermCode: `HK0${order}`, sTermOrder: order, sIsSummer: order === 3, isCurrent });
const terms = [
  term("25-1", "y25", 1), term("25-2", "y25", 2), term("25-3", "y25", 3),
  term("26-1", "y26", 1, true), term("26-2", "y26", 2), term("26-3", "y26", 3),
];

test("term options stop at the current term, newest year first", () => {
  assert.deepEqual(buildTermOptions(terms, years).map(option => option.id), ["26-1", "25-2", "25-1", "25-3"]);
  assert.deepEqual(buildTermOptions(terms, years)[0],
    { id: "26-1", academicYear: "2026-2027", termCode: "HK01", isSummer: false, isCurrent: true, anchor: null });
});

test("a summer option points at the main term before it", () => {
  const options = new Map(buildTermOptions(terms, years).map(option => [option.id, option]));
  assert.deepEqual(options.get("25-3")?.anchor, { academicTermId: "25-2", academicYear: "2025-2026", termCode: "HK02", label: "HK02 2025-2026" });
  assert.equal(options.get("25-2")?.anchor, null);
});

test("without a current term every term is offered", () => {
  const options = buildTermOptions(terms.map(item => ({ ...item, isCurrent: false })), years);
  assert.deepEqual(options.map(option => option.id), ["26-2", "26-1", "26-3", "25-2", "25-1", "25-3"]);
});

test("academic context is open to the four pages that pick a term", () => {
  assert.deepEqual(requiredPermission("/api/v1/academic-context", "GET"),
    ["progress.read", "student.read", "academic_warning.read", "graduation.read"]);
});
