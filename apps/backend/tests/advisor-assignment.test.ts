import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { requiredPermission } from "../lib/auth/api-permissions";
import { planAdvisorChange } from "../lib/services/advisor-assignment-plan";

const row = (id: string, userId: string, academicTermId: string) => ({ id, userId, academicTermId });

test("choosing an advisor for a class with none adds the assignment", () => {
  assert.deepEqual(planAdvisorChange([], { userId: "gv1", academicTermId: "t2" }), { revokeIds: [], upsert: true });
});

test("choosing the same advisor for the same term changes nothing", () => {
  assert.deepEqual(planAdvisorChange([row("a", "gv1", "t2")], { userId: "gv1", academicTermId: "t2" }), { revokeIds: [], upsert: false });
});

test("a new advisor takes the class over: every other assignment in force is ended, so the old advisor stops seeing the class", () => {
  const active = [row("a", "gv1", "t1"), row("b", "gv1", "t2"), row("c", "gv3", "t0")];
  assert.deepEqual(planAdvisorChange(active, { userId: "gv2", academicTermId: "t2" }), { revokeIds: ["a", "b", "c"], upsert: true });
});

test("the same advisor in a newer term keeps the older assignments out of the way", () => {
  assert.deepEqual(planAdvisorChange([row("a", "gv1", "t1")], { userId: "gv1", academicTermId: "t2" }), { revokeIds: ["a"], upsert: true });
});

test("clearing the advisor ends every assignment and adds none", () => {
  assert.deepEqual(planAdvisorChange([row("a", "gv1", "t1"), row("b", "gv2", "t2")], { userId: null, academicTermId: "t2" }), { revokeIds: ["a", "b"], upsert: false });
});

test("assigning advisors from the warning screen needs the case-assign permission, which only the board and administrators hold", () => {
  for (const method of ["GET", "PUT"]) {
    assert.equal(requiredPermission("/api/v1/academic-warnings/advisor-assignments", method), "academic_warning.case.assign");
    assert.equal(requiredPermission("/api/v1/academic-warnings/advisor-assignments/3f6a2a52-7ad0-4a8f-8c1b-1c7f5f3a9a10", method), "academic_warning.case.assign");
  }
  const seed = fs.readFileSync("prisma/seed.ts", "utf8");
  const board = seed.slice(seed.indexOf("const facultyManagerCodes"), seed.indexOf("const advisorCodes"));
  const advisors = seed.slice(seed.indexOf("const advisorCodes"), seed.indexOf("await prisma.rolePermission.deleteMany"));
  assert.match(board, /academic_warning\.case\.assign/);
  assert.doesNotMatch(advisors, /academic_warning\.case\.assign/);
});

test("the routes check the permission before reading the request, and only an administrator or the board may change a class's advisor", () => {
  const list = fs.readFileSync("app/api/v1/academic-warnings/advisor-assignments/route.ts", "utf8");
  const one = fs.readFileSync("app/api/v1/academic-warnings/advisor-assignments/[classId]/route.ts", "utf8");
  for (const source of [list, one]) assert.match(source, /requirePermission\("academic_warning\.case\.assign"/);
  assert.match(one, /export (async function|const) PUT/);
  assert.match(fs.readFileSync("lib/services/advisor-assignment.ts", "utf8"), /actorHasRole\(actor, "admin"\)[^]*faculty_manager/);
});
