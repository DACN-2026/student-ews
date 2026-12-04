import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { studySemesterLabel } from "../lib/study-semester";

test("a curriculum semester is named by its study year and term", () => {
  assert.deepEqual([1, 2, 6, 9].map(studySemesterLabel), ["Năm 1 - HK1", "Năm 1 - HK2", "Năm 3 - HK2", "Năm 5 - HK1"]);
});

const SCREENS = [
  "components/training-progress/StudentProgressDetail.tsx",
  "components/training-progress/StuckCoursesTab.tsx",
  "components/warnings/WarningVerification.tsx",
  "app/(dashboard)/academics/page.tsx",
  "app/(dashboard)/academics/training-programs/[id]/page.tsx",
];

test("no screen names a curriculum semester by its running number", () => {
  for (const file of SCREENS) {
    const source = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(source, /(HK|Học kỳ|học kỳ) ?\$?\{[^{}()]*([sS]emester|LastCompletedSem|\bno\b)[^{}()]*\}/, file);
    assert.ok(source.includes("studySemesterLabel("), file);
  }
});

// The groups above a term are often academic years ("2025-2026"), so the term's own heading has to say the study year.
test("each term of a program is headed by study year and term, and its table has no semester column", () => {
  const page = fs.readFileSync("app/(dashboard)/academics/training-programs/[id]/page.tsx", "utf8");
  assert.ok(page.includes("const term = studySemesterLabel(c.semesterNo);"));
  assert.doesNotMatch(page, />HK thứ</);
});
