// Graduation evaluation was folded into training progress (decision of 03/12/2026).
// Rows already stored stay in the database; nothing reads or offers them any more.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test, { type TestContext } from "node:test";

import { requiredPermission } from "../lib/auth/api-permissions";
import { prisma } from "../lib/prisma";
import { RbacService } from "../lib/services/rbac";
import { recalculate, recalculationScope, type RecalculationSteps } from "../lib/sync/recalculate";

function mock(context: TestContext, target: object, key: string, replacement: (...args: never[]) => unknown) {
  const record = target as Record<string, unknown>, original = record[key];
  record[key] = replacement;
  context.after(() => { record[key] = original; });
}

test("there is no graduation API, and no server code reads graduation evaluations", () => {
  assert.equal(existsSync(new URL("../app/api/v1/graduation-evaluations", import.meta.url)), false);
  const stale: string[] = [];
  for (const root of ["app", "lib"]) {
    const base = new URL(`../${root}/`, import.meta.url);
    for (const file of readdirSync(base, { recursive: true, encoding: "utf8" }).filter(name => name.endsWith(".ts"))) {
      const path = file.replaceAll("\\", "/");
      if (/prisma\.graduationEvaluation|graduation-evaluations|GraduationEvaluationsService|graduation\.(read|export|evaluate)["']/.test(readFileSync(new URL(path, base), "utf8"))) stale.push(`${root}/${path}`);
    }
  }
  // The role screen names the retired prefix in order to hide it.
  assert.deepEqual(stale, []);
});

test("the academic context is opened by progress, student and warning access only", () => {
  assert.deepEqual(requiredPermission("/api/v1/academic-context", "GET"), ["progress.read", "student.read", "academic_warning.read"]);
});

test("an update recalculates departures, progress and warnings, and nothing when nothing changed", async () => {
  const done: string[] = [];
  const step = (name: string) => async () => { done.push(name); };
  const steps: RecalculationSteps = { departures: step("departures"), progress: step("progress"), warnings: step("warnings") };
  await recalculate({ terms: [], any: true }, null, steps);
  assert.deepEqual(done, ["departures", "progress", "warnings"]);
  assert.deepEqual(await recalculate(recalculationScope([]), null, steps), []);
  assert.equal(done.length, 3);
});

test("the retired graduation permissions are not offered or shown on roles", async context => {
  const permissions = [{ id: "p1", code: "progress.read", resource: "progress" }, { id: "p2", code: "graduation.read", resource: "graduation" }];
  mock(context, prisma.role, "findMany", async () => [{ id: "r", code: "ADVISOR", name: "Cố vấn", dataScope: "class", isSystem: true, isActive: true }]);
  mock(context, prisma.rolePermission, "findMany", async () => [{ roleId: "r", permissionId: "p1" }, { roleId: "r", permissionId: "p2" }]);
  mock(context, prisma.permission, "findMany", async () => permissions);
  assert.deepEqual((await RbacService.listRoles())[0].permissions, ["progress.read"]);
  assert.deepEqual((await RbacService.listPermissions()).map(item => item.code), ["progress.read"]);
});
