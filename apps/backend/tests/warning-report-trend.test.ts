import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../lib/prisma";
import { ReportsService } from "../lib/services/reports";

// The report page always sends the term chosen in the header, so the trend must not shrink to that one term.
test("the trend runs up to the chosen term, not only over it, and leaves later terms out", async () => {
  const cleanups: Array<() => void> = [];
  function mock(target: object, key: string, value: unknown) {
    const record = target as Record<string, unknown>;
    const original = record[key]; record[key] = value;
    cleanups.push(() => { record[key] = original; });
  }
  const years = [2022, 2023, 2024, 2025].map(start => ({ id: `y${start}`, sYearCode: `${start}-${start + 1}` }));
  // Eight main terms, oldest first.
  const terms = years.flatMap(year => [1, 2].map(order => ({
    id: `${year.id}-${order}`, academicYearId: year.id, sTermCode: `HK0${order}`, sTermOrder: order, sIsSummer: false,
  })));
  const runs = terms.map(term => ({ id: `run-${term.id}`, cohortId: "cohort", trainingProgramId: "program", assessmentAcademicTermId: term.id, policyId: "policy" }));
  // A cohort that entered in the last year; empty until the second half of the test.
  const entered = ["y2025-1", "y2025-2"].map(id => ({ id: `new-${id}`, cohortId: "new", trainingProgramId: "program", assessmentAcademicTermId: id, policyId: "policy" }));
  const policy = { id: "policy", status: "active", version: 1, name: "Policy", policyDefinition: { evaluationProfile: "QD600_ARTICLE_18" }, termGpaThreshold: 1, cumulativeGpaThreshold: 1 };
  mock(prisma.student, "findMany", async () => [{ id: "sv", sStudentId: "SV1", sFullName: "SV", sClassStudentId: "A", sStudyProgramId: "P" }]);
  mock(prisma.academicTerm, "findMany", async () => terms);
  mock(prisma.academicYear, "findMany", async () => years);
  mock(prisma.class, "findMany", async () => []);
  mock(prisma.academicWarningPolicy, "findMany", async () => [policy]);
  mock(prisma.academicWarningPolicy, "findUnique", async () => policy);
  mock(prisma.academicWarningRun, "findMany", async ({ select, where }: { select?: object; where: { assessmentAcademicTermId?: string | { in: string[] } } }) => {
    const wanted = where.assessmentAcademicTermId;
    const matching = runs.filter(run => !wanted || (typeof wanted === "string" ? run.assessmentAcademicTermId === wanted : wanted.in.includes(run.assessmentAcademicTermId)));
    return select ? matching.map(run => ({ assessmentAcademicTermId: run.assessmentAcademicTermId })) : matching;
  });
  mock(prisma.academicWarningStudentResult, "findMany", async ({ where }: { where: { runId?: { in: string[] }; studentId?: { in: string[] } } }) =>
    runs.filter(run => !where.runId || where.runId.in.includes(run.id)).map(run => ({
      id: `result-${run.id}`, runId: run.id, studentId: run.cohortId === "new" ? "sv2" : "sv", maxSeverity: "none", reasonCount: 0, dataError: null,
      businessStatus: run.assessmentAcademicTermId === "y2025-1" ? "HIGH_RISK" : "NORMAL",
    })).filter(result => !where.studentId || where.studentId.in.includes(result.studentId)));
  mock(prisma.academicWarningReason, "findMany", async () => []);
  mock(prisma.warningAction, "findMany", async () => []);
  mock(prisma.studentTermSummary, "findMany", async () => []);
  mock(prisma, "$queryRaw", async () => []);
  try {
    const report = await ReportsService.academicWarningStudents({ academicTermId: "y2025-1" });
    assert.deepEqual(report.trend.map(point => point.academicTermId), ["y2023-1", "y2023-2", "y2024-1", "y2024-2", "y2025-1"]);
    // Everything but the trend still speaks of the chosen term alone.
    assert.equal(report.latestPeriod?.academicTermId, "y2025-1");
    assert.equal(report.counts.high, 1);
    assert.equal(report.counts.evaluated, 1);
    assert.deepEqual(report.mode.runIds, ["run-y2025-1"]);
    const first = await ReportsService.academicWarningStudents({ academicTermId: "y2022-1" });
    assert.deepEqual(first.trend.map(point => point.academicTermId), ["y2022-1"]);

    // A term the new cohort had not entered holds fewer students, so it is not set beside one that has them all.
    runs.push(...entered);
    mock(prisma.student, "findMany", async () => ["sv", "sv2"].map((id, index) => ({ id, sStudentId: `SV${index}`, sFullName: id, sClassStudentId: "A", sStudyProgramId: "P" })));
    const both = await ReportsService.academicWarningStudents({ academicTermId: "y2025-2" });
    assert.deepEqual(both.trend.map(point => point.academicTermId), ["y2025-1", "y2025-2"]);
    assert.deepEqual((await ReportsService.academicWarningStudents({})).trend.map(point => point.academicTermId), ["y2025-1", "y2025-2"]);
    // Someone who sees only the older cohort keeps its longer history.
    mock(prisma.student, "findMany", async () => [{ id: "sv", sStudentId: "SV0", sFullName: "sv", sClassStudentId: "A", sStudyProgramId: "P" }]);
    const older = await ReportsService.academicWarningStudents({ academicTermId: "y2025-2" });
    assert.equal(older.trend.length, 5);
  } finally {
    cleanups.reverse().forEach(restore => restore());
  }
});
