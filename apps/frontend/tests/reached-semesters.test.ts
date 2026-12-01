import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { reachedSemesters } from "../lib/semester-progress-display";
import type { StudentProgressSemesterItem } from "../components/training-progress/types";

// Each semester lists its courses as the number of times the student has a record for each.
const curriculum = (attempts: number[][]) => attempts.map((courses, index) => ({
  semesterNo: index + 1,
  courses: courses.map((attemptCount, position) => ({ courseId: `${index + 1}-${position}`, attemptCount })),
})) as unknown as StudentProgressSemesterItem[];
const shown = (list: ReturnType<typeof reachedSemesters>) =>
  list.map((semester) => `${semester.semesterNo}${semester.ahead ? "+" : ""}:${semester.courses.length}`);

test("the curriculum stops at the semester the student is studying", () => {
  const semesters = curriculum([[1], [1], [0, 0], [0], [0]]);
  const result = reachedSemesters(semesters, { expectedSemesterNo: 3 });
  assert.deepEqual(shown(result), ["1:1", "2:1", "3:2"]);
});

test("a later semester keeps only the courses the student already has a record for", () => {
  const semesters = curriculum([[1], [1], [1], [0, 2, 0], [0]]);
  const result = reachedSemesters(semesters, { expectedSemesterNo: 3 });
  assert.deepEqual(shown(result), ["1:1", "2:1", "3:1", "4+:1"]);
  assert.equal(result[3].courses[0].courseId, "4-1");
});

test("an assessment that includes the term ends there, not at the following semester", () => {
  const semesters = curriculum([[1], [1], [1], [0]]);
  assert.deepEqual(shown(reachedSemesters(semesters, { expectedSemesterNo: 4 }, { boundary: "END_OF_TERM" })), ["1:1", "2:1", "3:1"]);
  assert.deepEqual(shown(reachedSemesters(semesters, { expectedSemesterNo: 3 }, { boundary: "BEFORE_TERM" })), ["1:1", "2:1", "3:1"]);
});

test("a student no longer followed ends at the last semester before the cut-off", () => {
  const semesters = curriculum([[1], [1], [0], [0]]);
  const result = reachedSemesters(semesters, { expectedSemesterNo: 3, latestCompletedSemester: 2 }, { historicalOnly: true });
  assert.deepEqual(shown(result), ["1:1", "2:1"]);
});

test("the progress detail shows only reached semesters and no plan for later ones", () => {
  const detail = readFileSync("components/training-progress/StudentProgressDetail.tsx", "utf8");
  assert.match(detail, /const semesters = reachedSemesters\(data\.semesters, scheduleProgress, \{ historicalOnly: student\.historicalOnly, boundary: data\.assessmentContext\?\.boundary \}\);/);
  assert.doesNotMatch(detail, /Kế hoạch kỳ sau|Kế hoạch tương lai/);
  assert.match(detail, /học phần đã học trước/);
  assert.match(detail, /đến học kỳ sinh viên đang học/);
});
