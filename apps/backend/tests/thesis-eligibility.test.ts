import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { prisma } from "../lib/prisma";
import type { Actor } from "../lib/auth/types";
import { isThesisCourseName, listThesisCandidates, thesisExportTable, thesisRegistration, type ThesisFilter } from "../lib/services/thesis-eligibility";

function replace(context: TestContext, target: object, method: string, value: unknown) {
  const record = target as Record<string, unknown>, before = record[method];
  record[method] = value; context.after(() => { record[method] = before; });
}

test("only the graduation project and thesis courses count", () => {
  assert.equal(isThesisCourseName("Đồ án tốt nghiệp (Thực hành)"), true);
  assert.equal(isThesisCourseName("Khoá luận tốt nghiệp"), true);
  assert.equal(isThesisCourseName("KHÓA LUẬN TỐT NGHIỆP".normalize("NFD")), true);
  assert.equal(isThesisCourseName("Đồ án chuyên ngành"), false);
  assert.equal(isThesisCourseName("Thực tập nghề nghiệp"), false);
  assert.equal(isThesisCourseName(null), false);
});

test("registration shows a pass first, otherwise the newest attempt", () => {
  const row = (termIndex: number, isPassed: boolean | null) => ({ termIndex, term: `kỳ ${termIndex}`, isPassed });
  assert.deepEqual(thesisRegistration([]), { state: "NONE", term: null });
  assert.deepEqual(thesisRegistration([row(5, null)]), { state: "REGISTERED", term: "kỳ 5" });
  assert.deepEqual(thesisRegistration([row(5, null), row(4, false)]), { state: "REGISTERED", term: "kỳ 5" });
  assert.deepEqual(thesisRegistration([row(4, false)]), { state: "FAILED", term: "kỳ 4" });
  assert.deepEqual(thesisRegistration([row(5, null), row(4, true)]), { state: "PASSED", term: "kỳ 4" });
  assert.deepEqual(thesisRegistration([row(4, false), row(4, null)]), { state: "REGISTERED", term: "kỳ 4" });
});

// Made-up students. Run r2 is newer than r1 and lists "s1" again.
const person = (studentId: string, code: string, classId: string, evaluationId = "r1") => ({ id: `${evaluationId}-${studentId}`, evaluationId,
  studentId, sStudentId: code, sStudentName: `Sinh viên ${code}`, sClassName: classId === "C1" ? "Lớp của cố vấn" : "Lớp khác", classId, sProgramCode: "P" });
const saved = [
  person("s1", "T1", "C1"), person("s2", "T2", "C1"), person("s3", "T3", "C2"), person("s4", "T4", "C2"), person("s5", "T5", "C1"),
  person("s1", "T1", "C1", "r2"),
];
const figures: Record<string, [number, number]> = { s1: [120, 3], s2: [110, 2], s3: [130, 2.4], s4: [106, 1.9], s5: [90, 3.9] };
const runs = [
  { id: "r2", assessmentAcademicTermId: "t1", cohortId: "k", trainingProgramId: "p2" },
  { id: "r1", assessmentAcademicTermId: "t1", cohortId: "k", trainingProgramId: "p1" },
];

function mock(context: TestContext, listed = runs) {
  replace(context, prisma.graduationEvaluation, "findMany", async () => listed);
  replace(context, prisma.graduationEvaluationStudent, "findMany", async ({ where }: { where: { OR: Array<{ evaluationId: string; classId?: { in: string[] } }> } }) =>
    saved.filter(row => where.OR.some(item => item.evaluationId === row.evaluationId && (!item.classId || item.classId.in.includes(row.classId)))));
  replace(context, prisma.academicTerm, "findMany", async () => [{ id: "t1", academicYearId: "y1", sTermCode: "HK01", sTermOrder: 1, sIsSummer: false }]);
  replace(context, prisma.academicYear, "findMany", async () => [{ id: "y1", sYearCode: "2026-2027" }]);
  replace(context, prisma.studentTermSummary, "findMany", async () => Object.entries(figures)
    .map(([studentId, [cumulativeCredits, cumulativeGpa4]]) => ({ studentId, sProgramCode: "P", academicTermId: "t1", cumulativeCredits, cumulativeGpa4 })));
  replace(context, prisma.studentCourseOffering, "findMany", async () => [
    { id: "o1", studentId: "s1", academicTermId: "t1", sCourseName: "Đồ án tốt nghiệp (Thực hành)" },
    { id: "o3", studentId: "s3", academicTermId: "t1", sCourseName: "Đồ án tốt nghiệp" },
    { id: "ox", studentId: "s2", academicTermId: "t1", sCourseName: "Đồ án chuyên ngành" },
  ]);
  // s1 awaits a grade (the blank pass mark must not read as failed); s3 did not pass.
  replace(context, prisma.studentCourseGrade, "findMany", async () => [
    { offeringId: "o1", isPass: false, notScore: true, scoreStatus: "pending", letterCode: null, specialCode: null, score10: null, score4: null, sourcePayload: { IsPass: "" } },
    { offeringId: "o3", isPass: false, notScore: false, scoreStatus: "graded", letterCode: "F", specialCode: null, score10: 2, score4: 0, sourcePayload: { IsPass: "0" } },
  ]);
  replace(context, prisma.lecturerProfile, "findUnique", async () => null);
  replace(context, prisma.classAdvisorAssignment, "findMany", async () => [{ classId: "C1", academicTermId: "t1" }]);
  replace(context, prisma.class, "findMany", async () => [{ id: "C1", cohortId: "k" }]);
}

const admin = { userId: "u", username: "u", fullName: "U", grants: [{ role: "admin", scope: "system", permission: "graduation.read" }] } as unknown as Actor;
const advisor = { userId: "v", username: "v", fullName: "V", grants: [{ role: "class_advisor", scope: "assigned_classes", permission: "graduation.read" }] } as unknown as Actor;
const list = (filters: { classId?: string; status?: ThesisFilter; keyword?: string } = {}, actor = admin) =>
  listThesisCandidates(actor, filters, 1, 20);

test("fourth-year students of the term's runs are listed once, with who still has to register", async context => {
  mock(context);
  const result = await list();
  assert.equal(result.hasRuns, true);
  assert.equal(result.termId, "t1");
  assert.equal(result.termLabel, "HK01 2026-2027");
  assert.deepEqual(result.counts, { all: 4, eligible: 3, unregistered: 2, notEligible: 1 });
  assert.equal(result.total, 4);
  assert.equal(new Set(result.items.map(item => item.studentId)).size, result.items.length);
  const byCode = (code: string) => result.items.find(item => item.studentCode === code)!;
  assert.deepEqual(byCode("T1").registration, { state: "REGISTERED", term: "HK01 2026-2027" });
  assert.deepEqual(byCode("T2").registration, { state: "NONE", term: null });
  assert.deepEqual(byCode("T3").registration, { state: "FAILED", term: "HK01 2026-2027" });
  assert.equal(byCode("T4").status, "LOW_GPA");
  assert.deepEqual(result.classes.map(item => [item.classId, item.count]).sort(), [["C1", 2], ["C2", 2]]);
});

test("filters narrow the rows but not the counts", async context => {
  mock(context);
  const all = await list();
  const waiting = await list({ status: "unregistered" });
  assert.deepEqual(waiting.items.map(item => item.studentCode).sort(), ["T2", "T3"]);
  assert.deepEqual(waiting.counts, all.counts);
  assert.equal((await list({ status: "not_eligible" })).total, 1);
  assert.equal((await list({ status: "eligible" })).total, 3);
  assert.equal((await list({ keyword: "t3" })).total, 1);
  const oneClass = await list({ classId: "C1" });
  assert.deepEqual(oneClass.counts, { all: 2, eligible: 2, unregistered: 1, notEligible: 0 });
  assert.equal(oneClass.classes.length, 2);
  assert.equal((await listThesisCandidates(admin, {}, 2, 3)).items.length, 1);
});

test("a class advisor never sees another class", async context => {
  mock(context);
  const own = await list({}, advisor);
  assert.equal(own.items.length, 2);
  assert.equal(own.items.every(item => item.className === "Lớp của cố vấn"), true);
  assert.equal((await list({ classId: "C2" }, advisor)).total, 0);
});

test("a term without a graduation run is reported as such", async context => {
  mock(context, []);
  const result = await listThesisCandidates(admin, { termId: "t1" }, 1, 20);
  assert.equal(result.hasRuns, false);
  assert.equal(result.termLabel, "HK01 2026-2027");
  assert.equal(result.total, 0);
});

test("the export names each condition and registration", async context => {
  mock(context);
  const result = await listThesisCandidates(admin, {}, 1, 10_000);
  const table = thesisExportTable(result.termLabel!, result.items, result.counts);
  assert.equal(table.title, "DANH SÁCH XÉT LÀM ĐỒ ÁN TỐT NGHIỆP");
  assert.equal(table.subtitle, "HK01 2026-2027 | Điều 12.3a Quy chế 600: năm thứ 4 theo tín chỉ tích lũy (từ 105 tín chỉ), GPA tích lũy từ 2,00");
  assert.deepEqual(table.columns.map(column => column.header), ["MSSV", "Họ tên", "Lớp", "TC tích lũy", "GPA hệ 4", "Đồ án", "Điều kiện"]);
  const row = (code: string) => table.rows.find(item => item.studentCode === code)!;
  assert.deepEqual([row("T1").registration, row("T1").status], ["Đã đăng ký HK01 2026-2027", "Đủ điều kiện"]);
  assert.deepEqual([row("T2").registration, row("T3").registration], ["Chưa đăng ký", "Chưa đạt (HK01 2026-2027)"]);
  assert.equal(row("T4").status, "GPA tích lũy dưới 2,00");
  assert.deepEqual(table.summary, [["Sinh viên năm thứ 4 theo tín chỉ tích lũy", 4],["Đủ điều kiện", 3], ["Đủ điều kiện, chưa đăng ký", 2], ["Chưa đủ", 1]]);
});
