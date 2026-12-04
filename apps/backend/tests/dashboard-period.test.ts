import assert from "node:assert/strict";
import test from "node:test";
import { classesAdmittedAfter, excludeClasses, progressAssessmentFor, summerScope, termAnchor, warningStudentsMetric } from "../lib/services/dashboard-period";
import { DashboardService, mainTermGpaTrend } from "../lib/services/dashboard";
import { ReportsService } from "../lib/services/reports";
import { prisma } from "../lib/prisma";
import { loadProgressPeriod } from "../lib/services/progress-period";

const years = [{ id: "y25", sYearCode: "2024-2025" }];
const terms = [1, 2, 3].map(order => ({ id: `hk${order}`, academicYearId: "y25", sTermOrder: order, sTermCode: `HK0${order}`, sIsSummer: order === 3 }));

test("a summer term points at the preceding main term", () => {
  assert.equal(summerScope("hk2", terms, years), null);
  assert.deepEqual(summerScope("hk3", terms, years), { reason: "Xét theo kỳ chính HK02 2024-2025",
    anchor: { academicTermId: "hk2", academicYear: "2024-2025", termCode: "HK02", label: "HK02 2024-2025" } });
  assert.deepEqual(summerScope("hk3", [terms[2]], years), { reason: "Kỳ hè không xét cảnh báo", anchor: null });
});

test("E03: nobody evaluated is not zero warnings", () => {
  assert.deepEqual(warningStudentsMetric({ red: 0, yellow: 0, evaluated: 0, scoped: 622 }), { value: null, status: "unavailable", reason: "Chưa đánh giá" });
  assert.deepEqual(warningStudentsMetric({ red: 2, yellow: 3, evaluated: 600, scoped: 622 }),
    { value: 5, numerator: 5, denominator: 622, status: "available", evaluated: 600, unassessed: 22 });
  assert.equal(warningStudentsMetric({ red: 0, yellow: 0, evaluated: 10, scoped: 10 }).value, 0);
});

test("selecting a summer term never asks the warning report for that term", async context => {
  const cleanup: Array<() => void> = [];
  const mock = (target: object, key: string, value: unknown) => { const record = target as Record<string, unknown>, old = record[key]; record[key] = value; cleanup.push(() => { record[key] = old; }); };
  context.after(() => cleanup.reverse().forEach(restore => restore()));
  mock(prisma.academicTerm, "findFirst", async () => ({ ...terms[2] }));
  // The first read is the summer lookup; the next one is the first query after the warning report step.
  const stop = new Error("STOP_AFTER_WARNING_REPORT");
  let termReads = 0;
  mock(prisma.academicTerm, "findMany", async () => { if (++termReads > 1) throw stop; return terms; });
  mock(prisma.academicYear, "findFirst", async () => years[0]);
  mock(prisma.academicYear, "findMany", async () => years);
  mock(prisma.student, "findMany", async () => []);
  mock(prisma.class, "findMany", async () => []);
  mock(prisma.cohort, "findMany", async () => []);
  mock(ReportsService, "academicWarningStudents", async () => { throw new Error("REPORT_CALLED"); });
  await assert.rejects(DashboardService.getSummary({ academicTermId: "hk3" }), error => error === stop);
});

const cohorts = [{ id: "k46", sCohortName: "Khóa 46 (2022-2026)" }, { id: "k48", sCohortName: "Khóa 48 (2024-2028)" }];
const cohortClasses = [{ classId: "CTK46A", cohortId: "k46" }, { classId: "CTK48A", cohortId: "k48" }];

test("E09: a past year leaves out classes admitted later", () => {
  assert.deepEqual(classesAdmittedAfter(cohortClasses, cohorts, "2023-2024"), ["CTK48A"]);
  assert.deepEqual(classesAdmittedAfter(cohortClasses, cohorts, "2024-2025"), []);
  assert.deepEqual(classesAdmittedAfter(cohortClasses, [], "2023-2024"), []);
});

test("E09: the dashboard counts only students already admitted in the selected term", async context => {
  const cleanup: Array<() => void> = [];
  const mock = (target: object, key: string, value: unknown) => { const record = target as Record<string, unknown>, old = record[key]; record[key] = value; cleanup.push(() => { record[key] = old; }); };
  context.after(() => cleanup.reverse().forEach(restore => restore()));
  mock(prisma.academicTerm, "findFirst", async () => ({ ...terms[1] }));
  mock(prisma.academicYear, "findFirst", async () => ({ id: "y23", sYearCode: "2023-2024" }));
  mock(prisma.class, "findMany", async () => cohortClasses);
  mock(prisma.cohort, "findMany", async () => cohorts);
  const stop = new Error("STOP_AT_STUDENTS");
  let where: unknown;
  mock(prisma.student, "findMany", async (query: { where: unknown }) => { where = query.where; throw stop; });
  await assert.rejects(DashboardService.getSummary({ academicTermId: "hk2" }), error => error === stop);
  assert.ok(JSON.stringify(where).includes('{"OR":[{"sClassStudentId":null},{"sClassStudentId":{"notIn":["CTK48A"]}}]}'));
});

test("E08: without a period the dashboard reads the latest evaluated term as if it were selected", async context => {
  const cleanup: Array<() => void> = [];
  const mock = (target: object, key: string, value: unknown) => { const record = target as Record<string, unknown>, old = record[key]; record[key] = value; cleanup.push(() => { record[key] = old; }); };
  context.after(() => cleanup.reverse().forEach(restore => restore()));
  mock(prisma.academicTerm, "findFirst", async () => ({ ...terms[1] }));
  mock(prisma.academicYear, "findFirst", async () => years[0]);
  mock(prisma.class, "findMany", async () => []);
  mock(prisma.cohort, "findMany", async () => []);
  mock(prisma.student, "findMany", async () => []);
  const stop = new Error("STOP_AT_SECOND_REPORT");
  const asked: Array<string | undefined> = [];
  mock(ReportsService, "academicWarningStudents", async (filters: { academicTermId?: string }) => {
    asked.push(filters.academicTermId);
    if (asked.length > 1) throw stop;
    return { counts: {}, latestPeriod: { academicTermId: "hk2" } };
  });
  await assert.rejects(DashboardService.getSummary({}), error => error === stop);
  assert.deepEqual(asked, [undefined, "hk2"]);
});

test("E08: a term anchor names the term it points at", () => {
  assert.deepEqual(termAnchor("hk2", terms, years), { academicTermId: "hk2", academicYear: "2024-2025", termCode: "HK02", label: "HK02 2024-2025" });
  assert.equal(termAnchor("none", terms, years), null);
});

test("a past term is read to its end, the current term as today", () => {
  assert.deepEqual(progressAssessmentFor({ sTermCode: "HK02", sTermOrder: 2, isCurrent: false }, "2024-2025"),
    { academicYear: "2024-2025", termCode: "HK02", termOrder: 2, boundary: "END_OF_TERM" });
  assert.equal(progressAssessmentFor({ sTermCode: "HK03", sTermOrder: 3, isCurrent: false }, "2024-2025")?.boundary, "END_OF_TERM");
  assert.equal(progressAssessmentFor({ sTermCode: "HK01", sTermOrder: 1, isCurrent: true }, "2026-2027"), undefined);
});

test("classes admitted after the term are left out, students without a class stay", () => {
  const scope = { sStudyProgramId: "P" };
  assert.equal(excludeClasses(scope, []), scope);
  assert.deepEqual(excludeClasses(scope, ["K49A"]),
    { AND: [scope, { OR: [{ sClassStudentId: null }, { sClassStudentId: { notIn: ["K49A"] } }] }] });
});

test("a progress period is only a listed term", async context => {
  const cleanup: Array<() => void> = [];
  const mock = (target: object, key: string, value: unknown) => { const record = target as Record<string, unknown>, old = record[key]; record[key] = value; cleanup.push(() => { record[key] = old; }); };
  context.after(() => cleanup.reverse().forEach(restore => restore()));
  const ids = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"];
  const rows = ids.map((id, index) => ({ id, academicYearId: "y23", sTermOrder: index + 1, sTermCode: `HK0${index + 1}`, sIsSummer: index === 2, isCurrent: index === 1 }));
  mock(prisma.academicTerm, "findMany", async () => rows);
  mock(prisma.academicTerm, "findUniqueOrThrow", async () => rows[0]);
  mock(prisma.academicYear, "findMany", async () => [{ id: "y23", sYearCode: "2023-2024" }]);
  mock(prisma.class, "findMany", async () => cohortClasses);
  mock(prisma.cohort, "findMany", async () => cohorts);
  await assert.rejects(loadProgressPeriod("abc"), { code: "INVALID_REQUEST", status: 400 });
  // The third term comes after the current one.
  await assert.rejects(loadProgressPeriod(ids[2]), { code: "NOT_FOUND", status: 404 });
  assert.deepEqual(await loadProgressPeriod(ids[0]), { admittedLaterClassIds: ["CTK48A"],
    assessment: { academicYear: "2023-2024", termCode: "HK01", termOrder: 1, boundary: "END_OF_TERM" } });
});

test("the faculty GPA trend averages main terms only; summer GPA would swing the line", () => {
  const row = (student: string, term: string, year: string, code: string, gpa: number, summer = false, program = "CT") => ({
    student_id: student, academic_term_id: term, s_program_code: program, gpa_4: gpa, s_year_code: year, s_term_code: code, s_term_order: Number(code.slice(2)), s_is_summer: summer });
  const students = new Map([["a", { sStudyProgramId: "CT" }], ["b", { sStudyProgramId: "CT" }]]);
  const rows = [row("a", "t1", "2024-2025", "HK02", 2), row("b", "t1", "2024-2025", "HK02", 3), row("a", "t1", "2024-2025", "HK02", 4, false, "KHAC"),
    row("a", "t2", "2024-2025", "HK03", 0, true), row("b", "t3", "2025-2026", "HK01", 3.5)];
  assert.deepEqual(mainTermGpaTrend(rows, students, 2, null).map(point => [point.label, point.average, point.studentCount, point.coverage]),
    [["HK02 2024-2025", 2.5, 2, 1], ["HK01 2025-2026", 3.5, 1, 0.5]]);
  assert.deepEqual(mainTermGpaTrend(rows, students, 2, "2024-2025|03").map(point => point.academicTermId), ["t1"]);
});

test("the faculty GPA trend keeps the eight latest main terms", () => {
  const rows = Array.from({ length: 10 }, (_, index) => ({ student_id: "a", academic_term_id: `t${index}`, s_program_code: "CT", gpa_4: 2, s_year_code: `${2015 + index}-${2016 + index}`, s_term_code: "HK01", s_term_order: 1, s_is_summer: false }));
  assert.deepEqual(mainTermGpaTrend(rows, new Map(), 1, null).map(point => point.academicTermId), ["t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9"]);
});
