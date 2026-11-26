// Điều 16.2a, Quy chế 600: a result the School recognised may carry the same
// number of credits as the curriculum course it settles, or more, never fewer.
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { passedProgramCourseCodes } from "../lib/course-recognition";
import { calculateAcademicDebt } from "../lib/services/academic-debt";
import { buildGraduationForecast } from "../lib/services/graduation-forecast";
import { evaluateStudentTrainingProgress } from "../lib/services/student-training-progress";
import { evaluateCompletionPlan, loadPassingEvidence } from "../lib/services/training-progress";
import { prisma } from "../lib/prisma";

function mock(context: TestContext, target: object, key: string, replacement: (...args: never[]) => unknown) {
  const record = target as Record<string, unknown>, original = record[key];
  record[key] = replacement;
  context.after(() => { record[key] = original; });
}

const course = { courseId: "A", courseCode: "A", courseName: "Môn A", credits: 4, semesterNo: 1, requirementType: "mandatory" };
const recognised = (credits: number) => ({ courseCode: "A", courseName: "Môn A", credits, isPass: true, isRecognized: true, scoreStatus: "graded", notScore: false,
  academicYear: "2024-2025", termCode: "HK01" });
const registered = (credits: number) => ({ ...recognised(credits), isRecognized: false });
const failed = { courseCode: "A", courseName: "Môn A", credits: 4, isPass: false, scoreStatus: "graded", notScore: false, letterCode: "F" };
const student = { id: "s", studentCode: "S", fullName: "S", classCode: "C", cohortCode: "K49", programCode: "TEST" };
const timeline = { currentAcademicYear: "2025-2026", currentTermCode: "HK02", expectedYear: 1, expectedSemester: "HK2", expectedSemesterNo: 2 };

test("a recognised result with the same or more credits settles the course", () => {
  assert.deepEqual([...passedProgramCourseCodes([recognised(4)], [course], "TEST")], ["A"]);
  assert.deepEqual([...passedProgramCourseCodes([recognised(5)], [course], "TEST")], ["A"]);
  assert.deepEqual([...passedProgramCourseCodes([recognised(3)], [course], "TEST")], []);
});

test("an ordinary registration still needs exactly the curriculum credits", () => {
  assert.deepEqual([...passedProgramCourseCodes([registered(5)], [course], "TEST")], []);
  const progress = evaluateStudentTrainingProgress({ student, curriculum: [course], grades: [registered(5)], timeline });
  assert.equal(progress.summary.completedCredits, 0);
  assert.deepEqual(progress.reconciliation?.issues.map(issue => issue.code), ["COURSE_CREDIT_MAPPING_REVIEW"]);
});

test("progress credits a larger recognised result at the curriculum course's credits", () => {
  const progress = evaluateStudentTrainingProgress({ student, curriculum: [course], grades: [recognised(5)], timeline });
  assert.equal(progress.summary.completedCredits, 4);
  assert.deepEqual(progress.reconciliation?.issues, []);
  const fewer = evaluateStudentTrainingProgress({ student, curriculum: [course], grades: [recognised(3)], timeline });
  assert.equal(fewer.summary.completedCredits, 0);
});

test("a larger recognised result clears the debt of an earlier failure", () => {
  const debt = calculateAcademicDebt([failed, recognised(5)], [course], "TEST");
  assert.equal(debt.accumulatedDebtCredits, 0);
  assert.equal(debt.dataStatus, "COMPLETE");
});

test("a recognised result with fewer credits leaves the debt and asks for review", () => {
  const debt = calculateAcademicDebt([failed, recognised(3)], [course], "TEST");
  assert.equal(debt.accumulatedDebtCredits, 4);
  assert.equal(debt.dataStatus, "PARTIAL");
});

test("the graduation forecast counts a larger recognised result once", () => {
  const forecast = buildGraduationForecast({ programCode: "TEST", courses: [course], grades: [recognised(5)], requiredElectiveCredits: 0 });
  assert.deepEqual(forecast.requiredCoursesBreakdown.completed.map(item => [item.courseCode, item.credits]), [["A", 4]]);
  assert.deepEqual(forecast.reconciliation.issues, []);
  const fewer = buildGraduationForecast({ programCode: "TEST", courses: [course], grades: [recognised(3)], requiredElectiveCredits: 0 });
  assert.deepEqual(fewer.requiredCoursesBreakdown.completed, []);
});

/** The completion run reads recognised records straight from the database. */
async function completionFor(context: TestContext, recordCredits: number[]) {
  mock(context, prisma, "$queryRaw", async () => []);
  mock(context, prisma.course, "findMany", async () => [{ id: "A", sCourseCode: "A", sCourseName: "Môn A" }]);
  mock(context, prisma.unscopedGradeRecord, "findMany", async () => recordCredits.map((credits, index) => ({ id: `r${index}`, studentId: "s", sCourseCode: "A", sCourseName: "Môn A", sCredits: credits,
    sourcePayload: { IsPass: "x", DiemChuyenMien: "R", StudyProgramID: "TEST" } })));
  mock(context, prisma.studentDecision, "findMany", async () => [{ id: "d", studentId: "s", academicTermId: "t", sDecisionName: "Tiếp nhận Chuyển trường", sFullText: "Chuyển trường đến", sDecisionNumber: "1/QĐ", sSignDate: new Date("2024-08-20") }]);
  mock(context, prisma.academicTerm, "findMany", async () => [{ id: "t", academicYearId: "y", sTermCode: "HK01", sTermOrder: 1 }]);
  mock(context, prisma.academicYear, "findMany", async () => [{ id: "y", sYearCode: "2024-2025" }]);
  const evidence = await loadPassingEvidence(["s"], "TEST", "2025-2026", 2);
  const plan = { id: "p", version: 1, academicTermId: "t", academicYearCode: "2024-2025", termOrder: 1, termCode: "HK01", curriculumSemesterNo: 1, requiredElective: 0,
    status: "locked", isCurrent: true, isProgramFinal: false,
    courses: [{ ...course, choiceGroupCode: null, isRegistrationRequired: false }] };
  return evaluateCompletionPlan(plan, evidence.get("s") ?? new Map(), true);
}

test("a completion run counts a larger recognised result", async context => {
  assert.equal((await completionFor(context, [5])).missingMandatoryCourses, 0);
});

test("a completion run ignores a recognised result with fewer credits", async context => {
  assert.equal((await completionFor(context, [3])).missingMandatoryCourses, 1);
});

test("a completion run uses the sufficient record when a course has several", async context => {
  assert.equal((await completionFor(context, [3, 4])).missingMandatoryCourses, 0);
});
