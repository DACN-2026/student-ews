import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { prisma } from "../lib/prisma";
import { StudentsService } from "../lib/services/students";
import { ReportsService } from "../lib/services/reports";
import { StudentTrainingProgressService } from "../lib/services/student-training-progress";
import { dashboardProgressStatus } from "../lib/services/dashboard";

function replace(context: TestContext, target: object, key: string, value: unknown) {
  const record = target as Record<string, unknown>, previous = record[key];
  record[key] = value; context.after(() => { record[key] = previous; });
}

test("dashboard preserves an unresolved assessment rather than counting it as a failure", () => {
  assert.equal(dashboardProgressStatus("ON_TRACK"), "on_track");
  assert.equal(dashboardProgressStatus("BEHIND"), "behind_schedule");
  assert.equal(dashboardProgressStatus("UNKNOWN"), "data_error");
  assert.equal(dashboardProgressStatus(""), "data_error");
});

test("departed directory records without a current assessment do not default to normal", async context => {
  const student = { id: "s", sStudentId: "S", sFullName: "Student", sIsInClass: false, studySuspensions: [] };
  replace(context, prisma.student, "findMany", async () => [student]);
  replace(context, prisma, "$queryRaw", async () => [{ id: "s" }]);
  replace(context, ReportsService, "academicWarningStudents", async () => ({ items: [] }));
  replace(context, ReportsService, "latestAssessedTerm", async () => null);
  const result = await StudentsService.list({ isInClass: false }, 1, 20, {}, true);
  assert.equal(result.items[0].isInClass, false);
  assert.equal(result.items[0].warningInfo, null);
  assert.equal(result.items[0].warningLevel, "insufficient");
});

test("historical department results pass their period to evaluation and never reuse today's cached result", async context => {
  replace(context, StudentTrainingProgressService, "loadProgressBatch", async () => undefined);
  const student = { id: "historical-cache-test", sStudentId: "S", sFullName: "Student" };
  replace(context, prisma.student, "findMany", async (query: { where?: { OR?: unknown } }) => query.where?.OR ? [] : [student]);
  replace(context, StudentTrainingProgressService, "getStudentTrainingProgress", async (_id: string, _scope: unknown, assessment?: { academicYear: string }) => ({
    student: { id: student.id, studentCode: "S", fullName: "Student" }, curriculum: {},
    scheduleProgress: { progressStatus: assessment?.academicYear === "2024-2025" ? "BEHIND" : "ON_TRACK" },
  }));
  const scopeWhere = { sStudentId: "historical-cache-test" };
  const old = await StudentTrainingProgressService.getDepartmentProgressOverview({ scopeWhere, assessment: { academicYear: "2024-2025", termCode: "HK02", termOrder: 2, boundary: "END_OF_TERM" } });
  const current = await StudentTrainingProgressService.getDepartmentProgressOverview({ scopeWhere });
  assert.equal(old.kpi.behindCount, 1);
  assert.equal(current.kpi.onTrackCount, 1);
});
