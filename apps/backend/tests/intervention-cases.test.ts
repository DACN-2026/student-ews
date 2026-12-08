import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { prisma } from "../lib/prisma";
import type { Actor } from "../lib/auth/types";
import { ApiError } from "../lib/utils/api-error";
import { assertWarningActionTransition, WarningActionsService } from "../lib/services/warning-actions";
import {
  createInterventionEpisodeKey,
  InterventionCasesService,
  isInterventionCaseOverdue,
  isInterventionTriggerStatus,
} from "../lib/services/intervention-cases";
import { loadWarningActionHistory } from "../lib/services/warning-action-history";
import { AcademicWarningsService } from "../lib/services/academic-warnings";
import { SUPERSEDED_EARLY_WARNING_CASE_TYPE } from "../lib/services/warning-case-types";

const IDS = {
  term: "11111111-1111-4111-8111-111111111111",
  classA: "22222222-2222-4222-8222-222222222222",
  classB: "33333333-3333-4333-8333-333333333333",
  advisor: "44444444-4444-4444-8444-444444444444",
  studentA: "55555555-5555-4555-8555-555555555555",
  studentB: "66666666-6666-4666-8666-666666666666",
};

type MemoryState = ReturnType<typeof createMemoryState>;

function createMemoryState() {
  return {
    runs: new Map<string, any>(),
    results: [] as any[],
    cases: [] as any[],
    events: [] as any[],
    assignments: [] as any[],
    users: [] as any[],
    classes: [
      { id: IDS.classA, classId: "CLASS-A", className: "Class A", deletedAt: null },
      { id: IDS.classB, classId: "CLASS-B", className: "Class B", deletedAt: null },
    ] as any[],
    programs: [] as any[],
    lecturers: [] as any[],
    roles: [{ id: "advisor-role", code: "class_advisor", isActive: true, deletedAt: null }] as any[],
    userRoles: [] as any[],
    reasons: [] as any[],
    summaries: [] as any[],
    terms: [
      { id: IDS.term, sTermCode: "HK02", academicYearId: "year", sTermOrder: 2, sIsSummer: false },
      { id: "previous-term", sTermCode: "HK01", academicYearId: "year", sTermOrder: 1, sIsSummer: false },
    ] as any[],
    nextCaseId: 0,
  };
}

function mockMethod<T extends object>(target: T, key: keyof T, replacement: unknown) {
  const record = target as Record<string | symbol, unknown>;
  const original = record[key as string | symbol];
  record[key as string | symbol] = replacement;
  return () => { record[key as string | symbol] = original; };
}

function matchesCase(row: any, where: any) {
  if (where.id !== undefined && row.id !== where.id) return false;
  if (typeof where.studentId === "string" && row.studentId !== where.studentId) return false;
  if (where.studentId?.in && !where.studentId.in.includes(row.studentId)) return false;
  if (where.studentId?.notIn && where.studentId.notIn.includes(row.studentId)) return false;
  if (where.caseType !== undefined && row.caseType !== where.caseType) return false;
  if (where.latestWarningRunId !== undefined && row.latestWarningRunId !== where.latestWarningRunId) return false;
  if (where.resolvedAt?.gte && !(row.resolvedAt && row.resolvedAt >= where.resolvedAt.gte)) return false;
  if (typeof where.status === "string" && row.status !== where.status) return false;
  if (where.status?.in && !where.status.in.includes(row.status)) return false;
  if (where.status?.not && row.status === where.status.not) return false;
  if (typeof where.latestBusinessStatus === "string" && row.latestBusinessStatus !== where.latestBusinessStatus) return false;
  if (where.latestBusinessStatus?.in && !where.latestBusinessStatus.in.includes(row.latestBusinessStatus)) return false;
  if (typeof where.assignedUserId === "string" && row.assignedUserId !== where.assignedUserId) return false;
  if (where.assignedUserId === null && row.assignedUserId !== null) return false;
  if (where.assignedUserId?.not === null && row.assignedUserId === null) return false;
  if (where.updatedAt instanceof Date && row.updatedAt?.getTime() !== where.updatedAt.getTime()) return false;
  if (where.nextFollowUpAt?.lt && !(row.nextFollowUpAt && row.nextFollowUpAt < where.nextFollowUpAt.lt)) return false;
  if (where.nextFollowUpAt?.gte && !(row.nextFollowUpAt && row.nextFollowUpAt >= where.nextFollowUpAt.gte)) return false;
  if (where.OR && !where.OR.some((branch: any) => matchesCase(row, branch))) return false;
  return true;
}

function installMemoryDatabase(state: MemoryState) {
  const cleanups: Array<() => void> = [];
  const warningAction = {
    findMany: async ({ where }: any) => state.cases.filter((row) => matchesCase(row, where)),
    findFirst: async ({ where }: any) => state.cases.find((row) => matchesCase(row, where)) ?? null,
    findUnique: async ({ where }: any) => state.cases.find((row) =>
      where.id !== undefined ? row.id === where.id : row.episodeKey === where.episodeKey,
    ) ?? null,
    findUniqueOrThrow: async ({ where }: any) => {
      const row = state.cases.find((item) => item.id === where.id);
      if (!row) throw new Error("case not found");
      return row;
    },
    create: async ({ data }: any) => {
      const row = {
        id: `case-${++state.nextCaseId}`,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data,
      };
      state.cases.push(row);
      return row;
    },
    update: async ({ where, data }: any) => {
      const row = state.cases.find((item) => item.id === where.id);
      if (!row) throw new Error("case not found");
      Object.assign(row, data);
      return row;
    },
    updateMany: async ({ where, data }: any) => {
      const rows = state.cases.filter((row) => matchesCase(row, where));
      rows.forEach((row) => Object.assign(row, data));
      return { count: rows.length };
    },
  };
  const warningActionEvent = {
    findMany: async ({ where }: any) => state.events.filter((row) => typeof where.warningActionId === "string"
      ? row.warningActionId === where.warningActionId : where.warningActionId.in.includes(row.warningActionId))
      .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime() || left.id.localeCompare(right.id)),
    createMany: async ({ data, skipDuplicates }: any) => {
      for (const candidate of data) {
        if (skipDuplicates && candidate.idempotencyKey && state.events.some((event) => event.idempotencyKey === candidate.idempotencyKey)) continue;
        state.events.push({ createdAt: new Date(), ...candidate });
      }
      return { count: data.length };
    },
    create: async ({ data }: any) => {
      const row = { id: `event-${state.events.length + 1}`, createdAt: new Date(), ...data };
      state.events.push(row);
      return row;
    },
  };
  const classAdvisorAssignment = {
    findFirst: async ({ where }: any) => state.assignments.find((row) =>
      Object.entries(where).every(([key, value]) => row[key] === value),
    ) ?? null,
    findMany: async ({ where }: any) => state.assignments.filter((row) =>
      (!where.userId || row.userId === where.userId) &&
      (!where.classId?.in || where.classId.in.includes(row.classId)) &&
      (!where.status || row.status === where.status) &&
      (where.revokedAt !== null || row.revokedAt === null),
    ),
  };
  const academicWarningRun = {
    findUnique: async ({ where }: any) => state.runs.get(where.id) ?? null,
    findMany: async ({ where }: any) => [...state.runs.values()].filter(row => !where.id?.in || where.id.in.includes(row.id)),
  };
  const tx = { warningAction, warningActionEvent, classAdvisorAssignment, academicWarningRun };

  // This fixture contains only monitored students; do not read membership from the live DB.
  cleanups.push(mockMethod(prisma.student, "findMany", async () => []));
  cleanups.push(mockMethod(prisma.student, "findFirst", async ({ where }: { where: { id: string } }) => ({ id: where.id, sIsInClass: true, leftClassEffectiveAt: null })));
  cleanups.push(mockMethod(prisma.academicWarningRun, "findUnique", async ({ where }: any) => state.runs.get(where.id) ?? null));
  cleanups.push(mockMethod(prisma.academicWarningRun, "findMany", async ({ where }: any) =>
    [...state.runs.values()].filter((row) => !where.id?.in || where.id.in.includes(row.id)),
  ));
  cleanups.push(mockMethod(prisma.academicWarningStudentResult, "findMany", async ({ where }: any) =>
    state.results.filter((row) => (!where.runId || (where.runId.in ? where.runId.in.includes(row.runId) : row.runId === where.runId)) && (
      !where.id?.in || where.id.in.includes(row.id)
    ) && (
      !where.businessStatus?.in || where.businessStatus.in.includes(row.businessStatus)
    ) && (
      !where.businessStatus?.notIn || !where.businessStatus.notIn.includes(row.businessStatus)
    ) && (
      (!where.studentId?.in || where.studentId.in.includes(row.studentId)) && (!where.studentId?.notIn || !where.studentId.notIn.includes(row.studentId))
    )),
  ));
  cleanups.push(mockMethod(prisma.academicWarningStudentResult, "findUnique", async ({ where }: any) =>
    state.results.find((row) => row.id === where.id) ?? null,
  ));
  // Like the database, answer only the selected columns.
  cleanups.push(mockMethod(prisma.warningAction, "findUnique", async (args: any) => {
    const row = await warningAction.findUnique(args);
    return row && args.select ? Object.fromEntries(Object.keys(args.select).map(key => [key, row[key]])) : row;
  }));
  cleanups.push(mockMethod(prisma.warningAction, "findUniqueOrThrow", warningAction.findUniqueOrThrow));
  cleanups.push(mockMethod(prisma.warningAction, "findMany", async ({ where }: any) =>
    state.cases.filter((row) => matchesCase(row, where)),
  ));
  cleanups.push(mockMethod(prisma.classAdvisorAssignment, "findFirst", classAdvisorAssignment.findFirst));
  cleanups.push(mockMethod(prisma.classAdvisorAssignment, "findMany", classAdvisorAssignment.findMany));
  cleanups.push(mockMethod(prisma.class, "findMany", async ({ where }: any) =>
    state.classes.filter((row) => (!where.id?.in || where.id.in.includes(row.id)) && row.deletedAt === null),
  ));
  cleanups.push(mockMethod(prisma.user, "findMany", async ({ where }: any) =>
    state.users.filter((row) => !where.id?.in || where.id.in.includes(row.id)),
  ));
  cleanups.push(mockMethod(prisma.academicTerm, "findMany", async () => state.terms));
  cleanups.push(mockMethod(prisma.academicYear, "findMany", async () => [{ id: "year", sYearCode: "2025-2026" }, { id: "next-year", sYearCode: "2026-2027" }]));
  cleanups.push(mockMethod(prisma.user, "findFirst", async ({ where }: any) =>
    state.users.find((row) => row.id === where.id && row.isActive === where.isActive && row.deletedAt === where.deletedAt) ?? null,
  ));
  cleanups.push(mockMethod(prisma.lecturerProfile, "findUnique", async ({ where }: any) =>
    state.lecturers.find((row) => row.userId === where.userId) ?? null,
  ));
  cleanups.push(mockMethod(prisma.trainingProgram, "findMany", async ({ where }: any) =>
    state.programs.filter((row) => row.s_faculty_code === where.s_faculty_code && row.deletedAt === null && row.isActive),
  ));
  cleanups.push(mockMethod(prisma.warningActionEvent, "findMany", warningActionEvent.findMany));
  cleanups.push(mockMethod(prisma.academicWarningReason, "findMany", async ({ where }: any) =>
    state.reasons.filter((row) => where.studentResultId.in ? where.studentResultId.in.includes(row.studentResultId) : row.studentResultId === where.studentResultId),
  ));
  cleanups.push(mockMethod(prisma.studentTermSummary, "findMany", async ({ where }: any) =>
    state.summaries.filter((row) => where.studentId.in.includes(row.studentId) && where.academicTermId.in.includes(row.academicTermId))));
  cleanups.push(mockMethod(prisma.role, "findUnique", async ({ where }: any) =>
    state.roles.find((row) => row.code === where.code && (where.isActive === undefined || row.isActive === where.isActive)
      && (where.deletedAt === undefined || row.deletedAt === where.deletedAt)) ?? null,
  ));
  cleanups.push(mockMethod(prisma.userRole, "findUnique", async ({ where }: any) =>
    state.userRoles.find((row) => row.userId === where.userId_roleId.userId && row.roleId === where.userId_roleId.roleId) ?? null,
  ));
  cleanups.push(mockMethod(prisma, "$transaction", async (callback: any) => callback(tx)));
  return () => cleanups.reverse().forEach((cleanup) => cleanup());
}

function addRun(
  state: MemoryState,
  runId: string,
  statuses: Array<{ studentId: string; classId?: string | null; status: string; code?: string; name?: string }>,
  trainingProgramId = "program-a",
) {
  const completedAt = new Date(`2026-09-${String(state.runs.size + 1).padStart(2, "0")}T08:00:00.000Z`);
  state.runs.set(runId, {
    id: runId,
    status: "completed",
    runMode: "OFFICIAL",
    assessmentAcademicTermId: IDS.term,
    trainingProgramId,
    completedAt,
  });
  statuses.forEach((item, index) => state.results.push({
    id: `${runId}-result-${index}`,
    runId,
    studentId: item.studentId,
    classId: item.classId ?? IDS.classA,
    sStudentId: item.code || `SV-${index + 1}`,
    sStudentName: item.name || `Student ${index + 1}`,
    sClassName: item.classId === IDS.classB ? "Class B" : "Class A",
    sProgramCode: trainingProgramId,
    businessStatus: item.status,
    regulatoryCoverage: "PARTIAL",
    ruleResults: [],
  }));
}

test("a scoped correction synchronizes selected students and preserves deferred students' cases and events", async () => {
  const state = createMemoryState();
  addRun(state, "before-correction", [
    { studentId: IDS.studentA, status: "HIGH_RISK" }, { studentId: IDS.studentB, status: "HIGH_RISK" },
  ]);
  const cleanup = installMemoryDatabase(state);
  try {
    await InterventionCasesService.syncInterventionCasesForRun("before-correction");
    const deferred = structuredClone(state.cases.find(row => row.studentId === IDS.studentB));
    const history = structuredClone(state.events.filter(row => row.warningActionId === deferred.id));
    addRun(state, "after-correction", [
      { studentId: IDS.studentA, status: "HIGH_RISK" }, { studentId: IDS.studentB, status: "NORMAL" },
    ]);
    const synced = await InterventionCasesService.syncInterventionCasesForRun("after-correction", { studentIds: [IDS.studentA] });
    assert.equal(synced.processedResults, 1);
    assert.equal(state.cases.find(row => row.studentId === IDS.studentA).latestWarningRunId, "after-correction");
    assert.deepEqual(state.cases.find(row => row.studentId === IDS.studentB), deferred);
    assert.deepEqual(state.events.filter(row => row.warningActionId === deferred.id), history);
    assert.equal((await InterventionCasesService.syncInterventionCasesForRun("after-correction", { studentIds: [] })).processedResults, 0);
    const restoreExcluded = mockMethod(prisma.student, "findMany", async () => [{ id: IDS.studentB }]);
    try {
      assert.equal((await InterventionCasesService.syncInterventionCasesForRun("after-correction", { studentIds: [IDS.studentB] })).processedResults, 0);
      assert.deepEqual(state.cases.find(row => row.studentId === IDS.studentB), deferred);
    } finally { restoreExcluded(); }
  } finally { cleanup(); }
});

const adminActor: Actor = {
  userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  username: "admin",
  fullName: "Admin",
  grants: [{ role: "admin", scope: "system", permission: "academic_warning.action.update" }],
};

test("a read-only all_students grant sees support detail without granting mutation", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const viewer: Actor = { userId: "viewer", username: "viewer", fullName: "Viewer", grants: [{ role: "viewer", scope: "all_students", permission: "academic_warning.read" }] };
  try {
    addRun(state, "viewer-risk", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("viewer-risk");
    assert.equal((await InterventionCasesService.list({ page: 1, pageSize: 20 }, viewer)).total, 1);
    assert.equal((await InterventionCasesService.getDetail(state.cases[0].id, viewer)).case.student.id, IDS.studentA);
    await assert.rejects(InterventionCasesService.recordIntervention(state.cases[0].id, { interventionType: "CONTACT", occurredAt: new Date(), content: "Rejected" }, viewer),
      (e: unknown) => e instanceof ApiError && e.code === "NOT_FOUND");
    assert.equal(state.events.filter(e => e.eventType === "INTERVENTION_RECORDED").length, 0);
  } finally { cleanup(); }
});

test("departed students leave the operational queue but their intervention detail and history remain readable", async () => {
  const state = createMemoryState();
  const restoreDatabase = installMemoryDatabase(state);
  const cleanup: Array<() => void> = [];
  try {
    addRun(state, "historical-risk", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("historical-risk");
    const caseId = state.cases[0].id;
    cleanup.push(mockMethod(prisma.student, "findMany", async () => [{ id: IDS.studentA }]));
    cleanup.push(mockMethod(prisma.student, "findFirst", async () => ({ sIsInClass: true, leftClassEffectiveAt: new Date("2026-03-19") })));
    assert.equal((await InterventionCasesService.list({ page: 1, pageSize: 20 }, adminActor)).total, 0);
    const detail = await InterventionCasesService.getDetail(caseId, adminActor);
    assert.equal(detail.case.readOnly, true);
    assert.ok(detail.history.length > 0);
    assert.equal(state.cases.length, 1);
  } finally { cleanup.reverse().forEach(restore => restore()); restoreDatabase(); }
});

test("yellow and red warning states create OPEN cases; non-warning states do not", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "run-trigger", [
      { studentId: "student-high", status: "HIGH_RISK" },
      { studentId: "student-verify", status: "VERIFY_REQUIRED" },
      { studentId: "student-monitor", status: "MONITORING" },
      { studentId: "student-normal", status: "NORMAL" },
      { studentId: "student-incomplete", status: "INSUFFICIENT_DATA" },
    ]);
    const summary = await InterventionCasesService.syncInterventionCasesForRun("run-trigger");
    assert.equal(summary.createdCases, 3);
    assert.deepEqual(state.cases.map((row) => [row.studentId, row.status]), [
      ["student-high", "OPEN"],
      ["student-verify", "OPEN"],
      ["student-monitor", "OPEN"],
    ]);
    assert.equal(isInterventionTriggerStatus("HIGH_RISK"), true);
    assert.equal(isInterventionTriggerStatus("MONITORING"), true);
    assert.equal(isInterventionTriggerStatus("NORMAL"), false);
  } finally {
    cleanup();
  }
});

test("temporary leave freezes support and overdue queues while preserving readable case history and class membership", async () => {
  const state = createMemoryState();
  const restoreDatabase = installMemoryDatabase(state);
  const cleanup: Array<() => void> = [];
  try {
    addRun(state, "before-leave-risk", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("before-leave-risk");
    const caseId = state.cases[0].id;
    state.cases[0].nextFollowUpAt = new Date("2025-01-01");
    const before = structuredClone({ cases: state.cases, events: state.events });
    cleanup.push(mockMethod(prisma.student, "findMany", async () => [{ id: IDS.studentA }]));
    cleanup.push(mockMethod(prisma.student, "findFirst", async () => ({ sIsInClass: true, leftClassEffectiveAt: null, studySuspensions: [{ decisionId: "leave", decisionNumber: "332", fromYear: "2025-2026", fromTerm: 2, effectiveAt: new Date("2026-04-03"), returnEffectiveAt: null, fromCalendarActive: true, returnCalendarActive: false }] })));
    assert.equal((await InterventionCasesService.list({ page: 1, pageSize: 20, overdue: true }, adminActor)).total, 0);
    assert.equal((await InterventionCasesService.summary(adminActor)).total, 0);
    const detail = await InterventionCasesService.getDetail(caseId, adminActor);
    assert.equal(detail.case.readOnly, true); assert.ok(detail.history.length > 0);
    await assert.rejects(InterventionCasesService.recordIntervention(caseId, { interventionType: "CONTACT", occurredAt: new Date(), content: "New support" }, adminActor), (error: { code?: string }) => error.code === "STUDENT_STUDY_SUSPENDED");
    assert.deepEqual({ cases: state.cases, events: state.events }, before);
  } finally { cleanup.reverse().forEach(restore => restore()); restoreDatabase(); }
});

test("case creation does not require a separate intervention-case assignment", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    state.assignments.push({
      id: "assignment-exact",
      userId: IDS.advisor,
      classId: IDS.classA,
      academicTermId: IDS.term,
      status: "active",
      revokedAt: null,
    });
    state.assignments.push({
      id: "assignment-other-term",
      userId: "wrong-advisor",
      classId: IDS.classB,
      academicTermId: "other-term",
      status: "active",
      revokedAt: null,
    });
    addRun(state, "run-assignment", [
      { studentId: IDS.studentA, classId: IDS.classA, status: "HIGH_RISK" },
      { studentId: IDS.studentB, classId: IDS.classB, status: "VERIFY_REQUIRED" },
    ]);
    await InterventionCasesService.syncInterventionCasesForRun("run-assignment");
    assert.equal(state.cases.find((row) => row.studentId === IDS.studentA)?.assignedUserId, null);
    assert.equal(state.cases.find((row) => row.studentId === IDS.studentB)?.assignedUserId, null);
    assert.equal(state.events.filter((event) => event.eventType === "ASSIGNED").length, 0);
  } finally {
    cleanup();
  }
});

test("repeated sync is idempotent and a later risk run reuses the active episode", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "run-one", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("run-one");
    const firstUpdatedAt = state.cases[0].updatedAt;
    await InterventionCasesService.syncInterventionCasesForRun("run-one");
    assert.equal(state.cases.length, 1);
    assert.equal(state.events.filter((event) => event.eventType === "WARNING_DETECTED").length, 1);
    assert.equal(state.cases[0].updatedAt, firstUpdatedAt);

    addRun(state, "run-two", [{ studentId: IDS.studentA, status: "VERIFY_REQUIRED" }]);
    await InterventionCasesService.syncInterventionCasesForRun("run-two");
    assert.equal(state.cases.length, 1);
    assert.equal(state.cases[0].latestBusinessStatus, "VERIFY_REQUIRED");
    assert.equal(state.events.filter((event) => event.eventType === "WARNING_DETECTED").length, 2);
    assert.equal(state.events.filter((event) => event.eventType === "RISK_STATUS_CHANGED").length, 1);
  } finally {
    cleanup();
  }
});

test("recalculating the same semester at the same level adds no history line", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "same-one", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("same-one");
    const before = structuredClone(state.events);
    for (const id of ["same-two", "same-three"]) {
      addRun(state, id, [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
      assert.equal((await InterventionCasesService.syncInterventionCasesForRun(id)).updatedCases, 1);
    }
    assert.deepEqual(state.events, before);
    assert.equal(state.cases[0].latestWarningRunId, "same-three");
    assert.equal(state.cases[0].latestWarningResultId, "same-three-result-0");
    assert.equal(state.cases[0].lastDetectedAt, state.runs.get("same-three").completedAt);
  } finally { cleanup(); }
});

test("a new semester, a returning level or a lost previous run is still recorded", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const detections = () => state.events.filter((event) => event.eventType === "WARNING_DETECTED").length;
  const sync = async (id: string, status: string, termId?: string) => {
    addRun(state, id, [{ studentId: IDS.studentA, status }]);
    if (termId) state.runs.get(id).assessmentAcademicTermId = termId;
    await InterventionCasesService.syncInterventionCasesForRun(id);
  };
  try {
    state.terms.push({ id: "next-term", sTermCode: "HK01", academicYearId: "next-year", sTermOrder: 1, sIsSummer: false });
    await sync("r1", "HIGH_RISK");
    await sync("r2", "NORMAL");
    await sync("r3", "HIGH_RISK");
    assert.equal(detections(), 2);
    assert.equal(state.events.filter((event) => event.eventType === "RISK_STATUS_CHANGED").length, 2);
    await sync("r4", "HIGH_RISK", "next-term");
    assert.equal(detections(), 3);
    state.runs.delete("r4");
    await sync("r5", "HIGH_RISK", "next-term");
    assert.equal(detections(), 4);
    await sync("r6", "HIGH_RISK", "next-term");
    assert.equal(detections(), 4);
  } finally { cleanup(); }
});

test("a future risk after resolution creates a new stable episode", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "run-old", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("run-old");
    state.cases[0].status = "RESOLVED";
    state.cases[0].resolvedAt = new Date("2026-09-01T09:00:00.000Z");
    addRun(state, "run-new", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    state.terms.push({ id: "next-term", sTermCode: "HK01", academicYearId: "next-year", sTermOrder: 1, sIsSummer: false });
    state.runs.get("run-new").assessmentAcademicTermId = "next-term";
    await InterventionCasesService.syncInterventionCasesForRun("run-new");
    assert.equal(state.cases.length, 2);
    assert.notEqual(state.cases[0].episodeKey, state.cases[1].episodeKey);
    assert.equal(state.cases[1].episodeKey, createInterventionEpisodeKey(IDS.studentA, "run-new"));
  } finally {
    cleanup();
  }
});

test("recomputing the same semester after resolution retains its episode and counselor history", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "same-period-original", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("same-period-original");
    state.cases[0].status = "RESOLVED";
    state.cases[0].resolvedAt = new Date("2026-09-01T09:00:00Z");
    state.cases[0].assignedUserId = IDS.advisor;
    const before = structuredClone({ cases: state.cases, events: state.events });
    addRun(state, "same-period-recomputed", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    const result = await InterventionCasesService.syncInterventionCasesForRun("same-period-recomputed");
    assert.equal(result.createdCases, 0);
    assert.deepEqual({ cases: state.cases, events: state.events }, before);
  } finally { cleanup(); }
});

test("historical reconciliation preserves resolution after an episode consumed multiple runs", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "run-first", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    addRun(state, "run-next", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("run-first");
    await InterventionCasesService.syncInterventionCasesForRun("run-next");
    await InterventionCasesService.recordIntervention(state.cases[0].id, {
      interventionType: "CONTACT", occurredAt: "2026-09-02T10:00:00.000Z", content: "Followed up with student",
    }, adminActor);
    await InterventionCasesService.transitionStatus(state.cases[0].id, "RESOLVED", adminActor);
    const before = structuredClone({ cases: state.cases, events: state.events });
    // A third historical result had never created its own episode. Replaying
    // it after completion reproduced the duplicate OPEN case seen in the UI.
    addRun(state, "run-backfill", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    for (let pass = 0; pass < 2; pass++) {
      for (const id of ["run-first", "run-next", "run-backfill"]) {
        const result = await InterventionCasesService.syncInterventionCasesForRun(id);
        assert.equal(result.createdCases, 0);
        assert.equal(result.updatedCases, 0);
      }
    }
    assert.deepEqual({ cases: state.cases, events: state.events }, before);
    const detail = await InterventionCasesService.getDetail(state.cases[0].id, adminActor);
    assert.equal(detail.case.interventionStatus, "RESOLVED");
    assert.equal(detail.activities.length, 1);
  } finally { cleanup(); }
});

test("old risk runs cannot regress an active episode or reopen a resolved episode with a legacy missing timestamp", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "run-first", [{ studentId: IDS.studentA, status: "MONITORING" }]);
    addRun(state, "run-latest", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("run-first");
    await InterventionCasesService.syncInterventionCasesForRun("run-latest");
    const before = structuredClone({ cases: state.cases, events: state.events });
    await InterventionCasesService.syncInterventionCasesForRun("run-first");
    assert.deepEqual({ cases: state.cases, events: state.events }, before);
    state.cases[0].status = "RESOLVED";
    state.cases[0].resolvedAt = null;
    const result = await InterventionCasesService.syncInterventionCasesForRun("run-latest");
    assert.equal(result.createdCases, 0);
    assert.equal(state.cases.length, 1);
    assert.equal(state.cases[0].status, "RESOLVED");
  } finally { cleanup(); }
});

test("state machine accepts required paths and rejects arbitrary status jumps", () => {
  assert.doesNotThrow(() => assertWarningActionTransition("OPEN", "IN_PROGRESS"));
  assert.doesNotThrow(() => assertWarningActionTransition("IN_PROGRESS", "RESOLVED"));
  assert.doesNotThrow(() => assertWarningActionTransition("RESOLVED", "REOPENED"));
  assert.doesNotThrow(() => assertWarningActionTransition("REOPENED", "RESOLVED"));
  assert.throws(
    () => assertWarningActionTransition("OPEN", "RESOLVED"),
    (error: unknown) => error instanceof ApiError && error.code === "INVALID_STATUS_TRANSITION",
  );
  assert.throws(() => assertWarningActionTransition("ESCALATED", "RESOLVED"), /Không thể chuyển trạng thái/);
});

test("a recomputed earlier semester cannot replace the active episode's later-semester result", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "current-risk", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("current-risk");
    const before = structuredClone({ cases: state.cases, events: state.events });
    for (const status of ["MONITORING", "NORMAL"]) {
      const id = `historical-recomputed-${status}`;
      addRun(state, id, [{ studentId: IDS.studentA, status }]);
      state.runs.get(id).assessmentAcademicTermId = "previous-term";
      const summary = await InterventionCasesService.syncInterventionCasesForRun(id);
      assert.equal(summary.updatedCases, 0);
      assert.deepEqual({ cases: state.cases, events: state.events }, before);
    }
  } finally { cleanup(); }
});

test("a later semester repairs a stale link even when its run completed before the historical recomputation", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "current-risk", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    addRun(state, "recomputed-old-risk", [{ studentId: IDS.studentA, status: "MONITORING" }]);
    state.runs.get("recomputed-old-risk").assessmentAcademicTermId = "previous-term";
    await InterventionCasesService.syncInterventionCasesForRun("recomputed-old-risk");
    const caseId = state.cases[0].id;
    const result = await InterventionCasesService.syncInterventionCasesForRun("current-risk");
    assert.equal(result.updatedCases, 1);
    assert.equal(state.cases.length, 1);
    assert.equal(state.cases[0].id, caseId);
    assert.equal(state.cases[0].latestWarningRunId, "current-risk");
    assert.equal(state.cases[0].latestBusinessStatus, "HIGH_RISK");
    const before = structuredClone({ cases: state.cases, events: state.events });
    await InterventionCasesService.syncInterventionCasesForRun("recomputed-old-risk");
    await InterventionCasesService.syncInterventionCasesForRun("current-risk");
    assert.deepEqual({ cases: state.cases, events: state.events }, before);
  } finally { cleanup(); }
});

test("a newly recomputed older semester cannot create another episode after a later semester was resolved", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "resolved-current-risk", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("resolved-current-risk");
    state.cases[0].status = "RESOLVED";
    state.cases[0].resolvedAt = new Date("2026-09-01T09:00:00Z");
    const before = structuredClone({ cases: state.cases, events: state.events });
    addRun(state, "backfilled-older-risk", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    state.runs.get("backfilled-older-risk").assessmentAcademicTermId = "previous-term";
    const summary = await InterventionCasesService.syncInterventionCasesForRun("backfilled-older-risk");
    assert.equal(summary.createdCases, 0);
    assert.deepEqual({ cases: state.cases, events: state.events }, before);
  } finally { cleanup(); }
});

test("within one semester an older risk run cannot overwrite a newer normal result", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "older-risk", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("older-risk");
    addRun(state, "newer-normal", [{ studentId: IDS.studentA, status: "NORMAL" }]);
    await InterventionCasesService.syncInterventionCasesForRun("newer-normal");
    const before = structuredClone({ cases: state.cases, events: state.events });
    await InterventionCasesService.syncInterventionCasesForRun("older-risk");
    assert.deepEqual({ cases: state.cases, events: state.events }, before);
    assert.equal(state.cases[0].latestBusinessStatus, "NORMAL");
  } finally { cleanup(); }
});

test("first intervention starts work, appends immutable history, and schedules follow-up", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "run-activity", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("run-activity");
    const originalEvents = state.events.map((event) => structuredClone(event));
    const caseId = state.cases[0].id;
    await InterventionCasesService.recordIntervention(caseId, {
      interventionType: "DIRECT_COUNSELING",
      occurredAt: "2026-09-10T03:00:00.000Z",
      content: "Discussed a recovery plan",
      result: "Student agreed",
      nextFollowUpAt: "2026-09-20T03:00:00.000Z",
    }, adminActor);
    assert.equal(state.cases[0].status, "IN_PROGRESS");
    assert.equal(state.cases[0].nextFollowUpAt.toISOString(), "2026-09-20T03:00:00.000Z");
    assert.deepEqual(state.events.slice(0, originalEvents.length), originalEvents);
    assert.deepEqual(state.events.slice(originalEvents.length).map((event) => event.eventType), [
      "STATUS_CHANGED",
      "INTERVENTION_RECORDED",
      "FOLLOW_UP_SCHEDULED",
    ]);
    await InterventionCasesService.transitionStatus(caseId, "RESOLVED", adminActor);
    assert.equal(state.cases[0].status, "RESOLVED");
    assert.ok(state.cases[0].resolvedAt instanceof Date);
    await InterventionCasesService.transitionStatus(caseId, "REOPENED", adminActor);
    assert.equal(state.cases[0].status, "REOPENED");
    assert.equal(state.cases[0].resolvedAt, null);
    assert.equal(state.events.filter((event) => event.eventType === "CASE_RESOLVED").length, 1);
    assert.equal(state.events.filter((event) => event.eventType === "CASE_REOPENED").length, 1);
  } finally {
    cleanup();
  }
});

test("optional notes record an activity, start work and preserve the existing follow-up date", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "run-optional-note", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("run-optional-note");
    const caseId = state.cases[0].id;
    state.cases[0].nextFollowUpAt = new Date("2026-10-20T03:00:00Z");
    const occurredAt = "2026-10-09T01:12:00Z";
    for (const note of [undefined, null, "   ", "  Gặp sinh viên\nThống nhất học lại  "]) {
      await InterventionCasesService.recordIntervention(caseId, { interventionType: "DIRECT_COUNSELING", occurredAt, note }, adminActor);
    }
    assert.equal(state.cases[0].status, "IN_PROGRESS");
    assert.equal(state.cases[0].nextFollowUpAt.toISOString(), "2026-10-20T03:00:00.000Z");
    const detail = await InterventionCasesService.getDetail(caseId, adminActor);
    assert.equal(detail.activities.length, 4);
    assert.deepEqual(detail.activities.map(a => a.note), [null, null, null, "Gặp sinh viên\nThống nhất học lại"]);
    assert.ok(detail.activities.every(a => a.content === null && a.result === null && a.occurredAt === "2026-10-09T01:12:00.000Z"));
    assert.equal(state.events.filter(e => e.eventType === "STATUS_CHANGED").length, 1);
    assert.equal(state.events.filter(e => e.eventType === "FOLLOW_UP_SCHEDULED").length, 0);
  } finally { cleanup(); }
});

test("a persisted NORMAL result updates risk state but never resolves an active case", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "run-risk", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("run-risk");
    state.cases[0].status = "IN_PROGRESS";
    addRun(state, "run-normal", [{ studentId: IDS.studentA, status: "NORMAL" }]);
    await InterventionCasesService.syncInterventionCasesForRun("run-normal");
    assert.equal(state.cases[0].status, "IN_PROGRESS");
    assert.equal(state.cases[0].resolvedAt, null);
    assert.equal(state.cases[0].latestBusinessStatus, "NORMAL");
    assert.equal(state.events.filter((event) => event.eventType === "RISK_STATUS_CHANGED").length, 1);
    const currentQueue = await InterventionCasesService.list({ page: 1, pageSize: 20 }, adminActor);
    assert.equal(currentQueue.total, 0);
    assert.equal(state.cases[0].status, "IN_PROGRESS");
  } finally {
    cleanup();
  }
});

test("creation history records the warning without creating an assignment event", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    state.assignments.push({
      id: "assignment-exact",
      userId: IDS.advisor,
      classId: IDS.classA,
      academicTermId: IDS.term,
      status: "active",
      revokedAt: null,
    });
    addRun(state, "run-history", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("run-history");
    assert.deepEqual(state.events.map((event) => event.eventType), ["CASE_CREATED", "WARNING_DETECTED"]);
    assert.equal(new Set(state.events.map((event) => event.idempotencyKey)).size, 2);
  } finally {
    cleanup();
  }
});

test("advisor mutation guard uses active class responsibility across warning terms without case assignment", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const advisorActor: Actor = {
    userId: IDS.advisor,
    username: "advisor",
    fullName: "Advisor",
    grants: [{ role: "class_advisor", scope: "assigned_classes", permission: "academic_warning.update" }],
  };
  const facultyActor: Actor = {
    userId: "faculty-user",
    username: "faculty",
    fullName: "Faculty",
    grants: [{ role: "faculty_manager", scope: "faculty", permission: "academic_warning.update" }],
  };
  try {
    state.assignments.push({
      id: "assignment-exact",
      userId: IDS.advisor,
      classId: IDS.classA,
      academicTermId: "current-advisor-term",
      status: "active",
      revokedAt: null,
    });
    addRun(state, "run-scope", [{ studentId: IDS.studentA, classId: IDS.classA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("run-scope");
    assert.equal(state.cases[0].assignedUserId, null);
    state.cases[0].assignedUserId = "legacy-case-assignee";
    await InterventionCasesService.transitionStatus(state.cases[0].id, "IN_PROGRESS", advisorActor);
    assert.equal(state.cases[0].status, "IN_PROGRESS");
    await assert.rejects(
      InterventionCasesService.transitionStatus(state.cases[0].id, "ESCALATED", facultyActor),
      (error: unknown) => error instanceof ApiError && error.code === "NOT_FOUND" && error.status === 404,
    );
  } finally {
    cleanup();
  }
});

test("sync accepts only completed OFFICIAL runs and overdue remains a derived property", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    state.runs.set("draft-run", {
      id: "draft-run",
      status: "running",
      runMode: "OFFICIAL",
      assessmentAcademicTermId: IDS.term,
      completedAt: null,
    });
    await assert.rejects(
      InterventionCasesService.syncInterventionCasesForRun("draft-run"),
      (error: unknown) => error instanceof ApiError && error.code === "INVALID_WARNING_RUN",
    );
    assert.equal(isInterventionCaseOverdue({ status: "OPEN", nextFollowUpAt: new Date("2026-01-01") }, new Date("2026-02-01")), true);
    assert.equal(isInterventionCaseOverdue({ status: "RESOLVED", nextFollowUpAt: new Date("2026-01-01") }, new Date("2026-02-01")), false);
  } finally {
    cleanup();
  }
});

test("migration preserves legacy rows and enforces one active early-warning case at the database layer", () => {
  const migrationPath = path.join(
    process.cwd(),
    "prisma/migrations/20260928180000_core_intervention_workflow/migration.sql",
  );
  const sql = fs.readFileSync(migrationPath, "utf8");
  assert.match(sql, /CREATE UNIQUE INDEX "warning_actions_one_active_early_warning_case_idx"/);
  assert.match(sql, /WHERE "case_type" = 'EARLY_WARNING_CASE'/);
  assert.match(sql, /'OPEN', 'IN_PROGRESS', 'ESCALATED', 'REOPENED'/);
  assert.doesNotMatch(sql, /UPDATE\s+"warning_actions"/i);
  assert.doesNotMatch(sql, /DELETE\s+FROM\s+"warning_actions"/i);

  const serviceSource = fs.readFileSync(path.join(process.cwd(), "lib/services/intervention-cases.ts"), "utf8");
  assert.match(serviceSource, /academicWarningStudentResult\.findMany/);
  assert.doesNotMatch(serviceSource, /evaluateAcademicWarning|evaluateQd600/);

  const warningSource = fs.readFileSync(path.join(process.cwd(), "lib/services/academic-warnings.ts"), "utf8");
  assert.match(warningSource, /caseType: \{ notIn: \[EARLY_WARNING_CASE_TYPE, SUPERSEDED_EARLY_WARNING_CASE_TYPE\] \}/);
});

test("legacy WarningAction mutation cannot bypass intervention history guards", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "legacy-bypass-run", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("legacy-bypass-run");
    await assert.rejects(
      WarningActionsService.update(state.cases[0].id, { note: "bypass" }, adminActor),
      (error: unknown) => error instanceof ApiError && error.code === "INTERVENTION_CASE_API_REQUIRED" && error.status === 409,
    );
    state.cases[0].caseType = SUPERSEDED_EARLY_WARNING_CASE_TYPE;
    await assert.rejects(
      WarningActionsService.update(state.cases[0].id, { status: "IN_PROGRESS" }, adminActor),
      (error: unknown) => error instanceof ApiError && error.code === "INTERVENTION_CASE_API_REQUIRED",
    );
    assert.equal((await InterventionCasesService.list({ page: 1, pageSize: 20 }, adminActor)).total, 0);
    assert.equal((await InterventionCasesService.summary(adminActor)).total, 0);
    assert.equal(state.events.length, 2);
  } finally {
    cleanup();
  }
});

test("work queue enforces advisor, faculty, and admin scopes before filtering and pagination", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const advisorActor: Actor = {
    userId: IDS.advisor,
    username: "advisor",
    fullName: "Advisor",
    grants: [{ role: "class_advisor", scope: "assigned_classes", permission: "academic_warning.read" }],
  };
  const facultyActor: Actor = {
    userId: "faculty-user",
    username: "faculty",
    fullName: "Faculty",
    grants: [{ role: "faculty_manager", scope: "faculty", permission: "academic_warning.read" }],
  };
  try {
    state.users.push({ id: IDS.advisor, fullName: "Advisor A", isActive: true, deletedAt: null });
    state.assignments.push({
      id: "assignment-a",
      userId: IDS.advisor,
      classId: IDS.classA,
      academicTermId: "current-advisor-term",
      status: "active",
      revokedAt: null,
    });
    state.lecturers.push({ userId: facultyActor.userId, facultyCode: "FAC-A" });
    state.programs.push(
      { id: "program-a", s_faculty_code: "FAC-A", deletedAt: null, isActive: true },
      { id: "program-b", s_faculty_code: "FAC-B", deletedAt: null, isActive: true },
    );
    addRun(state, "queue-run-a", [{ studentId: IDS.studentA, classId: IDS.classA, status: "VERIFY_REQUIRED", code: "SV001", name: "Nguyen An" }], "program-a");
    addRun(state, "queue-run-b", [{ studentId: IDS.studentB, classId: IDS.classB, status: "HIGH_RISK", code: "SV002", name: "Tran Binh" }], "program-b");
    await InterventionCasesService.syncInterventionCasesForRun("queue-run-a");
    await InterventionCasesService.syncInterventionCasesForRun("queue-run-b");
    const caseB = state.cases.find((row) => row.studentId === IDS.studentB);
    caseB.nextFollowUpAt = new Date("2020-01-01");

    const base = { page: 1, pageSize: 20 };
    const advisorList = await InterventionCasesService.list(base, advisorActor);
    const facultyList = await InterventionCasesService.list(base, facultyActor);
    const adminList = await InterventionCasesService.list(base, adminActor);
    assert.deepEqual(advisorList.items.map((item) => item.student.studentCode), ["SV001"]);
    assert.deepEqual(facultyList.items.map((item) => item.student.studentCode), ["SV001"]);
    assert.equal(adminList.total, 2);
    // The current view puts the most serious level first.
    assert.equal(adminList.items[0].latestBusinessStatus, "HIGH_RISK");

    assert.equal((await InterventionCasesService.list({ ...base, status: "OPEN" }, adminActor)).total, 2);
    assert.equal((await InterventionCasesService.list({ ...base, businessStatus: "HIGH_RISK" }, adminActor)).total, 1);
    assert.equal((await InterventionCasesService.list({ ...base, overdue: true }, adminActor)).items[0].student.studentCode, "SV002");
    assert.equal((await InterventionCasesService.list({ ...base, search: "nguyen an" }, adminActor)).items[0].student.studentCode, "SV001");
    assert.equal((await InterventionCasesService.list({ ...base, search: "SV002" }, adminActor)).total, 1);

    const summary = await InterventionCasesService.summary(facultyActor);
    assert.equal(summary.total, 1);
    assert.equal(summary.open, 1);
    assert.equal(summary.verifyRequired, 1);
    assert.equal(summary.byClass?.length, 1);
  } finally {
    cleanup();
  }
});

test("summary aligns with a selected term and separates students, cases, other terms, and unlinked history", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "current-term-risk", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    addRun(state, "previous-term-risk", [{ studentId: IDS.studentB, status: "MONITORING" }]);
    state.runs.get("previous-term-risk").assessmentAcademicTermId = "previous-term";
    await InterventionCasesService.syncInterventionCasesForRun("current-term-risk");
    await InterventionCasesService.syncInterventionCasesForRun("previous-term-risk");
    state.cases.push({ ...state.cases[0], id: "resolved-history", status: "RESOLVED", latestWarningResultId: "deleted-result", latestWarningRunId: "deleted-run" });
    const current = await InterventionCasesService.summary(adminActor, { academicTermId: IDS.term });
    assert.equal(current.total, 1);
    assert.equal(current.studentCount, 1);
    assert.equal(current.open, 1);
    assert.equal(current.resolved, 0);
    assert.deepEqual(current.allPeriods, { total: 2, studentCount: 2, otherPeriodCases: 1, otherPeriodStudents: 1, unlinkedCases: 0 });
    assert.deepEqual(current.history, { total: 1, studentCount: 1, resolved: 1, unlinkedCases: 1 });
    const global = await InterventionCasesService.summary(adminActor);
    assert.equal(global.total, 2);
    assert.equal(global.studentCount, 2);
    assert.equal((await InterventionCasesService.list({ page: 1, pageSize: 20, academicTermId: IDS.term }, adminActor)).total, current.total);
    const [a, b] = state.cases;
    a.status = "REOPENED";
    b.status = "ESCALATED";
    assert.equal((await InterventionCasesService.list({ page: 1, pageSize: 20, status: "ACTIVE_PROCESSING" }, adminActor)).total, 2);
    a.latestBusinessStatus = "VERIFY_REQUIRED";
    assert.equal((await InterventionCasesService.list({ page: 1, pageSize: 20, academicTermId: IDS.term, businessStatus: "HIGH_RISK_OR_VERIFY" }, adminActor)).total, 1);
  } finally { cleanup(); }
});

test("current support counts one record per student before filtering, while completed episodes remain in history", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "current-counts", [{ studentId: IDS.studentA, status: "HIGH_RISK" }, { studentId: IDS.studentB, status: "MONITORING" }]);
    await InterventionCasesService.syncInterventionCasesForRun("current-counts");
    const currentA = state.cases.find(row => row.studentId === IDS.studentA);
    const currentB = state.cases.find(row => row.studentId === IDS.studentB);
    state.cases.push({ ...currentA, id: "older-resolved", status: "RESOLVED", createdAt: new Date("2020-01-01"), nextFollowUpAt: new Date("2020-01-02") });
    state.cases.push({ ...currentB, id: "unlinked-resolved", status: "RESOLVED", createdAt: new Date("2020-01-01"), latestWarningRunId: "missing", latestWarningResultId: "missing" });
    const before = JSON.stringify(state);
    const base = { page: 1, pageSize: 20, academicTermId: IDS.term };
    const summary = await InterventionCasesService.summary(adminActor, { academicTermId: IDS.term });
    assert.equal(summary.total, 2);
    assert.equal(summary.studentCount, 2);
    assert.equal(summary.open, 2);
    assert.equal(summary.resolved, 0);
    assert.equal(summary.history.total, 2);
    assert.equal((await InterventionCasesService.list(base, adminActor)).total, 2);
    assert.equal((await InterventionCasesService.list({ ...base, status: "RESOLVED" }, adminActor)).total, 0);
    assert.equal((await InterventionCasesService.list({ ...base, pageSize: 1 }, adminActor)).totalPages, 2);
    const history = await InterventionCasesService.list({ page: 1, pageSize: 20, view: "history", status: "RESOLVED" }, adminActor);
    assert.deepEqual(new Set(history.items.map(row => row.caseId)), new Set(["older-resolved", "unlinked-resolved"]));
    assert.equal((await InterventionCasesService.list({ page: 1, pageSize: 20, view: "history" }, adminActor)).total, 2);
    assert.equal((await InterventionCasesService.getDetail("older-resolved", adminActor)).case.interventionStatus, "RESOLVED");
    assert.equal(JSON.stringify(state), before, "reading counts and history must not modify saved records");
    currentA.status = "RESOLVED";
    assert.equal((await InterventionCasesService.summary(adminActor)).total, 2);
    assert.equal((await InterventionCasesService.summary(adminActor)).resolved, 1);
    assert.deepEqual((await InterventionCasesService.list({ ...base, status: "RESOLVED" }, adminActor)).items.map(row => row.caseId), [currentA.id]);
    await assert.rejects(InterventionCasesService.list({ ...base, view: "invalid" as "current" }, adminActor), (error: ApiError) => error.code === "INVALID_FILTER");
  } finally { cleanup(); }
});

test("case detail is scope-safe, chronological, and exposes warning evidence without raw run snapshot", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const outsideAdvisor: Actor = {
    userId: "outside-advisor",
    username: "outside",
    fullName: "Outside",
    grants: [{ role: "class_advisor", scope: "assigned_classes", permission: "academic_warning.read" }],
  };
  try {
    addRun(state, "detail-run", [{ studentId: IDS.studentA, status: "VERIFY_REQUIRED", code: "SV001", name: "Nguyen An" }]);
    await InterventionCasesService.syncInterventionCasesForRun("detail-run");
    const interventionCase = state.cases[0];
    const result = state.results[0];
    result.ruleResults = [{ ruleCode: "QD600_FAILED_CREDIT_RATIO", evaluationStatus: "NOT_EVALUATED" }];
    state.reasons.push({
      id: "reason-1",
      studentResultId: result.id,
      reasonCode: "QD600_FAILED_CREDIT_RATIO",
      severity: "high",
      title: "Failed-credit ratio",
      details: { observedValue: 0.6, thresholdValue: 0.5, isThresholdBreached: true, articleRef: "Điều 18" },
      sourceType: "REGULATORY",
    });
    state.events.push({
      id: "activity-event",
      warningActionId: interventionCase.id,
      eventType: "INTERVENTION_RECORDED",
      actorUserId: adminActor.userId,
      systemGenerated: false,
      sourceRunId: null,
      details: { interventionType: "REMINDER", occurredAt: "2026-09-02T00:00:00.000Z", content: "Reminder" },
      createdAt: new Date("2030-09-03"),
    });
    state.users.push({ id: adminActor.userId, fullName: "Admin", isActive: true, deletedAt: null });

    const detail = await InterventionCasesService.getDetail(interventionCase.id, adminActor);
    assert.equal(detail.case.student.studentCode, "SV001");
    assert.equal(detail.currentWarning?.reasons[0].observedValue, 0.6);
    assert.equal(detail.currentWarning?.reasons[0].articleReference, "Điều 18");
    assert.equal(detail.activities[0].content, "Reminder");
    assert.equal(detail.history.at(-1)?.eventType, "INTERVENTION_RECORDED");
    assert.deepEqual(detail.history, await loadWarningActionHistory([interventionCase.id]));
    // The log is the student's: what an earlier, closed case recorded is still read beside the open one.
    state.cases.push({ ...interventionCase, id: "earlier-case", status: "RESOLVED" });
    state.events.push({ ...state.events.find(row => row.id === "activity-event")!, id: "earlier-note", warningActionId: "earlier-case", createdAt: new Date("2020-01-01") });
    const withEarlier = await InterventionCasesService.getDetail(interventionCase.id, adminActor);
    assert.deepEqual(withEarlier.supportLog.map(event => event.id), ["earlier-note", "activity-event"]);
    assert.deepEqual(withEarlier.history, detail.history, "the case history itself stays that case's own");
    assert.equal("sourceSnapshot" in detail, false);
    await assert.rejects(
      InterventionCasesService.getDetail(interventionCase.id, outsideAdvisor),
      (error: unknown) => error instanceof ApiError && error.code === "NOT_FOUND" && error.status === 404,
    );
  } finally {
    cleanup();
  }
});

test("shared profile history preserves each event's source evidence and excludes other cases", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "history-old", [{ studentId: IDS.studentA, status: "HIGH_RISK" }, { studentId: IDS.studentB, status: "MONITORING" }]);
    state.results[0].termGpa4 = 0.82;
    state.results[0].cumulativeGpa4 = 2;
    state.results[0].reasonCount = 1;
    await InterventionCasesService.syncInterventionCasesForRun("history-old");
    addRun(state, "history-new", [{ studentId: IDS.studentA, status: "NORMAL" }]);
    state.results.at(-1).termGpa4 = 3;
    state.results.at(-1).reasonCount = 0;
    await InterventionCasesService.syncInterventionCasesForRun("history-new");
    const caseId = state.cases.find(item => item.studentId === IDS.studentA)!.id;
    const before = JSON.stringify(state.events);
    const shared = await loadWarningActionHistory([caseId]);
    const detail = await InterventionCasesService.getDetail(caseId, adminActor);
    assert.deepEqual(shared, detail.history);
    assert.ok(shared.every(event => event.caseId === caseId));
    assert.equal(shared.find(event => event.eventType === "WARNING_DETECTED")?.warningContext?.result?.termGpa4, 0.82);
    assert.equal(shared.find(event => event.eventType === "RISK_STATUS_CHANGED")?.warningContext?.result?.termGpa4, 3);
    assert.deepEqual(await loadWarningActionHistory([]), []);
    assert.equal(JSON.stringify(state.events), before);
  } finally { cleanup(); }
});

test("follow-up changes are historical and resolution never rewrites warning risk", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "follow-run", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("follow-run");
    const caseId = state.cases[0].id;
    await InterventionCasesService.setFollowUp(caseId, "2020-01-01T00:00:00.000Z", adminActor);
    assert.equal(isInterventionCaseOverdue(state.cases[0], new Date("2026-01-01")), true);
    await InterventionCasesService.transitionStatus(caseId, "IN_PROGRESS", adminActor);
    await InterventionCasesService.transitionStatus(caseId, "RESOLVED", adminActor);
    assert.equal(isInterventionCaseOverdue(state.cases[0], new Date("2026-01-01")), false);
    assert.equal(state.cases[0].latestBusinessStatus, "HIGH_RISK");
    await InterventionCasesService.setFollowUp(caseId, null, adminActor);
    const followEvents = state.events.filter((event) => event.eventType === "FOLLOW_UP_SCHEDULED");
    assert.equal(followEvents.length, 2);
    assert.equal(followEvents[1].details.cleared, true);
  } finally {
    cleanup();
  }
});

test("faculty assignment validates permission, advisor role, exact class-term, and appends reassignment", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const facultyActor: Actor = {
    userId: "faculty-user",
    username: "faculty",
    fullName: "Faculty",
    grants: [
      { role: "faculty_manager", scope: "faculty", permission: "academic_warning.read" },
      { role: "faculty_manager", scope: "faculty", permission: "academic_warning.case.assign" },
    ],
  };
  const advisorB = "77777777-7777-4777-8777-777777777777";
  const nonAdvisor = "88888888-8888-4888-8888-888888888888";
  try {
    state.lecturers.push({ userId: facultyActor.userId, facultyCode: "FAC-A" });
    state.programs.push({ id: "program-a", s_faculty_code: "FAC-A", deletedAt: null, isActive: true });
    addRun(state, "assign-run", [{ studentId: IDS.studentA, classId: IDS.classA, status: "HIGH_RISK" }], "program-a");
    await InterventionCasesService.syncInterventionCasesForRun("assign-run");
    const caseId = state.cases[0].id;
    state.users.push(
      { id: IDS.advisor, fullName: "Advisor A", isActive: true, deletedAt: null },
      { id: advisorB, fullName: "Advisor B", isActive: true, deletedAt: null },
      { id: nonAdvisor, fullName: "Not Advisor", isActive: true, deletedAt: null },
    );
    state.userRoles.push({ userId: IDS.advisor, roleId: "advisor-role" });
    state.assignments.push({
      id: "assignment-a",
      userId: IDS.advisor,
      classId: IDS.classA,
      academicTermId: IDS.term,
      status: "active",
      revokedAt: null,
    });
    await InterventionCasesService.assign(caseId, IDS.advisor, facultyActor);
    assert.equal(state.cases[0].assignedUserId, IDS.advisor);
    assert.equal(state.events.at(-1)?.eventType, "ASSIGNED");

    const assigned = structuredClone({ cases: state.cases, events: state.events });
    for (const inactive of [{ isActive: false, deletedAt: null }, { isActive: true, deletedAt: new Date() }]) {
      Object.assign(state.roles[0], inactive);
      await assert.rejects(InterventionCasesService.assign(caseId, IDS.advisor, facultyActor),
        (error: unknown) => error instanceof ApiError && error.code === "INVALID_ASSIGNEE");
      assert.deepEqual({ cases: state.cases, events: state.events }, assigned);
    }
    Object.assign(state.roles[0], { isActive: true, deletedAt: null });

    await assert.rejects(
      InterventionCasesService.assign(caseId, nonAdvisor, facultyActor),
      (error: unknown) => error instanceof ApiError && error.code === "INVALID_ASSIGNEE",
    );
    state.userRoles.push({ userId: advisorB, roleId: "advisor-role" });
    state.assignments.push({
      id: "assignment-wrong",
      userId: advisorB,
      classId: IDS.classB,
      academicTermId: IDS.term,
      status: "active",
      revokedAt: null,
    });
    await assert.rejects(
      InterventionCasesService.assign(caseId, advisorB, facultyActor),
      (error: unknown) => error instanceof ApiError && error.code === "INVALID_ASSIGNEE",
    );
    state.assignments.at(-1).classId = IDS.classA;
    await InterventionCasesService.assign(caseId, advisorB, facultyActor);
    assert.equal(state.cases[0].assignedUserId, advisorB);
    assert.equal(state.events.at(-1)?.eventType, "REASSIGNED");
    assert.equal(state.events.at(-1)?.details.previousAssignedUserId, IDS.advisor);
  } finally {
    cleanup();
  }
});

async function twoStudentsOneBackToNormal(state: MemoryState) {
  addRun(state, "closable-risk", [{ studentId: IDS.studentA, status: "HIGH_RISK" }, { studentId: IDS.studentB, status: "MONITORING" }]);
  await InterventionCasesService.syncInterventionCasesForRun("closable-risk");
  addRun(state, "closable-normal", [{ studentId: IDS.studentA, status: "PARTIAL_NO_RISK" }, { studentId: IDS.studentB, status: "MONITORING" }]);
  await InterventionCasesService.syncInterventionCasesForRun("closable-normal");
  return {
    back: state.cases.find(row => row.studentId === IDS.studentA),
    warned: state.cases.find(row => row.studentId === IDS.studentB),
  };
}

test("an open case whose student is back to normal waits in its own view and stays reachable", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const page = { page: 1, pageSize: 20 };
  const ids = (result: { items: Array<{ caseId: string }> }) => result.items.map(row => row.caseId).sort();
  try {
    const { back, warned } = await twoStudentsOneBackToNormal(state);
    assert.deepEqual(ids(await InterventionCasesService.list(page, adminActor)), [warned.id]);
    assert.deepEqual(ids(await InterventionCasesService.list({ ...page, view: "closable" }, adminActor)), [back.id]);
    assert.deepEqual(ids(await InterventionCasesService.list({ ...page, view: "all" }, adminActor)), [back.id, warned.id].sort());
    const summary = await InterventionCasesService.summary(adminActor, { academicTermId: "previous-term" });
    assert.equal(summary.closable, 1, "the waiting count covers every term");
    back.status = "RESOLVED";
    assert.deepEqual(ids(await InterventionCasesService.list({ ...page, view: "closable" }, adminActor)), []);
    assert.deepEqual(ids(await InterventionCasesService.list({ ...page, view: "all" }, adminActor)), [back.id, warned.id].sort());
    assert.equal((await InterventionCasesService.summary(adminActor)).closable, 0);
  } finally { cleanup(); }
});

test("a case may be closed straight away only once its student is back to normal", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const refused = (error: unknown) => error instanceof ApiError && error.code === "INVALID_STATUS_TRANSITION";
  try {
    const { back, warned } = await twoStudentsOneBackToNormal(state);
    await assert.rejects(InterventionCasesService.transitionStatus(warned.id, "RESOLVED", adminActor), refused);
    assert.equal(warned.status, "OPEN");
    await InterventionCasesService.transitionStatus(back.id, "RESOLVED", adminActor);
    assert.equal(back.status, "RESOLVED");
    assert.ok(back.resolvedAt instanceof Date);
    assert.equal(state.events.filter(event => event.warningActionId === back.id && event.eventType === "CASE_RESOLVED").length, 1);
    back.status = "ESCALATED";
    await InterventionCasesService.transitionStatus(back.id, "RESOLVED", adminActor);
    assert.equal(back.status, "RESOLVED");
  } finally { cleanup(); }
});

test("an activity cannot be dated in the future", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "run-future", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("run-future");
    const caseId = state.cases[0].id;
    const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
    await assert.rejects(InterventionCasesService.recordIntervention(caseId, { interventionType: "CONTACT", occurredAt: at(60) }, adminActor),
      (error: unknown) => error instanceof ApiError && error.code === "FUTURE_OCCURRED_AT" && error.status === 400);
    assert.equal(state.cases[0].status, "OPEN");
    assert.equal(state.events.filter(event => event.eventType === "INTERVENTION_RECORDED").length, 0);
    await InterventionCasesService.recordIntervention(caseId, { interventionType: "CONTACT", occurredAt: at(2) }, adminActor);
    assert.equal(state.cases[0].status, "IN_PROGRESS");
  } finally { cleanup(); }
});

test("the current queue orders by level and explains each page row", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const studentC = "77777777-7777-4777-8777-777777777777";
  try {
    state.terms.push({ id: "summer", sTermCode: "HK03", academicYearId: "year", sTermOrder: 3, sIsSummer: true });
    state.users.push({ id: IDS.advisor, fullName: "Advisor A", isActive: true, deletedAt: null });
    state.assignments.push({ id: "assignment-b", userId: IDS.advisor, classId: IDS.classB, academicTermId: "t", status: "active", revokedAt: null, assignedAt: new Date() });
    addRun(state, "ordered", [
      { studentId: IDS.studentA, status: "MONITORING", code: "SV001" },
      { studentId: IDS.studentB, status: "VERIFY_REQUIRED", code: "SV002", classId: IDS.classB },
      { studentId: studentC, status: "HIGH_RISK", code: "SV003" },
    ]);
    await InterventionCasesService.syncInterventionCasesForRun("ordered");
    const reason = (index: number, reasonCode: string, severity: string, title: string, details: object) =>
      state.reasons.push({ studentResultId: `ordered-result-${index}`, reasonCode, severity, title, details });
    reason(2, "B_NEAR", "medium", "Gần ngưỡng GPA", { isNearThreshold: true });
    reason(2, "A_QUIET", "high", "Không chạm ngưỡng", { isThresholdBreached: false, isNearThreshold: false });
    reason(2, "Z_BREACH", "high", "Nợ trên 24 tín chỉ", { isThresholdBreached: true });
    reason(2, "C_REPEAT", "medium", "Gần ngưỡng GPA", { isNearThreshold: true });
    const summary = (studentId: string, academicTermId: string, cumulativeGpa4: number) =>
      state.summaries.push({ studentId, academicTermId, cumulativeGpa4, sProgramCode: "program-a" });
    summary(studentC, IDS.term, 1.52); summary(studentC, "summer", 1.71);
    summary(IDS.studentB, IDS.term, 1.8); summary(IDS.studentB, "summer", 1.7);
    summary(IDS.studentA, IDS.term, 1.9);

    const first = await InterventionCasesService.list({ page: 1, pageSize: 2 }, adminActor);
    assert.deepEqual(first.items.map(item => item.latestBusinessStatus), ["HIGH_RISK", "VERIFY_REQUIRED"]);
    assert.deepEqual(first.items[0].reasons, ["Nợ trên 24 tín chỉ", "Gần ngưỡng GPA"]);
    assert.deepEqual(first.items.map(item => item.advisorName), [null, "Advisor A"]);
    assert.deepEqual(first.items.map(item => item.afterSummer), ["Sau hè: GPA tích lũy 1,52 → 1,71", null]);
    const second = await InterventionCasesService.list({ page: 2, pageSize: 2 }, adminActor);
    assert.deepEqual([second.items[0].latestBusinessStatus, second.items[0].reasons, second.items[0].afterSummer], ["MONITORING", [], null]);
    // Other views keep the class and name order.
    const all = await InterventionCasesService.list({ page: 1, pageSize: 20, view: "all" }, adminActor);
    assert.deepEqual(all.items.map(item => item.student.studentCode), ["SV001", "SV003", "SV002"]);
  } finally { cleanup(); }
});

test("the student panel lists the reasons in the same order as the list, the most serious first", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "panel", [{ studentId: IDS.studentA, status: "HIGH_RISK", code: "SV001" }]);
    await InterventionCasesService.syncInterventionCasesForRun("panel");
    const reason = (reasonCode: string, severity: string) =>
      state.reasons.push({ studentResultId: state.results[0].id, reasonCode, severity, title: reasonCode, details: { isThresholdBreached: true } });
    reason("A_MEDIUM", "medium"); reason("B_LOW", "low"); reason("C_HIGH", "high");

    const detail = await InterventionCasesService.getDetail(state.cases[0].id, adminActor);
    const list = await InterventionCasesService.list({ page: 1, pageSize: 5 }, adminActor);
    assert.deepEqual(detail.currentWarning?.reasons.map(item => item.title), ["C_HIGH", "A_MEDIUM", "B_LOW"]);
    assert.deepEqual(list.items[0].reasons, ["C_HIGH", "A_MEDIUM", "B_LOW"]);
  } finally { cleanup(); }
});

test("the student panel marks a warning chain saved under a threshold that has since moved", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const restore: Array<() => void> = [];
  try {
    addRun(state, "chain", [{ studentId: IDS.studentA, status: "HIGH_RISK", code: "SV001" }]);
    await InterventionCasesService.syncInterventionCasesForRun("chain");
    state.reasons.push({ studentResultId: state.results[0].id, reasonCode: "ACADEMIC_WARNING_SEQUENCE_REVIEW", severity: "high", title: "Chuỗi",
      details: { ruleCode: "ACADEMIC_WARNING_SEQUENCE_REVIEW", observedValue: 3, thresholdValue: 3, isThresholdBreached: true } });
    restore.push(
      mockMethod(prisma.academicWarningRun, "findFirst", async () => ({ assessmentAcademicTermId: "term-1" })),
      mockMethod(prisma.academicTerm, "findFirst", async () => ({ academicYearId: "year-1", sTermOrder: 2 })),
      mockMethod(prisma.academicYear, "findFirst", async () => ({ sYearCode: "2025-2026" })),
      mockMethod(prisma.trainingProgram, "findFirst", async () => ({ sStudyType: "Chính quy" })),
    );
    const details = (await InterventionCasesService.getDetail(state.cases[0].id, adminActor)).currentWarning?.reasons[0].details;
    assert.deepEqual([details?.thresholdValue, details?.currentThresholdValue], [3, 2]);
  } finally { restore.reverse().forEach((undo) => undo()); cleanup(); }
});

test("within one level the queue puts more reasons first, then class and name", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const studentC = "77777777-7777-4777-8777-777777777777";
  try {
    addRun(state, "weight", [
      { studentId: IDS.studentA, status: "HIGH_RISK", code: "SV001" },
      { studentId: IDS.studentB, status: "HIGH_RISK", code: "SV002" },
      { studentId: studentC, status: "HIGH_RISK", code: "SV003" },
    ]);
    await InterventionCasesService.syncInterventionCasesForRun("weight");
    const reason = (index: number, title: string, details: object = { isThresholdBreached: true }) =>
      state.reasons.push({ studentResultId: `weight-result-${index}`, reasonCode: title, severity: "high", title, details });
    reason(0, "A");
    reason(1, "A"); reason(1, "B", { isNearThreshold: true });
    // A rule that is neither breached nor close is not shown, so it does not count.
    reason(2, "A"); reason(2, "Quiet", { isThresholdBreached: false });
    const codes = [];
    for (const page of [1, 2, 3]) codes.push((await InterventionCasesService.list({ page, pageSize: 1 }, adminActor)).items[0].student.studentCode);
    assert.deepEqual(codes, ["SV002", "SV001", "SV003"]);
  } finally { cleanup(); }
});

test("the queue can be read by class and name instead of by seriousness", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "byname", [
      { studentId: IDS.studentA, status: "MONITORING", code: "SV001", name: "Nguyen An" },
      { studentId: IDS.studentB, status: "HIGH_RISK", code: "SV002", name: "Tran Binh" },
    ]);
    await InterventionCasesService.syncInterventionCasesForRun("byname");
    const codes = async (sort?: "class") => (await InterventionCasesService.list({ page: 1, pageSize: 5, sort }, adminActor))
      .items.map(item => item.student.studentCode);
    assert.deepEqual(await codes(), ["SV002", "SV001"]);
    assert.deepEqual(await codes("class"), ["SV001", "SV002"]);
  } finally { cleanup(); }
});

const STUCK = "Sinh viên còn cảnh báo hoặc hồ sơ đã hoàn tất.";

test("closing several cases closes only those whose student is back to normal", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    const { back, warned } = await twoStudentsOneBackToNormal(state);
    warned.status = "IN_PROGRESS";
    const result = await InterventionCasesService.closeBackToNormal([back.id, warned.id, back.id], adminActor);
    assert.deepEqual(result, { closed: [back.id], skipped: [{ caseId: warned.id, reason: STUCK }] });
    assert.deepEqual([back.status, warned.status], ["RESOLVED", "IN_PROGRESS"]);
    assert.equal(state.events.filter(event => event.warningActionId === back.id && event.eventType === "CASE_RESOLVED").length, 1);
    assert.deepEqual(await InterventionCasesService.closeBackToNormal([back.id], adminActor), { closed: [], skipped: [{ caseId: back.id, reason: STUCK }] });
  } finally { cleanup(); }
});

test("a case that changes while closing, or belongs to another class, is skipped", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const outsider: Actor = { userId: "other-advisor", username: "other", fullName: "Other", grants: [{ role: "class_advisor", scope: "assigned_classes", permission: "academic_warning.action.update" }] };
  try {
    const { back } = await twoStudentsOneBackToNormal(state);
    const foreign = await InterventionCasesService.closeBackToNormal([back.id], outsider);
    assert.deepEqual([foreign.closed, foreign.skipped[0].reason, back.status], [[], "Không tìm thấy hồ sơ can thiệp.", "OPEN"]);

    const restore = mockMethod(prisma, "$transaction", async (callback: any) => callback({ warningAction: { updateMany: async () => ({ count: 0 }) } }));
    const changed = await InterventionCasesService.closeBackToNormal([back.id], adminActor);
    assert.match(changed.skipped[0].reason, /vừa được người khác thay đổi/);
    restore();

    // A fault that is not about this case is not hidden among the skipped ones.
    const broken = mockMethod(prisma, "$transaction", async () => { throw new Error("database unavailable"); });
    await assert.rejects(InterventionCasesService.closeBackToNormal([back.id], adminActor), /database unavailable/);
    broken();
  } finally { cleanup(); }
});

test("a new warning that arrives after the list was shown keeps the case open", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    const { back } = await twoStudentsOneBackToNormal(state);
    back.status = "IN_PROGRESS";
    back.latestBusinessStatus = "HIGH_RISK";
    const result = await InterventionCasesService.closeBackToNormal([back.id], adminActor);
    assert.deepEqual([result.closed, back.status], [[], "IN_PROGRESS"]);
  } finally { cleanup(); }
});

test("the summary names classes without an advisor to those who can appoint one", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const students = mockMethod(prisma.student, "findMany", async ({ where }: any) =>
    JSON.stringify(where).includes("studySuspensions") ? [{ sClassStudentId: "CLASS-A" }, { sClassStudentId: "CLASS-B" }, { sClassStudentId: "CLASS-B" }] : []);
  try {
    state.users.push({ id: IDS.advisor, fullName: "Advisor A", isActive: true, deletedAt: null });
    state.assignments.push({ id: "active", userId: IDS.advisor, classId: IDS.classA, academicTermId: "t", status: "active", revokedAt: null },
      { id: "revoked", userId: "someone", classId: IDS.classB, academicTermId: "t", status: "revoked", revokedAt: new Date() });
    assert.deepEqual((await InterventionCasesService.summary(adminActor)).classesWithoutAdvisor, [{ classCode: "CLASS-B", studentCount: 2 }]);
    const advisor: Actor = { userId: IDS.advisor, username: "advisor", fullName: "Advisor", grants: [{ role: "class_advisor", scope: "assigned_classes", permission: "academic_warning.read" }] };
    assert.equal("classesWithoutAdvisor" in await InterventionCasesService.summary(advisor), false);
  } finally { students(); cleanup(); }
});

test("history keeps the student's name when the saved warning result is gone, without widening anyone's scope", async () => {
  const state = createMemoryState();
  const restore = installMemoryDatabase(state);
  try {
    addRun(state, "lost", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("lost");
    Object.assign(state.cases[0], { status: "RESOLVED", resolvedAt: new Date("2026-09-30") });
    state.results.length = 0;
    state.assignments.push({ userId: IDS.advisor, classId: IDS.classA, status: "active", revokedAt: null });
    const lookup = mockMethod(prisma.student, "findMany", async ({ select }: any) => select?.sFullName
      ? [{ id: IDS.studentA, sStudentId: "SV-1", sFullName: "Student 1", sClassStudentId: "CLASS-A" }] : []);
    try {
      const filters = { page: 1, pageSize: 20, view: "history" as const };
      const [row] = (await InterventionCasesService.list(filters, adminActor)).items;
      assert.deepEqual([row.student.studentCode, row.student.fullName, row.student.classCode], ["SV-1", "Student 1", "CLASS-A"]);
      assert.equal((await InterventionCasesService.list({ ...filters, search: "student 1" }, adminActor)).total, 1);
      const advisor: Actor = { userId: IDS.advisor, username: "advisor", fullName: "Advisor",
        grants: [{ role: "class_advisor", scope: "assigned_classes", permission: "academic_warning.read" }] };
      assert.equal((await InterventionCasesService.list(filters, advisor)).total, 0);
    } finally { lookup(); }
  } finally { restore(); }
});

test("the student overview lists each support episode with its dates", async () => {
  const opened = new Date("2026-10-11T05:00:00Z"), earlier = new Date("2026-09-29T05:00:00Z"), closed = new Date("2026-10-09T05:00:00Z");
  const cases = [
    { id: "case-2", status: "OPEN", createdAt: opened, resolvedAt: null },
    { id: "case-1", status: "RESOLVED", createdAt: earlier, resolvedAt: closed },
  ];
  const restore = [
    mockMethod(prisma.student, "findFirst", async () => ({ id: IDS.studentA })),
    mockMethod(prisma.academicWarningStudentResult, "findMany", async () => []),
    mockMethod(prisma.warningAction, "findMany", async ({ where }: any) => where.caseType === "EARLY_WARNING_CASE" ? cases : []),
    mockMethod(prisma.warningActionEvent, "findMany", async () => []),
    mockMethod(prisma.academicTerm, "findMany", async () => []),
    mockMethod(prisma.academicYear, "findMany", async () => []),
  ];
  try {
    const overview = await AcademicWarningsService.getStudentOverview(IDS.studentA);
    assert.deepEqual(overview?.interventionEpisodes, [
      { caseId: "case-2", status: "OPEN", openedAt: opened, resolvedAt: null },
      { caseId: "case-1", status: "RESOLVED", openedAt: earlier, resolvedAt: closed },
    ]);
  } finally { restore.reverse().forEach((undo) => undo()); }
});

test("a saved sequence reason says when the dismissal threshold has since moved", async () => {
  const runs = [{ id: "run-1", assessmentAcademicTermId: "term-1", status: "completed", runMode: "OFFICIAL" }];
  const result = { id: "result-1", studentId: IDS.studentA, runId: "run-1", sProgramCode: "P1", businessStatus: "MONITORING", dataError: null, createdAt: new Date("2026-11-26T00:00:00Z") };
  const sequenceReason = (thresholdValue: number) => ({ id: "reason-1", reasonCode: "ACADEMIC_WARNING_SEQUENCE_REVIEW", severity: "high", title: null, sourceType: null, sourceId: null,
    details: { ruleCode: "ACADEMIC_WARNING_SEQUENCE_REVIEW", observedValue: 3, thresholdValue } });
  const cases: Array<[year: string, order: number, studyType: string, stored: number, current: number | undefined]> = [
    ["2025-2026", 2, "Chính quy", 3, 2],
    ["2025-2026", 2, "Chính quy", 2, undefined],
    ["2024-2025", 1, "Chính quy", 3, undefined],
    ["2025-2026", 2, "Vừa làm vừa học", 3, undefined],
  ];
  for (const [year, order, studyType, stored, current] of cases) {
    const restore = [
      mockMethod(prisma.student, "findFirst", async () => ({ id: IDS.studentA })),
      mockMethod(prisma.academicWarningStudentResult, "findMany", async () => [result]),
      mockMethod(prisma.academicWarningRun, "findMany", async () => runs),
      mockMethod(prisma.academicTerm, "findMany", async () => [{ id: "term-1", academicYearId: "year-1", sTermOrder: order, sIsSummer: false, sTermCode: `HK0${order}`, sTermName: "" }]),
      mockMethod(prisma.academicYear, "findMany", async () => [{ id: "year-1", sYearCode: year }]),
      mockMethod(prisma.trainingProgram, "findFirst", async () => ({ sStudyType: studyType })),
      mockMethod(prisma.academicWarningReason, "findMany", async () => [sequenceReason(stored)]),
      mockMethod(prisma.warningAction, "findMany", async () => []),
      mockMethod(prisma.warningActionEvent, "findMany", async () => []),
    ];
    try {
      const overview = await AcademicWarningsService.getStudentOverview(IDS.studentA);
      const details = overview?.warningReasons[0].details as Record<string, unknown>;
      assert.equal(details.currentThresholdValue, current, `${year} ${order} ${studyType} ${stored}`);
      assert.equal(details.thresholdValue, stored, "the saved value is kept");
    } finally { restore.reverse().forEach((undo) => undo()); }
  }
});

const advisorOfA: Actor = {
  userId: IDS.advisor, username: "advisor", fullName: "Advisor A",
  grants: [{ role: "class_advisor", scope: "assigned_classes", permission: "academic_warning.update" }],
};
const sequenceReason = (resultId: string, explanation: string) => ({ studentResultId: resultId, reasonCode: "ACADEMIC_WARNING_SEQUENCE_REVIEW", severity: "high",
  title: "Cảnh báo học vụ liên tiếp", details: { ruleCode: "ACADEMIC_WARNING_SEQUENCE_REVIEW", explanation, isThresholdBreached: true } });

test("one tap marks the student contacted, the tap can be undone, and a student not yet contacted comes first", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const cleanupCreate = mockMethod(prisma.warningActionEvent, "create", async ({ data }: any) => {
    const row = { id: `event-${state.events.length + 1}`, createdAt: new Date(Date.UTC(2026, 11, 6, 8, state.events.length)), ...data };
    state.events.push(row);
    return row;
  });
  try {
    state.assignments.push({ id: "assignment-a", userId: IDS.advisor, classId: IDS.classA, academicTermId: "t", status: "active", revokedAt: null });
    state.users.push({ id: IDS.advisor, fullName: "Advisor A", isActive: true, deletedAt: null });
    addRun(state, "contact-run", [
      { studentId: IDS.studentA, status: "HIGH_RISK", code: "SV001" },
      { studentId: IDS.studentB, status: "HIGH_RISK", code: "SV002" },
    ]);
    await InterventionCasesService.syncInterventionCasesForRun("contact-run");
    const [first, second] = state.cases;
    const order = async () => (await InterventionCasesService.list({ page: 1, pageSize: 20 }, advisorOfA)).items.map(item => [item.student.studentCode, item.contactedAt !== null, item.contactedByName]);
    assert.deepEqual(await order(), [["SV001", false, null], ["SV002", false, null]]);
    const done = await InterventionCasesService.setContacted(first.id, true, advisorOfA);
    assert.equal(done.contacted, true);
    assert.deepEqual(await order(), [["SV002", false, null], ["SV001", true, "Advisor A"]]);
    assert.equal((await InterventionCasesService.list({ page: 1, pageSize: 20, contacted: true }, advisorOfA)).total, 1);
    assert.equal((await InterventionCasesService.summary(advisorOfA)).contacted, 1);
    // A second tap changes nothing; the undo takes the mark back.
    await InterventionCasesService.setContacted(first.id, true, advisorOfA);
    assert.equal(state.events.filter(event => event.eventType === "CONTACTED").length, 1);
    await InterventionCasesService.setContacted(first.id, false, advisorOfA);
    assert.deepEqual(await order(), [["SV001", false, null], ["SV002", false, null]]);
    // The same term assessed again keeps a contact; a new term starts everyone again.
    await InterventionCasesService.setContacted(second.id, true, advisorOfA);
    addRun(state, "contact-run-again", [{ studentId: IDS.studentB, status: "HIGH_RISK", code: "SV002" }]);
    await InterventionCasesService.syncInterventionCasesForRun("contact-run-again");
    assert.equal((await InterventionCasesService.list({ page: 1, pageSize: 20, contacted: true }, advisorOfA)).total, 1);
    addRun(state, "contact-next-term", [{ studentId: IDS.studentB, status: "HIGH_RISK", code: "SV002" }]);
    state.runs.get("contact-next-term").assessmentAcademicTermId = "next-term";
    state.terms.push({ id: "next-term", sTermCode: "HK01", academicYearId: "next-year", sTermOrder: 1, sIsSummer: false });
    await InterventionCasesService.syncInterventionCasesForRun("contact-next-term");
    assert.equal((await InterventionCasesService.list({ page: 1, pageSize: 20, contacted: true }, advisorOfA)).total, 0);
  } finally { cleanupCreate(); cleanup(); }
});

test("only the class advisor and an administrator may tap contacted; the faculty board and another class's advisor may not", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const cleanupCreate = mockMethod(prisma.warningActionEvent, "create", async ({ data }: any) => { state.events.push({ id: `e${state.events.length}`, createdAt: new Date(), ...data }); return state.events.at(-1); });
  try {
    state.assignments.push({ id: "assignment-b", userId: IDS.advisor, classId: IDS.classB, academicTermId: "t", status: "active", revokedAt: null });
    addRun(state, "contact-scope", [{ studentId: IDS.studentA, classId: IDS.classA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("contact-scope");
    const caseId = state.cases[0].id;
    const board: Actor = { userId: "board", username: "board", fullName: "Board", grants: [{ role: "faculty_manager", scope: "faculty", permission: "academic_warning.read" }] };
    for (const actor of [board, advisorOfA]) {
      await assert.rejects(InterventionCasesService.setContacted(caseId, true, actor), (error: unknown) => error instanceof ApiError && error.status === 404);
    }
    assert.equal((await InterventionCasesService.setContacted(caseId, true, adminActor)).contacted, true);
    state.cases[0].status = "RESOLVED";
    await assert.rejects(InterventionCasesService.setContacted(caseId, false, adminActor), (error: unknown) => error instanceof ApiError && error.status === 409);
  } finally { cleanupCreate(); cleanup(); }
});

test("one list holds warned students and those who only have something to follow in the term in progress", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const studentC = "77777777-7777-4777-8777-777777777777";
  const studentD = "88888888-8888-4888-8888-888888888888";
  const signal = (code: string, level: "URGENT" | "ATTENTION" | "NOTE") => ({ code: code as never, level, text: code });
  const row = (studentId: string, studentCode: string, classId: string, signals: ReturnType<typeof signal>[]) => ({
    studentId, studentCode, fullName: studentCode, classId, classCode: classId === IDS.classA ? "CLASS-A" : "CLASS-B",
    level: signals[0]?.level ?? null, signals, forecast: null,
  });
  const term = { label: "HK01 2026-2027", rows: [
    row(IDS.studentA, "SV001", IDS.classA, [signal("CHAIN_DISMISSAL", "URGENT"), signal("NO_REGISTRATION", "ATTENTION"), signal("DEBT_NEAR_LIMIT", "NOTE")]),
    row(IDS.studentB, "SV002", IDS.classB, [signal("DEBT_NOT_REGISTERED", "NOTE")]),
    row(studentC, "SV003", IDS.classA, [signal("NO_REGISTRATION", "ATTENTION")]),
    row(studentD, "SV004", IDS.classA, [signal("UNDER_MIN", "NOTE")]),
  ] };
  try {
    addRun(state, "one-list", [
      { studentId: IDS.studentA, status: "HIGH_RISK", code: "SV001" },
      { studentId: IDS.studentB, classId: IDS.classB, status: "MONITORING", code: "SV002" },
      { studentId: studentC, status: "NORMAL", code: "SV003" },
    ]);
    await InterventionCasesService.syncInterventionCasesForRun("one-list");
    const list = (filters: Record<string, unknown> = {}) => InterventionCasesService.list({ page: 1, pageSize: 20, ...filters }, adminActor, term);
    const codes = async (filters: Record<string, unknown> = {}) => (await list(filters)).items.map(item => item.student.studentCode);

    const all = await list();
    // A student with notes only and no warning is not somebody to contact.
    assert.deepEqual(all.items.map(item => [item.student.studentCode, item.caseless, item.latestBusinessStatus]),
      [["SV001", false, "HIGH_RISK"], ["SV003", true, "MONITORING"], ["SV002", false, "MONITORING"]]);
    assert.equal(all.total, 3);
    // The debt total repeats a warning reason; the chain stays while the saved result does not show it.
    assert.deepEqual(all.items[0].thisTerm.map(item => item.code), ["CHAIN_DISMISSAL", "NO_REGISTRATION"]);
    assert.deepEqual([all.inTerm?.label, all.inTerm?.only, all.inTerm?.codeCounts.NO_REGISTRATION, all.inTerm?.codeCounts.UNDER_MIN], ["HK01 2026-2027", 1, 2, 1]);

    assert.deepEqual(await codes({ signal: "NO_REGISTRATION" }), ["SV001", "SV003"]);
    assert.deepEqual(await codes({ signal: "CHAIN" }), ["SV001"]);
    assert.deepEqual(await codes({ signal: "UNDER_MIN" }), ["SV004"]);
    assert.deepEqual(await codes({ businessStatus: "MONITORING" }), ["SV003", "SV002"]);
    assert.deepEqual(await codes({ classId: "CLASS-B" }), ["SV002"]);
    assert.deepEqual(await codes({ search: "sv003" }), ["SV003"]);
    // Only a warning case can be marked, so the contact and dismissal filters list cases.
    assert.deepEqual(await codes({ contacted: false }), ["SV001", "SV002"]);
    assert.deepEqual(await codes({ dismissal: "ANY" }), []);

    const without = await InterventionCasesService.list({ page: 1, pageSize: 20 }, adminActor);
    assert.deepEqual([without.total, without.inTerm], [2, null]);
  } finally { cleanup(); }
});

test("the dismissal group is split into decided and expected, in the filter, the counts and the class table", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const studentC = "77777777-7777-4777-8777-777777777777";
  try {
    state.assignments.push({ id: "assignment-a", userId: IDS.advisor, classId: IDS.classA, academicTermId: "t", status: "active", revokedAt: null });
    state.users.push({ id: IDS.advisor, fullName: "Advisor A", isActive: true, deletedAt: null });
    const board: Actor = { userId: "board", username: "board", fullName: "Board", grants: [{ role: "faculty_manager", scope: "faculty", permission: "academic_warning.read" }] };
    state.lecturers.push({ userId: "board", facultyCode: "CNTT" });
    state.programs.push({ id: "program-a", s_faculty_code: "CNTT", deletedAt: null, isActive: true });
    addRun(state, "dismissal-run", [
      { studentId: IDS.studentA, status: "HIGH_RISK", code: "SV001" },
      { studentId: IDS.studentB, status: "HIGH_RISK", code: "SV002" },
      { studentId: studentC, status: "MONITORING", code: "SV003" },
    ]);
    await InterventionCasesService.syncInterventionCasesForRun("dismissal-run");
    state.reasons.push(sequenceReason("dismissal-run-result-0", "Chuỗi cảnh báo: 2 lần theo quyết định. Thuộc diện buộc thôi học, cần xét."),
      sequenceReason("dismissal-run-result-1", "Chuỗi cảnh báo: 1 lần theo quyết định + 1 dự kiến. Dự kiến thuộc diện buộc thôi học nếu tính cả kỳ chưa có quyết định."));
    const codes = async (dismissal?: "ANY" | "DECIDED" | "EXPECTED") =>
      (await InterventionCasesService.list({ page: 1, pageSize: 20, dismissal }, board)).items.map(item => item.student.studentCode);
    assert.deepEqual(await codes("DECIDED"), ["SV001"]);
    assert.deepEqual(await codes("EXPECTED"), ["SV002"]);
    assert.deepEqual(await codes("ANY"), ["SV001", "SV002"]);
    // The decided come before the expected, then the rest.
    assert.deepEqual(await codes(), ["SV001", "SV002", "SV003"]);
    const summary = await InterventionCasesService.summary(board, { academicTermId: IDS.term });
    assert.deepEqual(summary.dismissal, { decided: 1, expected: 1 });
    assert.deepEqual(summary.byClass?.map(group => [group.classCode, group.total, group.decided, group.expected, group.highRisk, group.monitoring, group.contacted, group.advisorName]),
      [["CLASS-A", 3, 1, 1, 2, 1, 0, "Advisor A"]]);
  } finally { cleanup(); }
});
