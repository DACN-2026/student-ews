import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { awaitsSpecialisation, listedSemesterCourses } from "../lib/semester-progress-display";

test("an untouched semester past the common part waits for a specialisation", () => {
  assert.equal(awaitsSpecialisation({ semesterNo: 6, courses: [{ attemptCount: 0 }] }, 6), true);
  assert.equal(awaitsSpecialisation({ semesterNo: 7, courses: [] }, 6), true);
  assert.equal(awaitsSpecialisation({ semesterNo: 5, courses: [{ attemptCount: 0 }] }, 6), false);
  assert.equal(awaitsSpecialisation({ semesterNo: 6, courses: [{ attemptCount: 1 }] }, 6), false);
  assert.equal(awaitsSpecialisation({ semesterNo: 7, courses: [] }, null), false);
});

test("the progress detail says so in the semester heading and in the empty table", () => {
  const source = readFileSync("components/training-progress/StudentProgressDetail.tsx", "utf8");
  assert.match(source, /awaitsSpecialisation\(sem, specialisationFrom\)/);
  assert.match(source, /Chưa phân chuyên ngành/);
  assert.match(source, /Chưa phân chuyên ngành, chưa có danh sách môn\./);
});

test("without a specialisation no course is listed past the common part, unless the student studied there", () => {
  const python = { attemptCount: 0, courseCode: "20CT3106D" };
  assert.deepEqual(listedSemesterCourses({ semesterNo: 6, courses: [python] }, 6), []);
  assert.deepEqual(listedSemesterCourses({ semesterNo: 5, courses: [python] }, 6), [python]);
  assert.deepEqual(listedSemesterCourses({ semesterNo: 6, courses: [{ ...python, attemptCount: 1 }] }, 6).length, 1);
  assert.deepEqual(listedSemesterCourses({ semesterNo: 6, courses: [python] }, null), [python]);
});

test("the semester table and its course count follow what is listed", () => {
  const source = readFileSync("components/training-progress/StudentProgressDetail.tsx", "utf8");
  assert.match(source, /const listed = listedSemesterCourses\(sem, specialisationFrom\)/);
  assert.match(source, /listed\.map\(/);
  assert.match(source, /\{listed\.length\} học phần/);
});
