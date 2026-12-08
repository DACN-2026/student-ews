import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../lib/prisma";
import { loadPlanRows, loadProgramCurriculum } from "../lib/services/program-curriculum";

function replace(t: object, key: string, value: unknown) {
  const record = t as Record<string, unknown>, old = record[key]; record[key] = value;
  return () => { record[key] = old; };
}

const CODES = ["20CT1101", "20CT1201", "20TN1202", "TN1008D", "TC1002D", "TC1003D", "20CT3109D"];
const courses = CODES.map(code => ({ id: code, sCourseCode: code, sCourseName: `Tên ${code}`, deletedAt: null }));
const row = (trainingProgramId: string, courseId: string, sSemesterNo: number, sRequirementType = "Bắt Buộc") =>
  ({ trainingProgramId, courseId, sSemesterNo, academicTermId: `term-${sSemesterNo}`, sCredits: 3, sRequirementType });

// The School lists a specialization's common courses all in semester 1; the cohort's base program says when each is taught.
const STORED = [
  row("base", "20CT1101", 1), row("base", "20CT1201", 3), row("base", "20TN1202", 2), row("base", "TC1002D", 2, "Tự Chọn"),
  row("branch", "20CT1101", 1), row("branch", "20CT1201", 1), row("branch", "20TN1202", 1), row("branch", "TN1008D", 1),
  row("branch", "TC1002D", 1, "Tự Chọn"), row("branch", "TC1003D", 1, "Tự Chọn"), row("branch", "20CT3109D", 7),
];

async function planRows(planned?: Array<{ courseId: string; academicTermId: string }>) {
  const programs = [{ id: "base", sProgramCode: "CQ22CT", deletedAt: null }, { id: "branch", sProgramCode: "CQ22CT-PM", deletedAt: null }];
  type Where = { id?: string | { in: string[] }; sProgramCode?: string | { in: string[] }; trainingProgramId?: string | { in: string[] }; sCourseCode?: { in: string[] } };
  const match = (value: string, wanted?: string | { in: string[] }) => wanted === undefined || (typeof wanted === "string" ? value === wanted : wanted.in.includes(value));
  const programsWhere = (where: Where) => programs.filter(item => match(item.id, where.id) && match(item.sProgramCode, where.sProgramCode));
  const undo = [
    replace(prisma.trainingProgram, "findUnique", async ({ where }: { where: Where }) => programsWhere(where)[0] ?? null),
    replace(prisma.trainingProgram, "findFirst", async ({ where }: { where: Where }) => programsWhere(where)[0] ?? null),
    replace(prisma.trainingProgramCourse, "findMany", async ({ where }: { where: Where }) => STORED.filter(item => match(item.trainingProgramId, where.trainingProgramId))),
    replace(prisma.course, "findMany", async ({ where }: { where?: Where }) => courses.filter(item => match(item.id, where?.id) && match(item.sCourseCode, where?.sCourseCode))),
  ];
  try {
    return { rows: await loadPlanRows("branch", planned), curriculum: await loadProgramCurriculum("branch") };
  } finally { undo.reverse().forEach(f => f()); }
}
const placed = (rows: Array<{ courseId: string; sSemesterNo: number; academicTermId: string | null }>) =>
  rows.map(item => `${item.courseId} ${item.sSemesterNo} ${item.academicTermId}`).sort();

test("a specialization's plans put each course in the semester its curriculum is read in", async () => {
  const { rows, curriculum } = await planRows();
  assert.deepEqual(placed(rows), [
    "20CT1101 1 term-1", "20CT1201 3 term-3", "20CT3109D 7 term-7", "20TN1202 2 term-2",
    "TC1002D 2 term-2", "TC1003D 2 term-2",
  ]);
  // The coverage check of a completion run reads the curriculum, so the two must agree.
  for (const course of curriculum.filter(item => rows.some(planned => planned.courseId === item.courseId))) {
    assert.equal(rows.find(item => item.courseId === course.courseId)!.sSemesterNo, course.semesterNo, course.courseCode);
  }
});

test("a course a plan of another term already holds is not planned again", async () => {
  const { rows } = await planRows([
    { courseId: "20CT1101", academicTermId: "term-1" }, { courseId: "20CT1201", academicTermId: "term-1" },
  ]);
  assert.deepEqual(placed(rows).filter(item => item.startsWith("20CT1")), ["20CT1101 1 term-1"]);
});
