import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { prisma } from "../lib/prisma";
import { GradesService } from "../lib/services/grades";
import { loadEquivalentCourseIds } from "../lib/services/course-equivalence";
import { TrainingProgressService } from "../lib/services/training-progress";
import { loadSourceCreditRecognitions } from "../lib/services/source-credit-recognition";
function mock(context: TestContext, target: object, key: string, replacement: (...args: never[]) => unknown) {
  const record = target as Record<string, unknown>, original = record[key];
  record[key] = replacement; context.after(() => { record[key] = original; });
}

test("grade history includes its own ungraded attempts and does not depend on other students' grades", async context => {
  mock(context, prisma.student, "findFirst", async () => ({ id: "s" }));
  mock(context, prisma.studentCourseOffering, "findMany", async () => [{ id: "o", sCurriculumId: "NEW", sCourseName: "Own pending course", academicYearId: "y", academicTermId: "t", sCredits: 3 }]);
  mock(context, prisma.studentCourseGrade, "findMany", async () => []);
  mock(context, prisma.academicYear, "findMany", async () => [{ id: "y", sYearCode: "2025-2026" }]);
  mock(context, prisma.academicTerm, "findMany", async () => [{ id: "t", academicYearId: "y", sTermCode: "HK01", sTermOrder: 1, sIsSummer: false }]);
  mock(context, prisma, "$queryRaw", async () => { throw new Error("Global course-grade lookup must not be used"); });
  const rows = await GradesService.list("s", { view: "attempts" });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].isPassed, null);
  assert.equal(rows[0].scoreStatus, "unknown");
  mock(context, prisma.studentCourseGrade, "findMany", async () => [{ offeringId: "o", sourcePayload: { IsPass: null, NotScore: "1" },
    isPass: false, notScore: true, scoreStatus: "pending" }]);
  const pending = (await GradesService.list("s", { view: "attempts" }))[0];
  assert.equal(pending.isPassed, null);
  assert.equal(pending.scoreStatus, "pending");
  assert.equal(pending.notScore, true);
});

test("course IDs only expand verified aliases, never arbitrary D suffixes with matching names", async context => {
  mock(context, prisma.course, "findMany", async () => [
    { id: "a", sCourseCode: "20CT4105", sCourseName: "Same name" },
    { id: "b", sCourseCode: "20CT4105D", sCourseName: "Same name" },
    { id: "c", sCourseCode: "TN1008D", sCourseName: "Toán rời rạc" },
    { id: "d", sCourseCode: "20TN1202", sCourseName: "Toán rời rạc" },
  ]);
  const aliases = await loadEquivalentCourseIds("CQ23CT-PM");
  assert.deepEqual(aliases.get("a"), ["a"]);
  assert.deepEqual(aliases.get("c"), ["c", "d"]);
});

test("maintenance review cannot bypass missing cohort or other blockers, and ordinary calculations still reject unconfirmed mappings", async context => {
  let code = "COHORT_NOT_FOUND";
  mock(context, TrainingProgressService, "previewCompletionRun", async () => ({ canRun: false, blockers: [{ code, message: "blocked" }] }));
  mock(context, prisma, "$queryRaw", async () => { throw new Error("review-recording-stage"); });
  const input = { cohortId: "c", trainingProgramId: "p", assessmentAcademicTermId: "t" };
  await assert.rejects(TrainingProgressService.triggerCompletionRun({ ...input, recordConfigurationReview: true }), /blocked/);
  code = "PROGRAM_COVERAGE_INVALID";
  await assert.rejects(TrainingProgressService.triggerCompletionRun(input), /blocked/);
  await assert.rejects(TrainingProgressService.triggerCompletionRun({ ...input, recordConfigurationReview: true }), /review-recording-stage/);
});

test("undated M certificate passes in a current source view but is never invented in historical assessments", async context => {
  const payload = { StudyProgramID: "P", CurriculumID: "QP2101D", IsPass: "x", DiemChuyenMien: "M", YearStudy: "", TermID: "" };
  const before = JSON.stringify(payload);
  mock(context, prisma.unscopedGradeRecord, "findMany", async () => [{ id: "m", studentId: "s", sCourseCode: "QP2101D", sCourseName: "GDQP", sCredits: 3, sourcePayload: payload }]);
  mock(context, prisma.studentDecision, "findMany", async () => []);
  mock(context, prisma.academicTerm, "findMany", async () => []);
  mock(context, prisma.academicYear, "findMany", async () => []);
  const cutoff = { academicYear: "2026-2027", termCode: "HK01", termOrder: 1 };
  assert.equal((await loadSourceCreditRecognitions(["s"], "P", cutoff)).get("s")!.attempts.length, 0);
  const live = (await loadSourceCreditRecognitions(["s"], "P", cutoff, { includeUndatedConditional: true })).get("s")!.attempts[0];
  assert.equal(live.isPass, true);
  assert.equal(live.recognition.kind, "UNDATED_CERTIFICATE");
  assert.equal(live.academicYear, "");
  assert.equal(live.termCode, "");
  assert.equal((await loadSourceCreditRecognitions(["s"], "OTHER", cutoff, { includeUndatedConditional: true })).get("s")!.attempts.length, 0);
  assert.equal(JSON.stringify(payload), before);
});

test("cumulative profile metrics are selected for the current program and preserve a genuine zero", async context => {
  mock(context, prisma.student, "findFirst", async () => ({ id: "s", sStudyProgramId: "CURRENT" }));
  mock(context, prisma.studentTermSummary, "findMany", async () => []);
  mock(context, prisma.studentCumulativeSummary, "findFirst", async (query: { where: { sProgramCode: string } }) => {
    assert.equal(query.where.sProgramCode, "CURRENT");
    return { cumulativeGpa4: 0, cumulativeGpa10: 0, cumulativeCredits: 0, cumulativeRegisteredCredits: 3 };
  });
  mock(context, prisma.studentConductRecord, "findMany", async () => []);
  mock(context, prisma.unscopedGradeRecord, "findMany", async () => []);
  mock(context, prisma.academicTerm, "findMany", async () => []);
  mock(context, prisma.academicYear, "findMany", async () => []);
  assert.equal((await GradesService.summaries("s")).cumulative?.cumulativeGpa4, 0);
});
