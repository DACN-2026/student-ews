// Display faults found by the role-by-role review of 26/11/2026 (S2, S3, S4).
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { classifyCumulativeGpa4, distributeAcademicBands } from "../lib/academic-bands";
import { buildGraduationForecast } from "../lib/services/graduation-forecast";
import { creditPendingReason, creditShortfallReason, electiveAlreadyExplained, reasonsWithoutSettledElectives } from "../lib/services/graduation-criteria";
import { TrainingProgramsService } from "../lib/services/training-programs";
import { prisma } from "../lib/prisma";

function mock(context: TestContext, target: object, key: string, replacement: (...args: never[]) => unknown) {
  const record = target as Record<string, unknown>, original = record[key];
  record[key] = replacement;
  context.after(() => { record[key] = original; });
}

// S2: Điều 3.3 and the K44 choice blocks.
const row = (courseCode: string, requirementType = "elective") => ({ courseId: courseCode, courseCode, courseName: courseCode, credits: 3, requirementType, semesterNo: 2 });
const result = (courseCode: string, isPassed: boolean) => ({ courseCode, credits: 3, isPassed, scoreStatus: "graded", notScore: false, letterGrade: isPassed ? "C" : "F" });
const forecastOf = (grades: ReturnType<typeof result>[]) => buildGraduationForecast({
  programCode: "CQ22CT-PM",
  courses: [row("20CT1101", "mandatory"), ...["20CT1103", "20CT1203", "20TN2102", "20TN1201", "20QT0001", "20QT0006"].map(code => row(code))],
  grades, requiredElectiveCredits: 46, requiredTotalCredits: 150, requiredCompulsoryCredits: 104,
});
const grades = [result("20CT1101", false), result("20CT1103", true), result("20CT1203", true), result("20TN2102", true), result("20TN1201", false), result("20QT0001", false), result("20QT0006", true)];

test("a failed elective needs no action once its block is complete", () => {
  const forecast = forecastOf(grades);
  // A6 has its 9 credits, A7 has 3 of 6; the compulsory failure always stays.
  assert.deepEqual(forecast.failedCourses.map(course => course.courseCode).sort(), ["20CT1101", "20QT0001"]);
  // The history still shows the failure.
  assert.equal(forecast.electiveCourses.find(course => course.courseCode === "20TN1201")?.state, "failed");
});

test("a failed elective stays listed while its block is short of credits", () => {
  const forecast = forecastOf(grades.filter(grade => grade.courseCode !== "20TN2102"));
  assert.deepEqual(forecast.failedCourses.map(course => course.courseCode).sort(), ["20CT1101", "20QT0001", "20TN1201"]);
});

test("saved reasons stop asking to retake an elective the forecast no longer lists", () => {
  const saved = [
    { code: "FAILED_COURSE", courseCode: "20CT1101", isMandatory: true, message: "a" },
    { code: "FAILED_COURSE", courseCode: "20TN1201", isMandatory: false, message: "b" },
    { code: "FAILED_COURSE", courseCode: "20QT0001", isMandatory: false, message: "c" },
    { code: "TOTAL_CREDITS", message: "d" },
  ];
  assert.deepEqual(reasonsWithoutSettledElectives(saved, forecastOf(grades).failedCourses).map(reason => reason.message), ["a", "c", "d"]);
});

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

// S10: three credit conditions printed the same sentence, and the elective one twice.
test("each missing-credit line names its kind of credit", () => {
  const lines = ["TOTAL_CREDITS", "COMPULSORY_CREDITS", "ELECTIVE_CREDITS"].map(code => creditShortfallReason(code, 3));
  assert.equal(new Set(lines).size, 3);
  assert.equal(lines[0], "Còn thiếu 3 tín chỉ tích lũy ngay cả khi đạt toàn bộ học phần đang chờ điểm.");
  assert.equal(creditPendingReason("COMPULSORY_CREDITS", 6), "Đang chờ điểm 6 tín chỉ bắt buộc.");
});

test("the elective condition is not repeated once an elective line explains it", () => {
  assert.equal(electiveAlreadyExplained("ELECTIVE_CREDITS", [{ code: "MISSING_ELECTIVE_CREDITS" }]), true);
  assert.equal(electiveAlreadyExplained("ELECTIVE_CREDITS", [{ code: "PENDING_ELECTIVE_CREDITS" }]), true);
  assert.equal(electiveAlreadyExplained("ELECTIVE_CREDITS", [{ code: "FAILED_COURSE" }]), false);
  assert.equal(electiveAlreadyExplained("TOTAL_CREDITS", [{ code: "MISSING_ELECTIVE_CREDITS" }]), false);
});
