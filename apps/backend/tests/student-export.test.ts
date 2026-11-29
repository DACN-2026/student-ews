import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../lib/prisma";
import { ReportsService } from "../lib/services/reports";
import { StudentsService } from "../lib/services/students";

const base = { sClassStudentId: "ITK46A", sStudyProgramId: "7480201", sGender: "Nữ", sBirthPlace: "Nơi sinh", sPermanentResidence: "Địa chỉ",
  sIsInClass: true, leftClassEffectiveAt: null, studySuspensions: [] as unknown[], sBirthDate: new Date("2004-03-05T00:00:00.000Z") };
const students = [
  { ...base, id: "a", sStudentId: "SV01", sFullName: "Sinh viên Một" },
  { ...base, id: "b", sStudentId: "SV02", sFullName: "Sinh viên Hai", sBirthDate: null },
  { ...base, id: "c", sStudentId: "SV03", sFullName: "Sinh viên Ba", sIsInClass: false },
];

function fakeData(context: { after(callback: () => void): void }) {
  const asked: string[][] = [];
  const cleanup: Array<() => void> = [];
  const mock = (target: object, key: string, value: unknown) => { const record = target as Record<string, unknown>, old = record[key]; record[key] = value; cleanup.push(() => { record[key] = old; }); };
  context.after(() => cleanup.reverse().forEach(restore => restore()));
  mock(prisma.student, "findMany", async () => students);
  mock(prisma.class, "findMany", async () => [{ id: "class", classId: "ITK46A", className: "ITK46A", cohortId: null }]);
  mock(prisma.classAdvisorAssignment, "findMany", async () => [{ classId: "class", userId: "advisor" }]);
  mock(prisma.user, "findMany", async () => [{ id: "advisor", fullName: "Cố vấn A" }]);
  mock(ReportsService, "latestAssessedTerm", async () => ({ id: "term", label: "HK02 2025-2026" }));
  mock(prisma, "$queryRaw", async () => students.map(({ id }) => ({ id })));
  mock(ReportsService, "academicWarningStudents", async (filter: { academicTermId?: string }, where: { id: { in: string[] } }) => {
    assert.equal(filter.academicTermId, "term", "Every page reads the same assessed term");
    asked.push(where.id.in);
    return { items: [{ studentId: "a", presentationState: "HIGH_RISK", cumulativeGpa4: 1.5, debtCredits: 0 },
      { studentId: "c", presentationState: "MONITORING", cumulativeGpa4: 2, debtCredits: 4 }] };
  });
  return asked;
}

test("the student list exports as a readable sheet without addresses", async context => {
  const asked = fakeData(context);
  const table = await StudentsService.exportTable({}, {}, true);
  assert.deepEqual(table.columns.map(column => column.header),
    ["Mã sinh viên", "Họ và tên", "Ngày sinh", "Giới tính", "Lớp", "Cố vấn", "Chương trình đào tạo", "Trạng thái",
      "Mức cảnh báo (HK02 2025-2026)", "GPA tích lũy (HK02 2025-2026)", "Tín chỉ nợ (HK02 2025-2026)"]);
  assert.deepEqual(table.rows.map(row => table.columns.map(column => row[column.key])), [
    ["SV01", "Sinh viên Một", "05/03/2004", "Nữ", "ITK46A", "Cố vấn A", "7480201", "Trong lớp", "Nguy cơ cao", 1.5, 0],
    ["SV02", "Sinh viên Hai", "", "Nữ", "ITK46A", "Cố vấn A", "7480201", "Trong lớp", "Chưa đủ dữ liệu", "—", "—"],
    ["SV03", "Sinh viên Ba", "05/03/2004", "Nữ", "ITK46A", "Cố vấn A", "7480201", "Đã rời lớp", "Đã ngừng theo dõi", "—", "—"],
  ]);
  assert.equal(table.subtitle?.startsWith("3 sinh viên"), true);
  assert.deepEqual(asked, [["a", "b", "c"]]);
});

test("without the warning permission the sheet has no warning column and reads no warning", async context => {
  const asked = fakeData(context);
  const table = await StudentsService.exportTable({}, {}, false);
  assert.equal(table.columns.some(column => /Mức cảnh báo|GPA|Tín chỉ nợ/.test(column.header)), false);
  assert.equal(Object.keys(table.rows[0]).includes("warningLevel"), false);
  assert.deepEqual(asked, []);
});
