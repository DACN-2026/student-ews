import assert from "node:assert/strict";
import test from "node:test";
import { classesAdmittedAfter, excludeClasses, graduationForecastCounts, graduationForecastReason, progressAssessmentFor, summerScope, termAnchor, warningStudentsMetric } from "../lib/services/dashboard-period";
import { DashboardService } from "../lib/services/dashboard";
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

test("E02: the graduation card counts only the final cohort", () => {
  const rows = [{ finalStatus: "EXPECTED_ELIGIBLE", cohort: "a" }, { finalStatus: "NOT_ELIGIBLE", cohort: "b" }];
  const onlyA = (row: { cohort: string }) => row.cohort === "a";
  assert.equal(graduationForecastCounts([], onlyA), null);
  assert.deepEqual(graduationForecastCounts(rows, onlyA),
    { total: 1, onTime: 1, eligible: 1, pendingGrade: 0, conditional: 0, incomplete: 0, cannotDetermine: 0 });
  const mixed = graduationForecastCounts([...rows, { finalStatus: "PENDING_GRADE", cohort: "a" }], onlyA);
  assert.deepEqual([mixed?.onTime, mixed?.eligible, mixed?.pendingGrade], [2, 1, 1]);
  assert.equal(graduationForecastReason(null), "Chưa có đợt");
  assert.equal(graduationForecastReason(graduationForecastCounts(rows, () => false)), "Các đợt xét hiện có chưa có khóa năm cuối");
  assert.equal(graduationForecastReason(graduationForecastCounts(rows, onlyA)), null);
  assert.equal(graduationForecastReason(null, "Xét theo kỳ chính HK02 2024-2025"), "Xét theo kỳ chính HK02 2024-2025");
  // A card without a run names the term it looked at.
  assert.equal(graduationForecastReason(null, undefined, "HK02 2025-2026"), "Chưa có đợt xét ở HK02 2025-2026");
  assert.equal(graduationForecastReason(null, "Xét theo kỳ chính HK02 2024-2025", "HK03 2024-2025"), "Xét theo kỳ chính HK02 2024-2025");
  assert.equal(graduationForecastReason(graduationForecastCounts(rows, () => false), undefined, "HK02 2025-2026"), "Chưa có khóa năm cuối ở HK02 2025-2026");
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

test("E02: filtering by year alone only reads graduation evaluations of that year", async context => {
  const cleanup: Array<() => void> = [];
  const mock = (target: object, key: string, value: unknown) => { const record = target as Record<string, unknown>, old = record[key]; record[key] = value; cleanup.push(() => { record[key] = old; }); };
  context.after(() => cleanup.reverse().forEach(restore => restore()));
  mock(prisma.academicYear, "findFirst", async () => years[0]);
  mock(prisma.academicYear, "findMany", async () => years);
  mock(prisma.academicTerm, "findFirst", async () => ({ ...terms[1] }));
  mock(prisma.academicTerm, "findMany", async () => terms);
  mock(prisma.student, "findMany", async () => []);
  mock(ReportsService, "academicWarningStudents", async () => ({ counts: {}, latestPeriod: null }));
  for (const delegate of [prisma.trainingProgram, prisma.class, prisma.cohort, prisma.academicWarningRun,
    prisma.trainingProgressCompletionRun, prisma.trainingProgressCalculationRun]) mock(delegate, "findMany", async () => []);
  const stop = new Error("STOP_AT_GRADUATION_QUERY");
  let where: { assessmentAcademicTermId?: unknown } | undefined;
  mock(prisma.graduationEvaluation, "findMany", async (query: { where: { assessmentAcademicTermId?: unknown } }) => { where = query.where; throw stop; });
  await assert.rejects(DashboardService.getSummary({ academicYear: "2024-2025" }), error => error === stop);
  assert.deepEqual(where?.assessmentAcademicTermId, { in: ["hk1", "hk2", "hk3"] });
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
