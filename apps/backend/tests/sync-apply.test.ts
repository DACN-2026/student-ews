import assert from "node:assert/strict";
import test from "node:test";
import { applySync } from "../lib/sync/apply";
import { loadExisting } from "../lib/sync/load-existing";
import { mapSource } from "../lib/sync/map-source";
import { planSync } from "../lib/sync/plan-sync";
import { sample } from "./fixtures/sync-sample";
import { memoryDb } from "./fixtures/memory-db";

async function sync(db: ReturnType<typeof memoryDb>, source = sample) {
  const plan = planSync(await loadExisting(db.client), mapSource(source));
  await applySync(db.client, plan, "run");
  return plan;
}

test("rows are written parents first and every change is kept in the history", async () => {
  const db = memoryDb();
  const plan = await sync(db);
  assert.ok(plan.changes.length > 0);
  assert.ok(db.order("createMany", "student") < db.order("createMany", "studentCourseOffering"));
  assert.ok(db.order("createMany", "studentCourseOffering") < db.order("createMany", "studentCourseGrade"));
  assert.equal(db.rows("syncChange").length, plan.changes.length);
  assert.equal(db.rows("studentCourseOffering")[0].gradeImportBatchId, db.rows("gradeImportBatch")[0].id);
  assert.deepEqual(db.rows("academicWarningPolicy").map(row => row.status).sort(), ["active", "draft"]);
});

test("a second plan over the applied result is empty", async () => {
  const db = memoryDb();
  await sync(db);
  const second = planSync(await loadExisting(db.client), mapSource(sample));
  assert.deepEqual(second.changes, []);
  assert.deepEqual([second.shrinking, second.emptiedClasses], [[], []]);
});

test("an updated student keeps its id, new attempts point at it and removals go children first", async () => {
  const db = memoryDb();
  await sync(db);
  const before = db.rows("student").find(row => row.sStudentId === "SV01")!;
  const next = structuredClone(sample);
  next.students[0].ClassStudentID = "ITK47B";
  next.gradeRows.push({ ...next.gradeRows[0], grade: { ...next.gradeRows[0].grade, CurriculumID: "20CT1101", StudyUnitID: "20CT1101-U" } });
  next.gradeRows = next.gradeRows.filter(row => row.studentId !== "SV02");
  next.decisions = [];
  db.log.length = 0;
  await sync(db, next);
  const student = db.rows("student").find(row => row.sStudentId === "SV01")!;
  assert.equal(student.id, before.id);
  assert.equal(student.sClassStudentId, "ITK47B");
  assert.equal(db.rows("studentCourseOffering").find(row => row.sCurriculumId === "20CT1101")!.studentId, before.id);
  assert.ok(db.order("deleteMany", "studentCourseGrade") < db.order("deleteMany", "studentCourseOffering"));
  assert.ok(db.rows("studentDecision")[0].deletedAt instanceof Date, "decisions are only marked deleted");
  assert.equal(db.rows("studentCourseOffering").some(row => row.sStudentId === "SV02"), false);
});

test("a decision that returns is revived with its manual verification", async () => {
  const db = memoryDb();
  await sync(db);
  const review = { effect: "ACADEMIC_WARNING" };
  const decision = db.rows("studentDecision")[0];
  decision.sourcePayload = { ...decision.sourcePayload as object, academicStandingReview: review };
  await sync(db, { ...sample, decisions: [] });
  await sync(db);
  const revived = db.rows("studentDecision")[0];
  assert.equal(revived.deletedAt, null);
  assert.deepEqual((revived.sourcePayload as Record<string, unknown>).academicStandingReview, review);
});

test("a colliding fee object id gets the next free number and stays stable", async () => {
  const db = memoryDb();
  const two = { ...sample, feePolicies: [sample.feePolicies[0], { ...sample.feePolicies[0], StudentID: "SV01" }] };
  await sync(db, two);
  assert.deepEqual(db.rows("studentFeePolicy").map(row => String(row.sFeeObjectId)).sort(), ["8932", "8933"]);
  assert.deepEqual(planSync(await loadExisting(db.client), mapSource(two)).changes, []);
});

test("a stale current year outside the source stops being current", async () => {
  const db = memoryDb();
  await sync(db);
  db.rows("academicYear").push({ id: "old", sYearCode: "2019-2020", status: "open", isCurrent: true, deletedAt: null });
  await sync(db);
  assert.equal(db.rows("academicYear").filter(row => row.isCurrent).length, 1);
});

test("any write failure rejects the transaction", async () => {
  const db = memoryDb();
  db.failOn("studentDecision");
  await assert.rejects(sync(db), /write failed/);
});

test("a hidden program with a training plan comes back once, and keeping it never asks for confirmation", async () => {
  const db = memoryDb();
  await sync(db);
  const program = (id: string, code: string) => ({ id, sProgramCode: code, sProgramName: code, deletedAt: new Date("2026-11-26") });
  db.rows("trainingProgram").push(program("planned", "CQ24CT-KHDL"), program("archived-only", "CQ24CT-OLD"));
  db.rows("trainingProgressPlan").push({ id: "p1", trainingProgramId: "planned", status: "draft" }, { id: "p2", trainingProgramId: "archived-only", status: "archived" });
  const plan = await sync(db);
  assert.deepEqual(plan.changes.map(c => [c.table, c.key, c.action]), [["trainingPrograms", "CQ24CT-KHDL", "revive"]]);
  assert.deepEqual(db.rows("trainingProgram").filter(row => ["planned", "archived-only"].includes(String(row.id))).map(row => Boolean(row.deletedAt)), [false, true]);
  const again = planSync(await loadExisting(db.client), mapSource(sample));
  assert.deepEqual([again.changes, again.shrinking], [[], []]);
});
