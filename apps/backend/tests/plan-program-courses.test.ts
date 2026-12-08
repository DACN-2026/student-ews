import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../lib/prisma";
import { TrainingProgressService } from "../lib/services/training-progress";

function replace(t: object, key: string, value: unknown) {
  const record = t as Record<string, unknown>, old = record[key]; record[key] = value;
  return () => { record[key] = old; };
}

const course = (id: string, code: string) => ({ id, sCourseCode: code, sCourseName: `Tên ${code}`, deletedAt: null });
const COURSES = [course("c-own", "20CT1101"), course("c-other", "20QT1101"), course("c-thesis", "20CT4202D")];
type Written = { courseId: string };

/** One program that lists one course, and a draft plan holding the courses given. */
async function withPlan(held: string[], work: (written: { rows: Written[]; deleted: number; plans: number }) => Promise<void>) {
  const written = { rows: [] as Written[], deleted: 0, plans: 0 };
  const program = { id: "program", sProgramCode: "CQ23CT", deletedAt: null };
  const plan = { id: "plan", status: "draft", cohortId: "cohort", trainingProgramId: "program", academicTermId: "term",
    curriculumSemesterNo: 1, requiredElectiveCredits: 0, is_program_final: false };
  type Where = { id?: { in: string[] }; sCourseCode?: { in: string[] }; trainingProgramId?: string };
  const undo = [
    replace(prisma, "$transaction", async (run: (tx: typeof prisma) => unknown) => run(prisma)),
    replace(prisma, "$executeRaw", async () => 0),
    replace(prisma.academicTerm, "findUnique", async () => ({ id: "term", academicYearId: "year", sIsSummer: false })),
    replace(prisma.trainingProgram, "findUnique", async () => program),
    replace(prisma.trainingProgramCourse, "findMany", async ({ where }: { where: Where }) => where.trainingProgramId === "program"
      ? [{ trainingProgramId: "program", courseId: "c-own", sSemesterNo: 1, sCredits: 3, sRequirementType: "Bắt Buộc" }] : []),
    replace(prisma.course, "findMany", async ({ where }: { where: Where }) => COURSES.filter(item =>
      (!where.id || where.id.in.includes(item.id)) && (!where.sCourseCode || where.sCourseCode.in.includes(item.sCourseCode)))),
    replace(prisma.trainingProgressPlan, "findUnique", async () => plan),
    replace(prisma.trainingProgressPlan, "findFirst", async () => null),
    replace(prisma.trainingProgressPlan, "create", async () => { written.plans++; return plan; }),
    replace(prisma.trainingProgressPlan, "updateMany", async () => ({ count: 1 })),
    replace(prisma.trainingProgressPlanCourse, "findMany", async () => held.map(courseId => ({ courseId, sCourseCode: "", sCourseName: "",
      sCredits: 3, requirementType: "mandatory", choiceGroupCode: null, isRegistrationRequired: true }))),
    replace(prisma.trainingProgressPlanCourse, "createMany", async ({ data }: { data: Written[] }) => { written.rows.push(...data); return { count: data.length }; }),
    replace(prisma.trainingProgressPlanCourse, "deleteMany", async () => { written.deleted++; return { count: held.length }; }),
    replace(TrainingProgressService, "getPlanById", async () => ({ id: "plan" })),
  ];
  try { await work(written); } finally { undo.reverse().forEach(f => f()); }
}

const create = (...courseIds: string[]) => TrainingProgressService.createPlan({ cohortId: "cohort", trainingProgramId: "program",
  academicTermId: "term", curriculumSemesterNo: 1, courseIds: courseIds.map(courseId => ({ courseId })) });
const update = (...courseIds: string[]) => TrainingProgressService.updatePlan("plan", { courseIds: courseIds.map(courseId => ({ courseId })) });
const outsideProgram = { code: "PLAN_INVALID", status: 422, message: /không thuộc chương trình đào tạo.*20QT1101/ };

test("a new plan cannot hold a course its program does not list", async () => {
  await withPlan([], async written => {
    await assert.rejects(create("c-own", "c-other"), outsideProgram);
    assert.deepEqual(written.rows, []);
  });
});

test("a new plan takes the program's courses, including those the School's documents add", async () => {
  await withPlan([], async written => {
    // 20CT4202D has no stored row; the curriculum rules require it for this program.
    await create("c-own", "c-thesis");
    assert.deepEqual(written.rows.map(row => row.courseId), ["c-own", "c-thesis"]);
  });
});

test("a draft cannot gain a course its program does not list, and keeps what it had", async () => {
  await withPlan(["c-own"], async written => {
    await assert.rejects(update("c-own", "c-other"), outsideProgram);
    assert.equal(written.deleted, 0);
    assert.deepEqual(written.rows, []);
  });
});

test("a draft keeps a course it already holds after the program stops listing it", async () => {
  await withPlan(["c-other"], async written => {
    await update("c-own", "c-other");
    assert.deepEqual(written.rows.map(row => row.courseId), ["c-own", "c-other"]);
  });
});

test("a new version copies a plan holding a course the program no longer lists", async () => {
  await withPlan(["c-own", "c-other"], async written => {
    await TrainingProgressService.createPlanVersion("plan");
    assert.equal(written.plans, 1);
    assert.deepEqual(written.rows.map(row => row.courseId), ["c-own", "c-other"]);
  });
});
