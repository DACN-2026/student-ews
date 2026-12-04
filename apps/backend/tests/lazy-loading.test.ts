import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../lib/prisma";
import { StudentTrainingProgressService } from "../lib/services/student-training-progress";

function replace(target: object, method: string, implementation: unknown) {
  const record = target as Record<string, unknown>;
  const original = record[method];
  record[method] = implementation;
  return () => { record[method] = original; };
}

let restoreProgressBatch: () => void;
test.beforeEach(() => { restoreProgressBatch = replace(StudentTrainingProgressService, "loadProgressBatch", async () => undefined); });
test.afterEach(() => restoreProgressBatch());

function progress(id: string) {
  return {
    student: { id, studentCode: id, fullName: id, classCode: "C1" },
    curriculum: { programCode: "P1" },
    scheduleProgress: { progressStatus: id === "S3" ? "BEHIND" : "ON_TRACK", creditDifference: id === "S3" ? -3 : 0 },
  };
}

test("lazy overview evaluates only the requested database page, preserving scope and total", async () => {
  const evaluated: string[] = [];
  let scope: unknown;
  const cleanup = [
    replace(prisma.student, "count", async ({ where }: { where: unknown }) => {
      const membership = (where as { AND: Array<{ OR?: Array<{ leftClassEffectiveAt: null | { gt: Date } }> }> }).AND[0];
      assert.deepEqual(membership.OR?.[0], { leftClassEffectiveAt: null });
      assert.ok((membership.OR?.[1].leftClassEffectiveAt as { gt: Date }).gt instanceof Date);
      const pauseScope = (membership as { studySuspensions?: { none: unknown } }).studySuspensions;
      assert.ok(pauseScope?.none);
      assert.deepEqual(where, { AND: [{ deletedAt: null, sIsInClass: true, OR: membership.OR, studySuspensions: pauseScope }, { sClassStudentId: { in: ["C1"] } }], sStudyProgramId: "P1" });
      scope = where;
      return 1000;
    }),
    replace(prisma.student, "findMany", async (query: { where: { OR?: unknown; AND?: unknown }; select: { sLastName?: boolean; sStudyProgramId?: boolean } }) => {
      if (query.where.OR && !query.where.AND) return [];
      if (query.select.sLastName) {
        assert.deepEqual(query.where, scope);
        assert.equal(query.select.sStudyProgramId, undefined);
        return Array.from({ length: 1000 }, (_, index) => ({ id: `S${1000 - index}`, sFullName: `S${1000 - index}`, sClassStudentId: "C1" }));
      }
      assert.deepEqual(query.where, { AND: [scope, { id: { in: ["S3", "S4"] } }] });
      return [{ id: "S4" }, { id: "S3" }];
    }),
    replace(StudentTrainingProgressService, "getStudentTrainingProgress", async (id: string) => {
      evaluated.push(id);
      return progress(id);
    }),
  ];
  try {
    const result = await StudentTrainingProgressService.getDepartmentProgressOverview({
      lazy: true, page: 2, pageSize: 2, studyProgramId: "P1", scopeWhere: { sClassStudentId: { in: ["C1"] } },
    });
    assert.deepEqual(evaluated, ["S3", "S4"]);
    assert.deepEqual(result.items.map((item) => item.id), ["S3", "S4"]);
    assert.deepEqual(result.pagination, { page: 2, pageSize: 2, total: 1000, totalPages: 500 });
    assert.equal(result.kpiComplete, false);
    assert.equal(result.allEvaluations, undefined);
  } finally { cleanup.reverse().forEach((restore) => restore()); }
});

test("lazy overview clamps an out-of-range page and does no evaluations for an empty scope", async () => {
  let calls = 0;
  let keyReads = 0;
  const cleanup = [
    replace(prisma.student, "count", async () => 0),
    replace(prisma.student, "findMany", async (query: { where: { OR?: unknown; AND?: unknown }; select: { sLastName?: boolean; sStudyProgramId?: boolean } }) => {
      if (query.where.OR && !query.where.AND) return [];
      keyReads++;
      assert.equal(query.select.sLastName, true);
      assert.equal(query.select.sStudyProgramId, undefined);
      return [];
    }),
    replace(StudentTrainingProgressService, "getStudentTrainingProgress", async () => { calls++; return null; }),
  ];
  try {
    const result = await StudentTrainingProgressService.getDepartmentProgressOverview({ lazy: true, page: 999, pageSize: 20 });
    assert.equal(calls, 0);
    assert.equal(keyReads, 1);
    assert.deepEqual(result.pagination, { page: 1, pageSize: 20, total: 0, totalPages: 1 });
  } finally { cleanup.reverse().forEach((restore) => restore()); }
});

test("status filtering remains scope-wide and uses exact totals before pagination", async () => {
  const cleanup = [
    replace(prisma.student, "findMany", async (query: { take?: number }) => {
      assert.equal(query.take, undefined);
      return [{ id: "S1" }, { id: "S2" }, { id: "S3" }];
    }),
    replace(StudentTrainingProgressService, "getStudentTrainingProgress", async (id: string) => progress(id)),
  ];
  try {
    const result = await StudentTrainingProgressService.getDepartmentProgressOverview({
      lazy: true, page: 1, pageSize: 1, search: "status-regression-fixture", progressStatus: "BEHIND",
    });
    assert.deepEqual(result.items.map((item) => item.id), ["S3"]);
    assert.equal(result.pagination.total, 1);
    assert.equal(result.kpi.totalStudents, 3);
    assert.equal(result.kpi.onTrackCount, 2);
    assert.equal(result.kpi.behindCount, 1);
    assert.equal(result.kpi.avgDeficitCredits, 3);
    assert.equal(result.kpiComplete, true);
  } finally { cleanup.reverse().forEach((restore) => restore()); }
});

test("a warm scope summary serves subsequent pages without evaluating students again", async () => {
  let evaluations = 0;
  const cleanup = [
    replace(prisma.student, "findMany", async ({ where }: { where: { OR?: unknown; AND?: unknown } }) => where.OR && !where.AND ? [] : [{ id: "S1" }, { id: "S2" }, { id: "S3" }]),
    replace(StudentTrainingProgressService, "getStudentTrainingProgress", async (id: string) => { evaluations++; return progress(id); }),
  ];
  try {
    const scope = { search: "warm-page-regression", scopeWhere: { sClassStudentId: "C1" } };
    const summary = await StudentTrainingProgressService.getDepartmentProgressOverview(scope);
    assert.equal(evaluations, 3);
    const page = await StudentTrainingProgressService.getDepartmentProgressOverview({ ...scope, lazy: true, page: 2, pageSize: 1 });
    assert.equal(evaluations, 3);
    assert.equal(page.kpiComplete, true);
    assert.deepEqual(page.kpi, summary.kpi);
    assert.deepEqual(page.items.map(item => item.id), ["S2"]);
    assert.deepEqual(page.pagination, { page: 2, pageSize: 1, total: 3, totalPages: 3 });
  } finally { cleanup.reverse().forEach(restore => restore()); }
});

test("a failed lazy-page evaluation is surfaced instead of returning a silently incomplete page", async () => {
  const cleanup = [
    replace(prisma.student, "count", async () => 1),
    replace(prisma.student, "findMany", async () => [{ id: "broken" }]),
    replace(StudentTrainingProgressService, "getStudentTrainingProgress", async () => { throw new Error("evaluation unavailable"); }),
  ];
  try {
    await assert.rejects(
      StudentTrainingProgressService.getDepartmentProgressOverview({ lazy: true, page: 1, pageSize: 20 }),
      /evaluation unavailable/,
    );
  } finally { cleanup.reverse().forEach((restore) => restore()); }
});

test("stuck courses read the whole scope through the progress evaluation, whichever cohort", async () => {
  const owing = (id: string) => ({
    student: { id, studentCode: id, fullName: id, classCode: "C1" },
    curriculum: { programCode: "P1" },
    scheduleProgress: { progressStatus: "BEHIND", creditDifference: -3,
      missingRequiredCourses: id === "S9" ? [{ courseCode: "X2", courseName: "Học phần X2", semesterNo: 2, requirementType: "mandatory", attemptCount: 0, status: "NOT_COMPLETED" }] : [] },
    courseStatus: { failed: id === "S9" ? [] : [{ courseCode: "X1", courseName: "Học phần X1", semesterNo: 3, requirementType: "mandatory" }] },
    electiveGroups: [],
  });
  const cleanup = [
    replace(prisma.student, "findMany", async (query: { take?: number }) => {
      assert.equal(query.take, undefined);
      return [{ id: "S1" }, { id: "S2" }, { id: "S9" }];
    }),
    replace(StudentTrainingProgressService, "getStudentTrainingProgress", async (id: string) => owing(id)),
  ];
  try {
    const result = await StudentTrainingProgressService.getStuckCourses({ search: "stuck-courses-fixture" });
    assert.equal(result.totalStudents, 3);
    assert.equal(result.stuckStudents, 3);
    assert.deepEqual(result.rows.map(row => [row.code, row.students.map(student => student.studentCode)]), [["X1", ["S1", "S2"]], ["X2", ["S9"]]]);
  } finally { cleanup.reverse().forEach((restore) => restore()); }
});
