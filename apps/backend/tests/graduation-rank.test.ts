import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { prisma } from "../lib/prisma";
import { GraduationEvaluationsService } from "../lib/services/graduation-evaluations";
import { listStudentsWithRank, studentWithRank } from "../lib/services/graduation-standing";
import { graduationExportTable, rankSentence } from "../lib/services/graduation-export";

function replace(context: TestContext, target: object, method: string, value: unknown) {
  const record = target as Record<string, unknown>, before = record[method];
  record[method] = value; context.after(() => { record[method] = before; });
}

// Made-up students: a retook 8 credits, b did not, c is not yet in year four, d has a low GPA.
const people = [
  { id: "a", studentId: "sa", classId: "C1", sProgramCode: "P", credits: 120, gpa: 3.3 },
  { id: "b", studentId: "sb", classId: "C1", sProgramCode: "P", credits: 120, gpa: 2.6 },
  { id: "c", studentId: "sc", classId: "C1", sProgramCode: "P", credits: 90, gpa: 3.8 },
  { id: "d", studentId: "sd", classId: "C2", sProgramCode: "P", credits: 120, gpa: 1.9 },
];
const attempt = (courseCode: string, termCode: string, isPassed: boolean) => ({ courseCode, courseName: "Môn thử", credits: 4,
  academicYear: "2025-2026", termCode, isPassed, specialCode: null, scoreStatus: "graded", notScore: false, letterGrade: isPassed ? "B" : "F" });
const snapshot = [attempt("AB1", "HK01", false), attempt("AB1", "HK02", true), attempt("AB2", "HK01", false), attempt("AB2", "HK02", true)];

function mock(context: TestContext, listed: string[]) {
  const asked: Array<Record<string, unknown>> = [];
  replace(context, GraduationEvaluationsService, "listStudents", async () => ({ items: listed.map(id => ({ id })), total: listed.length, page: 1, pageSize: 20 }));
  replace(context, prisma.graduationEvaluation, "findUnique", async () => ({ assessmentAcademicTermId: "t1",
    sourceSnapshot: { rules: [{ code: "TOTAL_CREDITS", requiredValue: "150" }] } }));
  replace(context, prisma.graduationEvaluationStudent, "findMany", async ({ where, select }: { where: Record<string, unknown>; select: Record<string, boolean> }) => {
    asked.push({ where, select });
    if (select.gradeSnapshot) return (where.id as { in: string[] }).in.map(id => ({ id, gradeSnapshot: id === "a" ? snapshot : [] }));
    const and = (where.AND as Array<Record<string, unknown>>)[1] as { classId?: unknown; id?: { in: string[] } };
    return people.filter(person => (and.classId === undefined || person.classId === and.classId) && (!and.id || and.id.in.includes(person.id)));
  });
  replace(context, prisma.academicTerm, "findMany", async () => [{ id: "t1", academicYearId: "y1", sTermOrder: 1, sIsSummer: false }]);
  replace(context, prisma.academicYear, "findMany", async () => [{ id: "y1", sYearCode: "2026-2027" }]);
  replace(context, prisma.studentTermSummary, "findMany", async () => [
    ...people.map(person => ({ studentId: person.studentId, sProgramCode: "P", academicTermId: "t1", cumulativeCredits: person.credits, cumulativeGpa4: person.gpa })),
    // A row of another programme must not move the student.
    { studentId: "sa", sProgramCode: "Q", academicTermId: "t1", cumulativeCredits: 10, cumulativeGpa4: 1 },
  ]);
  return asked;
}

test("listed students carry an expected rank, lowered for retaken credits", async context => {
  const asked = mock(context, ["a", "b", "c", "d"]);
  const result = await listStudentsWithRank("e", {}, 1, 20);
  const byId = (id: string) => result.items.find(item => item.id === id)!;
  assert.equal(result.showRank, true);
  assert.equal(result.total, 4);
  assert.deepEqual(byId("a").expectedRank, { rank: "Khá", reducedFrom: "Giỏi", retakenCredits: 8, programCredits: 150 });
  assert.equal(byId("b").expectedRank!.rank, "Khá");
  assert.equal(byId("c").expectedRank, null);
  assert.equal(byId("d").expectedRank, null);
  // Saved transcripts are read only where the 5% rule can matter.
  assert.deepEqual(asked.filter(query => (query.select as Record<string, boolean>).gradeSnapshot).map(query => query.where), [{ id: { in: ["a"] } }]);
});

test("the rank column follows the class on screen, not the status or search filter", async context => {
  mock(context, ["c"]);
  assert.equal((await listStudentsWithRank("e", { keyword: "c" }, 1, 20)).showRank, true);
});

test("a class without any fourth-year student shows no rank column", async context => {
  mock(context, ["c"]);
  replace(context, prisma.studentTermSummary, "findMany", async () => []);
  const result = await listStudentsWithRank("e", { classId: "C1" }, 1, 20);
  assert.equal(result.showRank, false);
  assert.equal(result.items[0].expectedRank, null);
});

test("a class outside the actor scope is not counted for the rank column", async context => {
  const asked = mock(context, []);
  await listStudentsWithRank("e", { classId: "C2" }, 1, 20, ["C1"]);
  assert.deepEqual((asked[0].where as { AND: unknown[] }).AND[1], { classId: { in: [] } });
});

test("the student detail carries the same expected rank", async context => {
  mock(context, []);
  const result = await studentWithRank("e", { student: { id: "a" }, finalStatus: "PENDING_GRADE" });
  assert.equal(result.student.expectedRank!.reducedFrom, "Giỏi");
  assert.equal(result.finalStatus, "PENDING_GRADE");
});

test("exports name the rank and why it was lowered", () => {
  const lowered = { rank: "Khá" as const, reducedFrom: "Giỏi" as const, retakenCredits: 8, programCredits: 150 };
  assert.equal(rankSentence(lowered), "Khá (hạ từ Giỏi: học lại 8 tín chỉ, quá 5% của 150)");
  assert.equal(rankSentence({ ...lowered, reducedFrom: null }), "Khá");
  assert.equal(rankSentence(null), "");
  const evaluation = { evaluationCode: "E", cohortCode: "K", programCode: "P", ruleVersion: 1, totalStudents: 1,
    expectedEligibleStudents: 0, pendingGradeStudents: 1, notEligibleStudents: 0 };
  const student = { sStudentId: "T1", sStudentName: "Thử", sClassName: "L", totalCredits: 120, cumulativeGpa4: 3.3,
    curriculumStatus: "PENDING", physicalEducationStatus: "PASSED", nationalDefenseStatus: "PASSED", finalStatus: "PENDING_GRADE", reasons: [], expectedRank: lowered };
  const table = graduationExportTable(evaluation, [student], { showRank: true });
  assert.equal(table.columns[5].header, "Hạng dự kiến");
  assert.equal(table.rows[0].rank, "Khá (hạ từ Giỏi: học lại 8 tín chỉ, quá 5% của 150)");
  assert.equal(graduationExportTable(evaluation, [student]).columns.some(column => column.key === "rank"), false);
});
