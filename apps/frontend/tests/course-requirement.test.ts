import assert from "node:assert/strict";
import test from "node:test";
import { formatCatalogCredits, formatCourseHours, requirementKind, requirementLabel } from "../lib/course-requirement";

test("catalog credits show what the source records and never a blank or a default", () => {
  assert.equal(formatCatalogCredits([3]), "3 TC");
  assert.equal(formatCatalogCredits([2, 3]), "2 / 3 TC");
  assert.equal(formatCatalogCredits([0]), "0 TC");
  assert.equal(formatCatalogCredits([]), "—");
  assert.equal(formatCatalogCredits(undefined), "—");
});

test("both source spellings of a requirement type mean the same thing", () => {
  for (const v of ["Bắt Buộc", "bắt buộc", "mandatory", "compulsory"]) assert.equal(requirementKind(v), "mandatory");
  for (const v of ["Tự Chọn", "elective", "optional"]) assert.equal(requirementKind(v), "elective");
  assert.equal(requirementKind(""), "unknown");
  assert.equal(requirementLabel("mandatory"), "Bắt buộc");
  assert.equal(requirementLabel("elective"), "Tự chọn");
  assert.equal(requirementLabel("Đồ án"), "Đồ án");
  assert.equal(requirementLabel(null), "Chưa rõ");
});

test("missing hours are shown as missing, never filled in", () => {
  assert.equal(formatCourseHours(null, null), "—");
  assert.equal(formatCourseHours(null, 30), "— / 30h");
  assert.equal(formatCourseHours(45, 0), "45h / 0h");
});
