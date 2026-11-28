import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { prisma } from "../lib/prisma";
import type { Actor } from "../lib/auth/types";
import { blockingExportTable, blockingRows, listBlocking } from "../lib/services/graduation-blocking";

function replace(context: TestContext, target: object, method: string, value: unknown) {
  const record = target as Record<string, unknown>, before = record[method];
  record[method] = value; context.after(() => { record[method] = before; });
}

// Made-up students.
const student = (id: string, reasons: object[], sProgramCode = "P") =>
  ({ studentId: id, sStudentId: id.toUpperCase(), sStudentName: `Sinh viên ${id}`, sClassName: "Lớp A", sProgramCode, reasons });
const course = (code: string, extra: object = {}) => ({ code, courseCode: "X1", courseName: "Học phần X1", semesterNo: 7, ...extra });

test("a compulsory course counts a student once, as waiting when a result is pending", () => {
  const rows = blockingRows([
    student("s1", [course("MISSING_REQUIRED_COURSE")]),
    student("s2", [course("FAILED_COURSE", { isMandatory: true })]),
    student("s3", [course("FAILED_COURSE", { isMandatory: true }), course("PENDING_REQUIRED_COURSE")]),
    student("s4", [course("FAILED_COURSE", { isMandatory: false })]),
    student("s5", [course("PENDING_REQUIRED_COURSE")]),
    student("s6", [course("PENDING_REQUIRED_COURSE", { courseCode: "X2", courseName: "Học phần X2" })]),
  ]);
  assert.deepEqual(rows.map(row => [row.code, row.notRegistered, row.waiting, row.students.length]), [["X1", 2, 2, 4], ["X2", 0, 1, 1]]);
  assert.deepEqual([rows[0].kind, rows[0].name, rows[0].semesterNo], ["course", "Học phần X1", 7]);
  assert.deepEqual(rows[0].students.map(item => [item.studentCode, item.waiting]), [["S1", false], ["S2", false], ["S3", true], ["S5", true]]);
});

test("elective shortfalls are one row per group and program, and the rule line is not counted again", () => {
  const rows = blockingRows([
    student("s1", [{ code: "MISSING_ELECTIVE_CREDITS", message: "Nhóm tự chọn B2:25 còn thiếu 3 tín chỉ." }, { code: "ELECTIVE_CREDITS", result: "FAIL" }]),
    student("s2", [{ code: "PENDING_ELECTIVE_CREDITS", message: "Nhóm tự chọn B2:25 đang chờ kết quả 3 tín chỉ." }]),
    student("s3", [{ code: "MISSING_ELECTIVE_CREDITS", message: "Còn thiếu 4 tín chỉ tự chọn theo CTĐT." }], "Q"),
    student("s4", [{ code: "ELECTIVE_CREDITS", result: "FAIL" }], "Q"),
  ]);
  assert.deepEqual(rows.map(row => [row.name, row.notRegistered, row.waiting]),
    [["Tín chỉ tự chọn theo CTĐT · Q", 2, 0], ["Nhóm tự chọn B2 · P", 1, 1]]);
});

test("a K44 elective group is named by its block, never by the saved group code", () => {
  const rows = blockingRows([
    student("s1", [{ code: "MISSING_ELECTIVE_CREDITS", message: "Nhóm tự chọn B2:25 còn thiếu 3 tín chỉ." }], "CQ22CT-PM"),
  ]);
  assert.deepEqual(rows.map(row => [row.name, row.key]), [["Tự chọn: Kiến thức chuyên ngành · CQ22CT-PM", "elective:CQ22CT-PM:B2:25"]]);
});

test("saved results without a reason list add nothing", () => {
  assert.deepEqual(blockingRows([student("s1", []), { ...student("s2", []), reasons: null }]), []);
});

// Run r2 is newer than r1 and lists "s1" again; r3 belongs to a cohort that is not in its final year.
const missing = (courseCode: string) => ({ code: "MISSING_REQUIRED_COURSE", courseCode, courseName: `Học phần ${courseCode}`, semesterNo: 9 });
const person = (studentId: string, classId: string, evaluationId: string, courseCode = "X1") => ({ evaluationId, studentId, classId,
  sStudentId: studentId.toUpperCase(), sStudentName: `Sinh viên ${studentId}`, sClassName: classId === "C1" ? "Lớp của cố vấn" : "Lớp khác",
  sProgramCode: "P", reasons: [missing(courseCode)] });
const saved = [
  person("s1", "C1", "r2"), person("s1", "C1", "r1", "OLD"), person("s2", "C1", "r1"), person("s3", "C2", "r1"),
  person("s4", "C2", "r2"), person("s5", "C1", "r3", "X9"),
];
const run = (id: string, cohortId: string) => ({ id, assessmentAcademicTermId: "t1", cohortId, trainingProgramId: `p-${id}` });
const allRuns = [run("r3", "k47"), run("r2", "k46"), run("r1", "k46")];

function mock(context: TestContext, listed = allRuns) {
  replace(context, prisma.graduationEvaluation, "findMany", async () => listed);
  replace(context, prisma.graduationEvaluationStudent, "findMany", async ({ where }: { where: { OR: Array<{ evaluationId: string; classId?: { in: string[] } }> } }) =>
    saved.filter(row => where.OR.some(item => item.evaluationId === row.evaluationId && (!item.classId || item.classId.in.includes(row.classId)))));
  replace(context, prisma.cohort, "findMany", async () => [{ id: "k46", sCohortCode: "K46" }, { id: "k47", sCohortCode: "K47" }]);
  replace(context, prisma.academicTerm, "findMany", async () => [{ id: "t1", academicYearId: "y1", sTermCode: "HK01", sTermOrder: 1, sIsSummer: false }]);
  replace(context, prisma.academicYear, "findMany", async () => [{ id: "y1", sYearCode: "2026-2027" }]);
  replace(context, prisma.lecturerProfile, "findUnique", async () => null);
  replace(context, prisma.classAdvisorAssignment, "findMany", async () => [{ classId: "C1", academicTermId: "t1" }]);
  replace(context, prisma.class, "findMany", async () => [{ id: "C1", cohortId: "k46" }]);
}

const admin = { userId: "u", username: "u", fullName: "U", grants: [{ role: "admin", scope: "system", permission: "graduation.read" }] } as unknown as Actor;
const advisor = { userId: "v", username: "v", fullName: "V", grants: [{ role: "class_advisor", scope: "assigned_classes", permission: "graduation.read" }] } as unknown as Actor;
const classCounts = (result: Awaited<ReturnType<typeof listBlocking>>) =>
  result.classes.map(item => `${item.classId} ${item.evaluationId} ${item.count}`).sort();

test("only the final cohort's newest results are counted", async context => {
  mock(context);
  const result = await listBlocking(admin, {});
  assert.deepEqual([result.termId, result.termLabel, result.hasRuns, result.hasFinalCohort, result.totalStudents],
    ["t1", "HK01 2026-2027", true, true, 4]);
  assert.deepEqual(result.rows.map(row => [row.code, row.notRegistered]), [["X1", 4]]);
  assert.deepEqual(classCounts(result), ["C1 r1 1", "C1 r2 1", "C2 r1 1", "C2 r2 1"]);
  const oneClass = await listBlocking(admin, { classId: "C2" });
  assert.equal(oneClass.totalStudents, 2);
  assert.equal(oneClass.classes.length, 4);
});

test("a class advisor sees only their class, even when asking for another", async context => {
  mock(context);
  const own = await listBlocking(advisor, {});
  assert.equal(own.totalStudents, 2);
  assert.equal(own.classes.every(item => item.classId === "C1"), true);
  const other = await listBlocking(advisor, { classId: "C2" });
  assert.equal(other.totalStudents, 0);
  assert.deepEqual(other.rows, []);
  assert.equal(other.classes.every(item => item.classId === "C1"), true);
});

test("a term whose runs hold no final cohort says so", async context => {
  mock(context, [run("r3", "k47")]);
  const result = await listBlocking(admin, { termId: "t1" });
  assert.deepEqual([result.hasRuns, result.hasFinalCohort, result.totalStudents], [true, false, 0]);
  assert.deepEqual(result.rows, []);
});

test("a term without a run is reported as such", async context => {
  mock(context, []);
  const result = await listBlocking(admin, { termId: "t1" });
  assert.deepEqual([result.hasRuns, result.hasFinalCohort, result.termLabel], [false, false, "HK01 2026-2027"]);
});

test("the export lists each requirement with its students", () => {
  const rows = blockingRows([
    student("s1", [course("MISSING_REQUIRED_COURSE")]),
    student("s2", [course("PENDING_REQUIRED_COURSE"), { code: "MISSING_ELECTIVE_CREDITS", message: "Nhóm tự chọn B3:6 còn thiếu 3 tín chỉ." }]),
  ]);
  const table = blockingExportTable("HK01 2026-2027", rows);
  assert.equal(table.sheetName, "Môn còn vướng");
  assert.deepEqual(table.columns.map(column => column.header), ["Mã HP", "Học phần / yêu cầu", "Học kỳ CTĐT", "MSSV", "Họ tên", "Lớp", "Tình trạng"]);
  assert.deepEqual(table.rows.map(row => [row.code, row.name, row.semester, row.studentCode, row.state]), [
    ["X1", "Học phần X1", 7, "S1", "Chưa đạt, chưa đăng ký lại"],
    ["X1", "Học phần X1", 7, "S2", "Đang học lại hoặc chờ điểm"],
    [null, "Nhóm tự chọn B3 · P", null, "S2", "Chưa đạt, chưa đăng ký lại"],
  ]);
  assert.deepEqual(table.summary, [["X1 Học phần X1", "1 chưa đạt, 1 đang chờ"], ["Nhóm tự chọn B3 · P", "1 chưa đạt, 0 đang chờ"]]);
});
