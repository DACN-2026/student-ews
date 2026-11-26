// The run dialog offers only groups that exist (design of 27/11/2026).
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { hasInvalidUuidSegment, requiredPermission } from "../proxy";
import { GraduationEvaluationsService } from "../lib/services/graduation-evaluations";
import { TrainingProgressService } from "../lib/services/training-progress";
import { evaluableScopes } from "../lib/sync/recalculate";
import { prisma } from "../lib/prisma";

function mock(context: TestContext, target: object, key: string, replacement: (...args: never[]) => unknown) {
  const record = target as Record<string, unknown>, original = record[key];
  record[key] = replacement;
  context.after(() => { record[key] = original; });
}

const student = (sClassStudentId: string, sStudyProgramId: string) => ({ sClassStudentId, sStudyProgramId });
function school(context: TestContext, students: ReturnType<typeof student>[]) {
  mock(context, prisma.academicTerm, "findFirst", async () => ({ id: "t", academicYearId: "y", sTermOrder: 1 }));
  mock(context, prisma.academicYear, "findFirst", async () => ({ id: "y", sYearCode: "2026-2027" }));
  mock(context, prisma.student, "findMany", async () => students);
  mock(context, prisma.class, "findMany", async () => [{ classId: "46A", cohortId: "k46" }, { classId: "46B", cohortId: "k46" }, { classId: "48A", cohortId: "k48" }]);
  mock(context, prisma.cohort, "findMany", async () => [{ id: "k48", sCohortCode: "K48" }, { id: "k46", sCohortCode: "K46" }]);
  mock(context, prisma.trainingProgram, "findMany", async () => [
    { id: "pm", sProgramCode: "CQ22CT-PM", sProgramName: "CQ22CT-PM" }, { id: "chung", sProgramCode: "CQ24CT", sProgramName: "CQ24CT" }, { id: "k48pm", sProgramCode: "CQ24CT-PM", sProgramName: "K48 PM" }]);
}

test("groups are the cohort and program pairs that have monitored students", async context => {
  school(context, [student("46A", "CQ22CT-PM"), student("46B", "CQ22CT-PM"), student("48A", "CQ24CT"), student("unknown", "CQ24CT"), student("48A", "NO-SUCH-PROGRAM")]);
  const groups = await GraduationEvaluationsService.listGroups("t");
  assert.deepEqual(groups.map(group => [group.cohortCode, group.programCode, group.trainingProgramId, group.cohortId, group.studentCount]),
    [["K46", "CQ22CT-PM", "pm", "k46", 2], ["K48", "CQ24CT", "chung", "k48", 1]]);
});

test("an unknown term has no groups", async context => {
  mock(context, prisma.academicTerm, "findFirst", async () => null);
  assert.deepEqual(await GraduationEvaluationsService.listGroups("missing"), []);
});

test("the group list is a named path that needs the right to evaluate", () => {
  assert.equal(hasInvalidUuidSegment("/api/v1/graduation-evaluations/groups"), false);
  assert.equal(hasInvalidUuidSegment("/api/v1/graduation-evaluations/not-an-id"), true);
  assert.equal(requiredPermission("/api/v1/graduation-evaluations/groups", "GET"), "graduation.evaluate");
});

test("a group without students cannot be run", async context => {
  mock(context, TrainingProgressService, "previewCompletionRun", async () => ({ valid: true, canRun: true, plans: [], blockers: [], warnings: [],
    scope: { cohortCode: "K46", programCode: "CQ24CT-PM", assessmentAcademicYear: "2026-2027", assessmentTermCode: "HK01" }, summary: { coverageValid: false, studentCount: 0 } }));
  mock(context, prisma.trainingProgram, "findUnique", async () => ({ id: "k48pm", sProgramCode: "CQ24CT-PM" }));
  mock(context, prisma.class, "findMany", async () => [{ classId: "46A" }]);
  mock(context, prisma.cohort, "findUnique", async () => ({ id: "k46", sCohortCode: "K46" }));
  mock(context, prisma.student, "findMany", async () => []);
  mock(context, prisma.academicTerm, "findUnique", async () => ({ id: "t", academicYearId: "y", sTermCode: "HK01", sTermOrder: 1, isCurrent: true, sIsSummer: false, endDate: null }));
  mock(context, prisma.academicTerm, "findMany", async () => [{ id: "t", academicYearId: "y", sTermCode: "HK01", sTermOrder: 1, isCurrent: true, sIsSummer: false }]);
  mock(context, prisma.academicYear, "findMany", async () => [{ id: "y", sYearCode: "2026-2027" }]);
  mock(context, prisma.graduationRule, "findMany", async () => []);
  mock(context, prisma.trainingProgramCourse, "findMany", async () => []);
  mock(context, prisma.trainingProgram, "findMany", async () => []);
  mock(context, prisma.trainingProgram, "findFirst", async () => null);
  mock(context, prisma.course, "findMany", async () => []);
  mock(context, prisma.trainingProgressPlan, "findMany", async () => []);
  const preview = await GraduationEvaluationsService.preview({ cohortId: "k46", trainingProgramId: "k48pm", assessmentAcademicTermId: "t" });
  assert.equal(preview.canRun, false);
  assert.deepEqual(preview.blockers.map(blocker => blocker.code), ["NO_STUDENTS"]);
});

test("recalculation skips saved runs of groups that no longer have students", () => {
  const scopes = [{ cohortId: "k46", trainingProgramId: "pm" }, { cohortId: "k46", trainingProgramId: "k48pm" }];
  assert.deepEqual(evaluableScopes(scopes, [{ cohortId: "k46", trainingProgramId: "pm" }]), [scopes[0]]);
});
