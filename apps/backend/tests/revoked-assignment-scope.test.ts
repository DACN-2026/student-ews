import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../lib/prisma";
import { studentScopeWhere, progressPlanScopeWhere, warningRunScopeWhere, completionRunScopeWhere, graduationEvaluationScopeWhere, scopedClassIds, runClassScopes } from "../lib/auth/data-scope";
import type { Actor } from "../lib/auth/types";

test("every advisor scope requires both active status and absent revocation timestamp", async context => {
  const assignmentFind = prisma.classAdvisorAssignment.findMany, classFind = prisma.class.findMany;
  let calls = 0;
  prisma.classAdvisorAssignment.findMany = (async ({ where }: { where: { status?: string; revokedAt?: unknown } }) => {
    calls++; assert.equal(where.status, "active"); assert.equal(where.revokedAt, null, "a stale active flag cannot override a recorded revocation"); return [];
  }) as unknown as typeof assignmentFind;
  prisma.class.findMany = (async () => []) as typeof classFind;
  context.after(() => { prisma.classAdvisorAssignment.findMany = assignmentFind; prisma.class.findMany = classFind; });
  const actor: Actor = { userId: "TEST-user", username: "TEST-user", fullName: "TEST", grants: [{ role: "class_advisor", scope: "assigned_classes", permission: "student.read" }] };
  assert.deepEqual(await studentScopeWhere(actor), { OR: [{ sClassStudentId: { in: [] } }] });
  for (const scope of [progressPlanScopeWhere, warningRunScopeWhere, completionRunScopeWhere, graduationEvaluationScopeWhere]) {
    assert.deepEqual(await scope(actor), { id: { in: [] } });
  }
  assert.deepEqual(await scopedClassIds(actor, "term", "cohort", "program"), []);
  assert.deepEqual((await runClassScopes(actor, [{ id: "run", academicTermId: "term", cohortId: "cohort", trainingProgramId: "program" }])).get("run"), []);
  assert.equal(calls, 7);
});
