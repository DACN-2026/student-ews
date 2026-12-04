// Display faults found by the role-by-role review of 26/11/2026 (S3, S4).
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { classifyCumulativeGpa4, distributeAcademicBands } from "../lib/academic-bands";
import { TrainingProgramsService } from "../lib/services/training-programs";
import { prisma } from "../lib/prisma";

function mock(context: TestContext, target: object, key: string, replacement: (...args: never[]) => unknown) {
  const record = target as Record<string, unknown>, original = record[key];
  record[key] = replacement;
  context.after(() => { record[key] = original; });
}

// S3: the catalog has no credits of its own.
test("the course catalog reports the credits and hours the records hold, never a default", async context => {
  const courses = [["1", "A"], ["2", "B"], ["3", "C"]].map(([id, sCourseCode]) => ({ id, sCourseCode, sCourseName: sCourseCode, createdAt: new Date(0), updatedAt: new Date(0) }));
  mock(context, prisma.course, "count", async () => courses.length);
  mock(context, prisma.course, "findMany", async () => courses);
  mock(context, prisma.trainingProgramCourse, "findMany", async () => [
    { courseId: "1", sCredits: 4, sTheoryHours: 30, sPracticeHours: 60 },
    { courseId: "1", sCredits: 4, sTheoryHours: 30, sPracticeHours: null },
  ]);
  mock(context, prisma.studentCourseOffering, "groupBy", async () => [
    { courseId: "1", sCredits: 5 }, { courseId: "2", sCredits: 3 }, { courseId: "2", sCredits: 2 },
  ]);
  const { items } = await TrainingProgramsService.listCourses();
  const shown = items.map(({ courseCode, creditValues, theoryHours, practiceHours }) => ({ courseCode, creditValues, theoryHours, practiceHours }));
  assert.deepEqual(shown, [
    // The curriculum wins over a differing registration; a missing value does not contradict a recorded one.
    { courseCode: "A", creditValues: [4], theoryHours: 30, practiceHours: 60 },
    { courseCode: "B", creditValues: [2, 3], theoryHours: null, practiceHours: null },
    { courseCode: "C", creditValues: [], theoryHours: null, practiceHours: null },
  ]);
});

// S4: Điều 15.6 of QĐ 600.
test("cumulative GPA below 1.00 is Kém, not Yếu", () => {
  assert.deepEqual([0, 0.99, 1, 1.99, 2, 2.49, 2.5, 3.19, 3.2, 3.59, 3.6, 4].map(classifyCumulativeGpa4),
    ["Kém", "Kém", "Yếu", "Yếu", "Trung bình", "Trung bình", "Khá", "Khá", "Giỏi", "Giỏi", "Xuất sắc", "Xuất sắc"]);
});

test("the distribution lists every band from the highest down", () => {
  assert.deepEqual(distributeAcademicBands([0.5, 1.5, 1.6, 3.7]), [
    { name: "Xuất sắc", count: 1, rate: 25 }, { name: "Giỏi", count: 0, rate: 0 }, { name: "Khá", count: 0, rate: 0 },
    { name: "Trung bình", count: 0, rate: 0 }, { name: "Yếu", count: 2, rate: 50 }, { name: "Kém", count: 1, rate: 25 },
  ]);
  assert.deepEqual(distributeAcademicBands([]), []);
});

test("a decision carries the signer and term the source recorded", async context => {
  const { DecisionsService } = await import("../lib/services/decisions");
  const decision = { id: "d1", studentId: "s1", decisionTypeId: 1, sDecisionNumber: "1", sDecisionName: "Quyết định", sSignDate: null,
    sReason: "", sFullText: "Nội dung", sYearStudy: "2023-2024", sTermId: "HK01", sSignStaff: "Người ký thử", isAcademicWarning: false, createdAt: new Date(0) };
  mock(context, prisma.student, "findFirst", async () => ({ id: "s1" }));
  mock(context, prisma.studentDecision, "findMany", async () => [decision]);
  mock(context, prisma.studentDecision, "findUnique", async () => decision);
  mock(context, prisma.decisionType, "findMany", async () => []);
  mock(context, prisma.decisionType, "findUnique", async () => null);
  assert.equal((await DecisionsService.list("s1"))[0].signStaff, "Người ký thử");
  assert.equal((await DecisionsService.getById("d1"))?.signStaff, "Người ký thử");
});
