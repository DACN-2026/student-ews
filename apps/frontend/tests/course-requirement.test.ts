import assert from "node:assert/strict";
import test from "node:test";
import { formatCourseHours, requirementKind, requirementLabel } from "../lib/course-requirement";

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
