import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../lib/prisma";
import { specialisationStartSemester } from "../lib/services/specialisation-start";

function mock(context: { after(callback: () => void): void }, target: object, name: string, value: unknown) {
  const original = (target as Record<string, unknown>)[name];
  Object.defineProperty(target, name, { value, configurable: true, writable: true });
  context.after(() => Object.defineProperty(target, name, { value: original, configurable: true, writable: true }));
}

test("a common programme with specialisations has no course list after its own last semester", async context => {
  const asked: unknown[] = [];
  mock(context, prisma.trainingProgram, "findFirst", async (query: { where: { sProgramCode: unknown } }) => { asked.push(query.where.sProgramCode); return { id: "pm" }; });
  mock(context, prisma.trainingProgramCourse, "aggregate", async () => ({ _max: { sSemesterNo: 5 } }));
  assert.equal(await specialisationStartSemester({ id: "base", sProgramCode: "CQ23CT" }), 6);
  assert.deepEqual(asked, [{ startsWith: "CQ23CT-" }]);
});

test("a specialisation, or a programme that never splits, is complete as it is", async context => {
  mock(context, prisma.trainingProgram, "findFirst", async () => null);
  assert.equal(await specialisationStartSemester({ id: "pm", sProgramCode: "CQ23CT-PM" }), null);
  assert.equal(await specialisationStartSemester({ id: "x", sProgramCode: "CQ20CT" }), null);
});
