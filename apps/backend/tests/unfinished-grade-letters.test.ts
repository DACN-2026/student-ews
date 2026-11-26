// Điều 13.5c, Quy chế 600: I (the exam was deferred) and X (marks are still
// incomplete) record that a course has no result yet. Neither is a failure.
import assert from "node:assert/strict";
import test from "node:test";
import { courseOutcome } from "../lib/academic-course-rules";
import { calculateAcademicDebt } from "../lib/services/academic-debt";
import { calculateAssessmentTermFailedCredits } from "../lib/services/academic-warning-capabilities";
import { buildGraduationForecast } from "../lib/services/graduation-forecast";
import { evaluateStudentTrainingProgress } from "../lib/services/student-training-progress";

const course = { courseId: "A", courseCode: "A", courseName: "Môn A", credits: 4, semesterNo: 1, requirementType: "mandatory" };
const student = { id: "s", studentCode: "S", fullName: "S", classCode: "C", cohortCode: "K49", programCode: "TEST" };
const timeline = { currentAcademicYear: "2025-2026", currentTermCode: "HK02", expectedYear: 1, expectedSemester: "HK2", expectedSemesterNo: 2 };
/** A row as the sync stores it when the School sends only the letter. */
const letterOnly = (letter: string, isPass = "") => ({ courseCode: "A", courseName: "Môn A", credits: 4, isPass: isPass !== "", notScore: false, scoreStatus: "special",
  specialCode: letter, letterCode: null, sourcePayload: { IsPass: isPass, NotScore: "0", DiemTK_Chu: letter }, academicYear: "2024-2025", termCode: "HK01" });
const failed = { ...letterOnly("F"), specialCode: null, letterCode: "F", score10: 2, scoreStatus: "graded" };

test("I and X without a pass are awaiting a result", () => {
  for (const letter of ["I", "X", " i "]) assert.equal(courseOutcome(letterOnly(letter)), "pending", letter);
  // The letter may also arrive beside a placeholder score.
  assert.equal(courseOutcome({ ...failed, letterCode: "I", score10: 0 }), "pending");
  assert.equal(courseOutcome({ letterGrade: "X", isPassed: false, notScore: false, scoreStatus: "graded" }), "pending");
});

test("the School's pass and other letters keep their meaning", () => {
  assert.equal(courseOutcome(letterOnly("I", "x")), "passed");
  assert.equal(courseOutcome(failed), "failed");
  assert.equal(courseOutcome(letterOnly("VT")), "failed");
});

test("an unfinished course is neither debt nor a settlement of an earlier failure", () => {
  const alone = calculateAcademicDebt([letterOnly("I")], [course], "TEST");
  assert.equal(alone.accumulatedDebtCredits, 0);
  assert.equal(alone.dataStatus, "COMPLETE");
  assert.equal(calculateAcademicDebt([failed, letterOnly("X")], [course], "TEST").accumulatedDebtCredits, 4);
});

test("progress and the graduation forecast show an unfinished course as waiting", () => {
  const progress = evaluateStudentTrainingProgress({ student, curriculum: [course], grades: [letterOnly("I")], timeline });
  assert.equal(progress.semesters.flatMap(semester => semester.courses)[0].status, "NO_SCORE");
  const forecast = buildGraduationForecast({ programCode: "TEST", courses: [course], grades: [letterOnly("X")], requiredElectiveCredits: 0 });
  assert.deepEqual(forecast.requiredCoursesBreakdown.noScore.map(item => item.courseCode), ["A"]);
  assert.deepEqual(forecast.requiredCoursesBreakdown.failed, []);
});

test("the term failed-credit ratio waits for an unfinished course instead of failing it", () => {
  const attempt = { offeringId: "o", academicTermId: "t", credits: 4, courseCode: "A", courseName: "Môn A", isPass: false, notScore: false };
  for (const marked of [
    { ...attempt, scoreStatus: "special", hasFinalGrade: false, specialCode: "I" },
    { ...attempt, scoreStatus: "graded", hasFinalGrade: true, specialCode: null, letterCode: "X" },
  ]) {
    const result = calculateAssessmentTermFailedCredits("t", [marked]);
    assert.equal(result.failedCredits, 0);
    assert.equal(result.dataStatus, "PARTIAL");
    assert.equal(result.failedCreditRatio, null);
  }
});
