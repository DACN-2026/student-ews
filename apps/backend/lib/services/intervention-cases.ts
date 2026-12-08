import { compareStudentOrder } from "../student-list-order";
import { compareAcademicTerms, type AcademicTermLinkInput } from "../academic-terms";
import { monitoredStudentResultWhere, assertStudentSupportAllowed, studentIsInClass, studentSuspension, suspensionWhere } from "../student-monitoring-scope";
import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { regulatoryAssessment } from "./warning-regulatory-assessment";
import { hasPermission, type Actor } from "@/lib/auth/types";
import { normalizeWarningBusinessStatus } from "./academic-warning-rules";
import { ApiError } from "@/lib/utils/api-error";
import { loadWarningActionHistory } from "./warning-action-history";
import { loadClassAdvisorNames, loadClassesWithoutAdvisor } from "./class-advisors";
import {
  assertWarningActionTransition,
  parseWarningActionStatus,
  type WarningActionStatus,
} from "@/lib/services/warning-actions";

import { EARLY_WARNING_CASE_TYPE } from "@/lib/services/warning-case-types";
import { withCurrentThreshold, withoutRepeatedSignals } from "@/lib/services/warning-reason-display";
import { sequenceThreshold } from "./academic-standing-rules";
import { CONTACT_EVENT_TYPES, currentContact } from "./intervention-contact";
import { dismissalStanding } from "./warning-dismissal";
import { visibleTermSignals, type StudentSignals } from "./term-signals";
import type { SignalCode } from "../academic-timeline/term-signals";
export { EARLY_WARNING_CASE_TYPE } from "@/lib/services/warning-case-types";
export const ACTIVE_INTERVENTION_STATUSES = ["OPEN", "IN_PROGRESS", "ESCALATED", "REOPENED"] as const;
/** current: cần can thiệp · closable: còn mở nhưng sinh viên đã hết cảnh báo · all: hồ sơ hiện hành ở mọi mức · history: đã hoàn tất. */
const QUEUE_VIEWS = ["current", "closable", "all", "history"] as const;
/** A clock slightly ahead of the server's is still accepted. */
const CLOCK_SKEW_MS = 5 * 60_000;
export const INTERVENTION_TRIGGER_STATUSES = ["MONITORING", "HIGH_RISK", "VERIFY_REQUIRED"] as const;
export const INTERVENTION_TYPES = [
  "REMINDER",
  "DIRECT_COUNSELING",
  "CONTACT",
  "STUDY_PLAN_GUIDANCE",
  "OTHER",
] as const;
export const WARNING_ACTION_EVENT_TYPES = [
  "CASE_CREATED",
  "WARNING_DETECTED",
  "RISK_STATUS_CHANGED",
  "ASSIGNED",
  "REASSIGNED",
  "STATUS_CHANGED",
  "NOTE_ADDED",
  "INTERVENTION_RECORDED",
  "FOLLOW_UP_SCHEDULED",
  "CASE_RESOLVED",
  "CASE_REOPENED",
  "CONTACTED",
  "CONTACT_UNDONE",
] as const;

export type InterventionType = (typeof INTERVENTION_TYPES)[number];
export type WarningBusinessStatus = "NORMAL" | "PARTIAL_NO_RISK" | "MONITORING" | "HIGH_RISK" | "VERIFY_REQUIRED" | "INSUFFICIENT_DATA";

export type InterventionQueueFilters = {
  view?: (typeof QUEUE_VIEWS)[number];
  status?: string;
  businessStatus?: string;
  classId?: string;
  academicTermId?: string;
  overdue?: boolean;
  /** ANY: the dismissal line is reached by decision or by the expected term; or only one of them. */
  dismissal?: "ANY" | "DECIDED" | "EXPECTED";
  contacted?: boolean;
  /** A kind of thing seen in the term in progress; "CHAIN" covers both warning-chain signals. */
  signal?: SignalCode | "CHAIN";
  /** "class": by class and name; otherwise the students to act on come first. */
  sort?: "class";
  search?: string;
  page: number;
  pageSize: number;
};

type SyncResult = {
  runId: string;
  processedResults: number;
  createdCases: number;
  updatedCases: number;
  unchangedResults: number;
};

function isUniqueConstraintError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export function isInterventionTriggerStatus(status: string | null | undefined): status is "MONITORING" | "HIGH_RISK" | "VERIFY_REQUIRED" {
  return INTERVENTION_TRIGGER_STATUSES.includes(status as "MONITORING" | "HIGH_RISK" | "VERIFY_REQUIRED");
}

export function createInterventionEpisodeKey(studentId: string, createdRunId: string) {
  return `${studentId}:${EARLY_WARNING_CASE_TYPE}:${createdRunId}`;
}

export function isInterventionCaseOverdue(
  input: { status: string; nextFollowUpAt: Date | null },
  now = new Date(),
) {
  return input.status !== "RESOLVED" && input.nextFollowUpAt !== null && input.nextFollowUpAt.getTime() < now.getTime();
}

/** Still open, and the newest assessment no longer warns about the student. */
function isBackToNormal(input: { status: string; latestBusinessStatus: string | null }) {
  return input.status !== "RESOLVED" && normalizeWarningBusinessStatus(input.latestBusinessStatus) === "NORMAL";
}

function eventKey(caseId: string, runId: string, eventType: string) {
  return `${caseId}:${runId}:${eventType}`;
}

function parseDateTime(value: Date | string, fieldName: string) {
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new ApiError(`Thời gian nhập vào không hợp lệ (${fieldName}).`, "INVALID_DATE_TIME", 400);
  }
  return parsed;
}

function actorHasRole(actor: Actor, role: string) {
  return actor.grants.some((grant) => grant.role === role);
}

function actorHasScope(actor: Actor, scope: string) {
  return actor.grants.some((grant) => grant.scope === scope);
}

function jsonObject(value: Prisma.JsonValue): Prisma.JsonObject {
  return value !== null && !Array.isArray(value) && typeof value === "object" ? value : {};
}


function validateQueueFilters(filters: Pick<InterventionQueueFilters, "status" | "businessStatus" | "view">) {
  const statuses = ["OPEN", "IN_PROGRESS", "RESOLVED", "ESCALATED", "REOPENED", "ACTIVE_PROCESSING"];
  const businessStatuses = ["NORMAL", "PARTIAL_NO_RISK", "MONITORING", "HIGH_RISK", "VERIFY_REQUIRED", "INSUFFICIENT_DATA", "HIGH_RISK_OR_VERIFY"];
  if (filters.status && !statuses.includes(filters.status)) {
    throw new ApiError(`Trạng thái xử lý không hợp lệ. Giá trị nhận: ${statuses.join(", ")}.`, "INVALID_STATUS", 400);
  }
  if (filters.businessStatus && !businessStatuses.includes(filters.businessStatus)) {
    throw new ApiError(`Mức cảnh báo không hợp lệ. Giá trị nhận: ${businessStatuses.join(", ")}.`, "INVALID_BUSINESS_STATUS", 400);
  }
  if (filters.view && !QUEUE_VIEWS.includes(filters.view)) {
    throw new ApiError(`Kiểu danh sách không hợp lệ. Giá trị nhận: ${QUEUE_VIEWS.join(", ")}.`, "INVALID_FILTER", 400);
  }
}

async function scopedQueueRows(
  actor: Actor,
  filters: Omit<InterventionQueueFilters, "page" | "pageSize"> & { caseId?: string; studentIds?: string[] } = {},
  includeHistorical = false,
) {
  validateQueueFilters(filters);
  const now = new Date();
  const found = await prisma.warningAction.findMany({
    where: {
      caseType: EARLY_WARNING_CASE_TYPE,
      ...(includeHistorical ? {} : await monitoredStudentResultWhere()),
      ...(filters.caseId ? { id: filters.caseId } : {}),
      ...(filters.status ? { status: filters.status === "ACTIVE_PROCESSING" ? { in: ["IN_PROGRESS", "ESCALATED", "REOPENED"] } : filters.status } : {}),
      ...(filters.businessStatus ? { latestBusinessStatus: normalizeWarningBusinessStatus(filters.businessStatus) === "NORMAL"
        ? { in: ["NORMAL", "PARTIAL_NO_RISK"] } : filters.businessStatus === "HIGH_RISK_OR_VERIFY"
          ? { in: ["HIGH_RISK", "VERIFY_REQUIRED"] } : filters.businessStatus } : {}),
      ...(filters.overdue === true ? { status: { not: "RESOLVED" }, nextFollowUpAt: { lt: now } } : {}),
      ...(filters.overdue === false ? {
        OR: [{ status: "RESOLVED" }, { nextFollowUpAt: null }, { nextFollowUpAt: { gte: now } }],
      } : {}),
    },
  });
  // Narrowed here: the monitoring filter above already constrains studentId.
  const wanted = filters.studentIds && new Set(filters.studentIds);
  const cases = wanted ? found.filter(item => wanted.has(item.studentId)) : found;
  if (!cases.length) return [];

  const resultIds = cases.flatMap((item) => item.latestWarningResultId ? [item.latestWarningResultId] : []);
  const runIds = cases.flatMap((item) => item.latestWarningRunId ? [item.latestWarningRunId] : []);
  const [results, runs] = await Promise.all([
    prisma.academicWarningStudentResult.findMany({
      where: { id: { in: resultIds } },
      select: {
        id: true,
        studentId: true,
        classId: true,
        sStudentId: true,
        sStudentName: true,
        sClassName: true,
        sProgramCode: true,
        businessStatus: true,
        ruleResults: true,
        regulatoryCoverage: true,
      },
    }),
    prisma.academicWarningRun.findMany({
      where: { id: { in: runIds } },
      select: { id: true, assessmentAcademicTermId: true, trainingProgramId: true },
    }),
  ]);
  const resultById = new Map(results.map((item) => [item.id, item]));
  const runById = new Map(runs.map((item) => [item.id, item]));
  const classIds = [...new Set(results.flatMap((item) => item.classId ? [item.classId] : []))];
  const classes = classIds.length
    ? await prisma.class.findMany({
        where: { id: { in: classIds }, deletedAt: null },
        select: { id: true, classId: true, className: true },
      })
    : [];
  const classById = new Map(classes.map((item) => [item.id, item]));
  // A case can outlive its saved result; the student record still names the person. Scope never uses it.
  const unnamedIds = cases.flatMap((item) => resultById.has(item.latestWarningResultId || "") ? [] : [item.studentId]);
  const unnamed = unnamedIds.length
    ? await prisma.student.findMany({
        where: { id: { in: unnamedIds } },
        select: { id: true, sStudentId: true, sFullName: true, sClassStudentId: true },
      })
    : [];
  const studentById = new Map(unnamed.map((item) => [item.id, item]));

  const roles = new Set(actor.grants.map((grant) => grant.role));
  const global = roles.has("admin") || actorHasScope(actor, "system") || actorHasScope(actor, "all_students");
  const advisor = roles.has("class_advisor") && actorHasScope(actor, "assigned_classes");
  const facultyManager = roles.has("faculty_manager") && actorHasScope(actor, "faculty");
  const [advisorAssignments, facultyPrograms] = await Promise.all([
    advisor
      ? prisma.classAdvisorAssignment.findMany({
          where: { userId: actor.userId, status: "active", revokedAt: null },
          select: { classId: true },
        })
      : [],
    facultyManager
      ? prisma.lecturerProfile.findUnique({
          where: { userId: actor.userId },
          select: { facultyCode: true },
        }).then((lecturer) => lecturer?.facultyCode
          ? prisma.trainingProgram.findMany({
              where: { s_faculty_code: lecturer.facultyCode, deletedAt: null, isActive: true },
              select: { id: true },
            })
          : [])
      : [],
  ]);
  // Một phân công GVCN/CVHT đang hoạt động xác định trách nhiệm đối với lớp.
  // Học kỳ trên bản ghi phân công là thời điểm quản lý hiện tại, không phải
  // điều kiện để ẩn các hồ sơ cảnh báo đã phát sinh ở học kỳ trước của lớp đó.
  const advisorClassIds = new Set(advisorAssignments.map((item) => item.classId));
  const facultyProgramIds = new Set(facultyPrograms.map((item) => item.id));
  const search = filters.search?.trim().toLocaleLowerCase("vi") || "";

  return cases.flatMap((interventionCase) => {
    const result = interventionCase.latestWarningResultId
      ? resultById.get(interventionCase.latestWarningResultId)
      : undefined;
    const run = interventionCase.latestWarningRunId
      ? runById.get(interventionCase.latestWarningRunId)
      : undefined;
    const studentClass = result?.classId ? classById.get(result.classId) : undefined;
    const record = result ? undefined : studentById.get(interventionCase.studentId);
    const studentCode = result?.sStudentId || record?.sStudentId || null;
    const fullName = result?.sStudentName || record?.sFullName || null;
    const inScope = global || Boolean(
      result && run && (
        (advisor && result.classId && advisorClassIds.has(result.classId)) ||
        (facultyManager && facultyProgramIds.has(run.trainingProgramId))
      ),
    );
    if (!inScope) return [];
    if (filters.classId && result?.classId !== filters.classId && studentClass?.classId !== filters.classId) return [];
    if (filters.academicTermId && run?.assessmentAcademicTermId !== filters.academicTermId) return [];
    if (search && !`${studentCode || ""} ${fullName || ""}`.toLocaleLowerCase("vi").includes(search)) return [];
    const overdue = isInterventionCaseOverdue(interventionCase, now);
    return [{
      caseId: interventionCase.id,
      episodeKey: interventionCase.episodeKey,
      student: {
        id: interventionCase.studentId,
        studentCode,
        fullName,
        classId: result?.classId || null,
        classCode: studentClass?.classId || record?.sClassStudentId || null,
        className: studentClass?.className || result?.sClassName || null,
        programCode: result?.sProgramCode || null,
      },
      latestBusinessStatus: normalizeWarningBusinessStatus(interventionCase.latestBusinessStatus),
      regulatoryAssessment: regulatoryAssessment(result?.ruleResults),
      regulatoryCoverage: result?.regulatoryCoverage || null,
      interventionStatus: interventionCase.status,
      latestWarningRunId: interventionCase.latestWarningRunId,
      latestWarningResultId: interventionCase.latestWarningResultId,
      assignedUserId: interventionCase.assignedUserId || null,
      assessmentAcademicTermId: run?.assessmentAcademicTermId || null,
      lastDetectedAt: interventionCase.lastDetectedAt,
      nextFollowUpAt: interventionCase.nextFollowUpAt,
      overdue,
      resolvedAt: interventionCase.resolvedAt,
      createdAt: interventionCase.createdAt,
      updatedAt: interventionCase.updatedAt,
    }];
  });
}

async function assertCanMutateInterventionCase(caseId: string, actor: Actor) {
  const interventionCase = await prisma.warningAction.findUnique({
    where: { id: caseId },
    select: {
      id: true,
      studentId: true,
      caseType: true,
      latestWarningRunId: true,
      latestWarningResultId: true,
      latestBusinessStatus: true,
      status: true,
      nextFollowUpAt: true,
      updatedAt: true,
    },
  });
  if (!interventionCase || interventionCase.caseType !== EARLY_WARNING_CASE_TYPE) {
    throw new ApiError("Không tìm thấy hồ sơ can thiệp.", "NOT_FOUND", 404);
  }

  if (actorHasRole(actor, "admin") || actorHasScope(actor, "system")) {
    await assertStudentSupportAllowed(interventionCase.studentId);
    return interventionCase;
  }

  const isAdvisor = actorHasRole(actor, "class_advisor") && actorHasScope(actor, "assigned_classes");
  if (!isAdvisor) {
    throw new ApiError("Không tìm thấy hồ sơ can thiệp.", "NOT_FOUND", 404);
  }
  if (!interventionCase.latestWarningRunId || !interventionCase.latestWarningResultId) {
    throw new ApiError("Hồ sơ can thiệp chưa gắn với kết quả cảnh báo.", "FORBIDDEN", 403);
  }

  const [run, result] = await Promise.all([
    prisma.academicWarningRun.findUnique({
      where: { id: interventionCase.latestWarningRunId },
      select: { assessmentAcademicTermId: true },
    }),
    prisma.academicWarningStudentResult.findUnique({
      where: { id: interventionCase.latestWarningResultId },
      select: { classId: true, studentId: true },
    }),
  ]);
  if (!run || !result?.classId || result.studentId !== interventionCase.studentId) {
    throw new ApiError("Không tìm thấy hồ sơ can thiệp.", "NOT_FOUND", 404);
  }
  const assignment = await prisma.classAdvisorAssignment.findFirst({
    where: {
      userId: actor.userId,
      classId: result.classId,
      status: "active",
      revokedAt: null,
    },
    select: { id: true },
  });
  if (!assignment) {
    throw new ApiError("Không tìm thấy hồ sơ can thiệp.", "NOT_FOUND", 404);
  }
  await assertStudentSupportAllowed(interventionCase.studentId);
  return interventionCase;
}

async function syncPersistedResult(
  run: { id: string; assessmentAcademicTermId: string; completedAt: Date | null },
  result: { id: string; studentId: string; classId: string | null; businessStatus: string },
  termsById: ReadonlyMap<string, AcademicTermLinkInput>,
) {
  const activeWhere = {
    studentId: result.studentId,
    caseType: EARLY_WARNING_CASE_TYPE,
    status: { in: [...ACTIVE_INTERVENTION_STATUSES] },
  } satisfies Prisma.WarningActionWhereInput;
  const detectedAt = run.completedAt ?? new Date();
  const comparePeriods = (previousTermId: string) => {
    if (run.assessmentAcademicTermId === previousTermId) return 0;
    const target = termsById.get(run.assessmentAcademicTermId);
    const previous = termsById.get(previousTermId);
    return target && previous ? compareAcademicTerms(target, previous) : null;
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await prisma.$transaction(async (tx) => {
        // Reconciliation replays old OFFICIAL runs. A resolved episode already
        // covers its latest result and every run completed before resolution;
        // replaying those runs must not create another OPEN case or overwrite
        // a later episode. Only a genuinely subsequent detection starts one.
        const resolvedEpisode = await tx.warningAction.findFirst({
          where: {
            studentId: result.studentId,
            caseType: EARLY_WARNING_CASE_TYPE,
            status: "RESOLVED",
            OR: [
              { latestWarningRunId: run.id },
              { resolvedAt: { gte: detectedAt } },
            ],
          },
          select: { id: true },
        });
        if (resolvedEpisode) return "unchanged" as const;
        const activeCase = await tx.warningAction.findFirst({ where: activeWhere });
        const shouldCreate = isInterventionTriggerStatus(result.businessStatus);

        if (!activeCase) {
          if (!shouldCreate) return "unchanged" as const;
          // Recomputing the same or an older semester after resolution is historical
          // reconciliation, even if the run itself completed just now.
          const resolvedCases = await tx.warningAction.findMany({
            where: { studentId: result.studentId, caseType: EARLY_WARNING_CASE_TYPE, status: "RESOLVED" },
            select: { latestWarningRunId: true },
          });
          const resolvedRuns = resolvedCases.length ? await tx.academicWarningRun.findMany({
            where: { id: { in: resolvedCases.flatMap(item => item.latestWarningRunId ? [item.latestWarningRunId] : []) } },
            select: { assessmentAcademicTermId: true },
          }) : [];
          if (resolvedRuns.some(previous => {
            const comparison = comparePeriods(previous.assessmentAcademicTermId);
            return comparison !== null && comparison <= 0;
          })) return "unchanged" as const;
          const episodeKey = createInterventionEpisodeKey(result.studentId, run.id);
          const previouslyHandledEpisode = await tx.warningAction.findUnique({ where: { episodeKey } });
          if (previouslyHandledEpisode) return "unchanged" as const;

          const created = await tx.warningAction.create({
            data: {
              studentId: result.studentId,
              runId: run.id,
              actionType: "EARLY_WARNING_INTERVENTION",
              note: "System-created intervention case from a persisted academic warning result.",
              actorId: null,
              actorName: "SYSTEM",
              // Quyền xử lý được suy ra trực tiếp từ GVCN/CVHT đang quản lý
              // lớp ở học kỳ cảnh báo, không phụ thuộc phân công riêng cho ca.
              assignedUserId: null,
              dueDate: null,
              resolvedAt: null,
              status: "OPEN",
              statusHistory: [],
              caseType: EARLY_WARNING_CASE_TYPE,
              episodeKey,
              sourceWarningRunId: run.id,
              sourceWarningResultId: result.id,
              latestWarningRunId: run.id,
              latestWarningResultId: result.id,
              latestBusinessStatus: result.businessStatus,
              lastDetectedAt: detectedAt,
              nextFollowUpAt: null,
            },
          });
          const events: Prisma.WarningActionEventCreateManyInput[] = [
            {
              id: crypto.randomUUID(),
              warningActionId: created.id,
              eventType: "CASE_CREATED",
              systemGenerated: true,
              sourceRunId: run.id,
              idempotencyKey: eventKey(created.id, run.id, "CASE_CREATED"),
              details: { status: "OPEN", episodeKey },
            },
            {
              id: crypto.randomUUID(),
              warningActionId: created.id,
              eventType: "WARNING_DETECTED",
              systemGenerated: true,
              sourceRunId: run.id,
              idempotencyKey: eventKey(created.id, run.id, "WARNING_DETECTED"),
              details: { warningResultId: result.id, businessStatus: result.businessStatus },
            },
          ];
          await tx.warningActionEvent.createMany({ data: events, skipDuplicates: true });
          return "created" as const;
        }

        if (activeCase.latestWarningRunId === run.id) return "unchanged" as const;
        const previousRun = activeCase.latestWarningRunId ? await tx.academicWarningRun.findUnique({
          where: { id: activeCase.latestWarningRunId },
          select: { assessmentAcademicTermId: true, completedAt: true },
        }) : null;
        if (previousRun) {
          const periodOrder = comparePeriods(previousRun.assessmentAcademicTermId);
          // Semester chronology takes precedence over the time a historical
          // run was recomputed. Within one semester, keep the newest result.
          if (periodOrder === null || periodOrder < 0) return "unchanged" as const;
          if (periodOrder === 0 && previousRun.completedAt && previousRun.completedAt > detectedAt) return "unchanged" as const;
        } else if (activeCase.lastDetectedAt && activeCase.lastDetectedAt > detectedAt) return "unchanged" as const;
        const previousBusinessStatus = activeCase.latestBusinessStatus;
        await tx.warningAction.update({
          where: { id: activeCase.id },
          data: {
            latestWarningRunId: run.id,
            latestWarningResultId: result.id,
            latestBusinessStatus: result.businessStatus,
            ...(shouldCreate ? { lastDetectedAt: detectedAt } : {}),
            updatedAt: detectedAt,
          },
        });
        const events: Prisma.WarningActionEventCreateManyInput[] = [];
        // Recalculating one semester at an unchanged level is not a new detection.
        const repeatsCurrentState = previousRun?.assessmentAcademicTermId === run.assessmentAcademicTermId
          && previousBusinessStatus === result.businessStatus;
        if (shouldCreate && !repeatsCurrentState) {
          events.push({
            id: crypto.randomUUID(),
            warningActionId: activeCase.id,
            eventType: "WARNING_DETECTED",
            systemGenerated: true,
            sourceRunId: run.id,
            idempotencyKey: eventKey(activeCase.id, run.id, "WARNING_DETECTED"),
            details: { warningResultId: result.id, businessStatus: result.businessStatus },
          });
        }
        if (previousBusinessStatus !== result.businessStatus) {
          events.push({
            id: crypto.randomUUID(),
            warningActionId: activeCase.id,
            eventType: "RISK_STATUS_CHANGED",
            systemGenerated: true,
            sourceRunId: run.id,
            idempotencyKey: eventKey(activeCase.id, run.id, "RISK_STATUS_CHANGED"),
            details: { from: previousBusinessStatus, to: result.businessStatus, warningResultId: result.id },
          });
        }
        if (events.length) await tx.warningActionEvent.createMany({ data: events, skipDuplicates: true });
        return "updated" as const;
      });
    } catch (error) {
      if (attempt === 0 && isUniqueConstraintError(error)) continue;
      throw error;
    }
  }
  return "unchanged" as const;
}

type InterventionRow = Awaited<ReturnType<typeof scopedQueueRows>>[number];

function currentInterventionRows(rows: InterventionRow[]) {
  const current = new Map<string, InterventionRow>();
  for (const row of rows) {
    const previous = current.get(row.student.id);
    const active = ACTIVE_INTERVENTION_STATUSES.includes(row.interventionStatus as typeof ACTIVE_INTERVENTION_STATUSES[number]);
    const previousActive = previous && ACTIVE_INTERVENTION_STATUSES.includes(previous.interventionStatus as typeof ACTIVE_INTERVENTION_STATUSES[number]);
    if (!previous || (active && !previousActive) || (active === previousActive && (
      row.createdAt.getTime() > previous.createdAt.getTime()
      || (row.createdAt.getTime() === previous.createdAt.getTime() && row.caseId.localeCompare(previous.caseId) > 0)
    ))) current.set(row.student.id, row);
  }
  return [...current.values()];
}

/** The most serious level first in the queue that asks for action. */
const QUEUE_LEVEL_ORDER = ["HIGH_RISK", "VERIFY_REQUIRED", "MONITORING"];
const queueLevel = (status: string | null) => { const index = QUEUE_LEVEL_ORDER.indexOf(status ?? ""); return index < 0 ? QUEUE_LEVEL_ORDER.length : index; };
const REASON_SEVERITY: Record<string, number> = { high: 3, medium: 2, low: 1 };
const severityRank = (severity: string) => REASON_SEVERITY[severity.toLowerCase()] ?? 0;
/** The list and the student panel name the reasons in this order, the most serious first. */
const bySeriousness = (a: { severity: string; reasonCode: string }, b: { severity: string; reasonCode: string }) =>
  severityRank(b.severity) - severityRank(a.severity) || a.reasonCode.localeCompare(b.reasonCode);

/** Titles of the latest result's rules that are breached or close to it. */
async function loadQueueReasons(resultIds: string[]) {
  const reasons = resultIds.length ? await prisma.academicWarningReason.findMany({ where: { studentResultId: { in: resultIds } },
    select: { studentResultId: true, reasonCode: true, severity: true, title: true, details: true } }) : [];
  reasons.sort(bySeriousness);
  const byResult = new Map<string, typeof reasons>();
  for (const reason of reasons) byResult.set(reason.studentResultId, [...(byResult.get(reason.studentResultId) || []), reason]);
  const titles = new Map<string, string[]>();
  for (const [resultId, own] of byResult) {
    const listed = withoutRepeatedSignals(own).filter(reason => {
      const details = jsonObject(reason.details);
      return details.isThresholdBreached || details.isNearThreshold;
    });
    if (listed.length) titles.set(resultId, [...new Set(listed.map(reason => reason.title))]);
  }
  return titles;
}

/** Students whose cumulative GPA rose in the summer term right after the assessed term. */
async function loadSummerGains(rows: InterventionRow[]) {
  const gains = new Map<string, string>();
  if (!rows.some(row => row.assessmentAcademicTermId)) return gains;
  const [terms, years] = await Promise.all([
    prisma.academicTerm.findMany({ where: { deletedAt: null }, select: { id: true, academicYearId: true, sTermOrder: true, sIsSummer: true } }),
    prisma.academicYear.findMany({ where: { deletedAt: null }, select: { id: true, sYearCode: true } }),
  ]);
  const yearCodes = new Map(years.map(year => [year.id, year.sYearCode]));
  const ordered = terms.map(term => ({ id: term.id, academicYearId: term.academicYearId, academicYearCode: yearCodes.get(term.academicYearId) || "",
    termOrder: term.sTermOrder, isSummer: term.sIsSummer })).sort(compareAcademicTerms);
  const summerAfter = new Map(ordered.flatMap((term, index) => ordered[index + 1]?.isSummer ? [[term.id, ordered[index + 1].id] as const] : []));
  const asked = rows.flatMap(row => {
    const summer = row.assessmentAcademicTermId ? summerAfter.get(row.assessmentAcademicTermId) : undefined;
    return summer ? [{ row, summer }] : [];
  });
  if (!asked.length) return gains;
  const summaries = await prisma.studentTermSummary.findMany({ where: {
    studentId: { in: asked.map(item => item.row.student.id) },
    academicTermId: { in: [...new Set(asked.flatMap(item => [item.row.assessmentAcademicTermId!, item.summer]))] },
  }, select: { studentId: true, academicTermId: true, sProgramCode: true, cumulativeGpa4: true } });
  for (const { row, summer } of asked) {
    const gpa = (termId: string) => {
      const found = summaries.find(item => item.studentId === row.student.id && item.academicTermId === termId && item.sProgramCode === row.student.programCode);
      return found?.cumulativeGpa4 == null ? null : Number(found.cumulativeGpa4);
    };
    const before = gpa(row.assessmentAcademicTermId!), after = gpa(summer);
    const text = (value: number) => value.toFixed(2).replace(".", ",");
    if (before !== null && after !== null && after > before) gains.set(row.caseId, `Sau hè: GPA tích lũy ${text(before)} → ${text(after)}`);
  }
  return gains;
}

const resultIdsOf = (rows: InterventionRow[]) => rows.flatMap(row => row.latestWarningResultId ? [row.latestWarningResultId] : []);

async function loadContactorNames(standing: Map<string, Standing>) {
  const ids = [...new Set([...standing.values()].flatMap(item => item.contactedBy ? [item.contactedBy] : []))];
  if (!ids.length) return new Map<string, string>();
  return new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } })).map(user => [user.id, user.fullName]));
}

type Standing = { dismissal: "DECIDED" | "EXPECTED" | null; contactedAt: Date | null; contactedBy: string | null };

/** Where each case stands on the dismissal line, and whether the student has been contacted in the term assessed. */
async function loadStanding(rows: InterventionRow[]) {
  const resultIds = resultIdsOf(rows);
  const [reasons, events] = await Promise.all([
    resultIds.length ? prisma.academicWarningReason.findMany({ where: { studentResultId: { in: resultIds }, reasonCode: "ACADEMIC_WARNING_SEQUENCE_REVIEW" },
      select: { studentResultId: true, reasonCode: true, details: true } }) : [],
    rows.length ? prisma.warningActionEvent.findMany({ where: { warningActionId: { in: rows.map(row => row.caseId) }, eventType: { in: [...CONTACT_EVENT_TYPES] } },
      select: { warningActionId: true, eventType: true, createdAt: true, actorUserId: true, details: true } }) : [],
  ]);
  const standing = new Map<string, Standing>();
  for (const row of rows) {
    const own = reasons.filter(reason => reason.studentResultId === row.latestWarningResultId);
    const contact = currentContact(events.filter(event => event.warningActionId === row.caseId), row.assessmentAcademicTermId);
    standing.set(row.caseId, { dismissal: dismissalStanding(own), contactedAt: contact?.contactedAt ?? null, contactedBy: contact?.contactedBy ?? null });
  }
  return standing;
}

/** Added to the rows of one page only. `titles` is passed when the queue already read them to order by. */
async function explainQueueRows(rows: InterventionRow[], titles?: Map<string, string[]>, known?: Map<string, Standing>) {
  const [reasons, advisors, gains, standing] = await Promise.all([
    titles ?? loadQueueReasons(resultIdsOf(rows)),
    loadClassAdvisorNames([...new Set(rows.flatMap(row => row.student.classId ? [row.student.classId] : []))]),
    loadSummerGains(rows),
    known ?? loadStanding(rows),
  ]);
  const contactors = await loadContactorNames(standing);
  return rows.map(row => ({ ...row,
    dismissal: standing.get(row.caseId)?.dismissal ?? null,
    contactedAt: standing.get(row.caseId)?.contactedAt ?? null,
    contactedByName: (standing.get(row.caseId)?.contactedBy && contactors.get(standing.get(row.caseId)!.contactedBy!)) || null,
    reasons: (row.latestWarningResultId && reasons.get(row.latestWarningResultId)) || [],
    advisorName: (row.student.classId && advisors.get(row.student.classId)) || null,
    afterSummer: gains.get(row.caseId) ?? null,
  }));
}

/** The term in progress, limited by the caller to the students the actor may see. */
export type TermSignalView = { label: string; rows: StudentSignals[] };

/** A student the list holds for the term in progress alone has no case, so nothing to mark. */
/** The warning-chain threshold that applies today to the term a saved result assessed. */
async function sequenceThresholdNow({ runId, sProgramCode }: { runId: string; sProgramCode: string | null }) {
  if (!sProgramCode) return null;
  const run = await prisma.academicWarningRun.findFirst({ where: { id: runId }, select: { assessmentAcademicTermId: true } });
  const term = run && await prisma.academicTerm.findFirst({ where: { id: run.assessmentAcademicTermId }, select: { academicYearId: true, sTermOrder: true } });
  const year = term && await prisma.academicYear.findFirst({ where: { id: term.academicYearId }, select: { sYearCode: true } });
  const program = year && await prisma.trainingProgram.findFirst({ where: { sProgramCode, deletedAt: null }, select: { sStudyType: true } });
  return program ? sequenceThreshold(program.sStudyType || "", { academicYearCode: year.sYearCode, termOrder: term.sTermOrder }) : null;
}

function caselessItem(row: StudentSignals) {
  return {
    caseId: `signal-${row.studentId}`,
    caseless: true,
    student: { id: row.studentId, studentCode: row.studentCode, fullName: row.fullName, classId: row.classId, classCode: row.classCode, className: null, programCode: null },
    latestBusinessStatus: row.level === "URGENT" ? "HIGH_RISK" : row.level === "ATTENTION" ? "MONITORING" : "NOTE",
    dismissal: null, contactedAt: null, contactedByName: null, reasons: [] as string[], thisTerm: row.signals,
    advisorName: null as string | null, afterSummer: null as string | null,
  };
}

export class InterventionCasesService {
  /** The list of warnings still opens when the term in progress cannot be read, unless it was filtered by it. */
  static async termInProgress(actor: Actor, required: boolean): Promise<TermSignalView | null> {
    try {
      const { snapshot, rows } = await visibleTermSignals(actor);
      return snapshot.term ? { label: snapshot.term.label, rows } : null;
    } catch (error) {
      if (required) throw error;
      console.error("Cannot read the signals of the term in progress", error);
      return null;
    }
  }

  static async list(filters: InterventionQueueFilters, actor: Actor, term?: TermSignalView | null) {
    validateQueueFilters(filters);
    // Select the current support record before applying status/risk filters.
    // Otherwise an old resolved episode can appear when the current one is open.
    const allScoped = await scopedQueueRows(actor, { ...filters, status: undefined, businessStatus: undefined, overdue: undefined,
      academicTermId: undefined, classId: undefined, search: undefined });
    const search = filters.search?.trim().toLocaleLowerCase("vi") || "";
    const inClass = (student: { classId: string | null; classCode: string | null }) =>
      !filters.classId || student.classId === filters.classId || student.classCode === filters.classId;
    const searched = (student: { studentCode: string | null; fullName: string | null }) =>
      !search || `${student.studentCode || ""} ${student.fullName || ""}`.toLocaleLowerCase("vi").includes(search);
    const scopedRows = allScoped.filter(row => inClass(row.student) && searched(row.student));
    const currentRows = currentInterventionRows(scopedRows);
    const candidates = filters.view === "history" ? scopedRows.filter(row => row.interventionStatus === "RESOLVED") : currentRows;
    const termOf = new Map(term?.rows.map(row => [row.studentId, row]));
    const wanted: SignalCode[] = filters.signal === "CHAIN" ? ["CHAIN_DISMISSAL", "CHAIN_ATTENTION"] : filters.signal ? [filters.signal] : [];
    const asked = (row: StudentSignals | undefined) => !wanted.length || Boolean(row?.signals.some(signal => wanted.includes(signal.code)));
    // Tab Cần can thiệp mặc định chỉ chứa Vàng/Đỏ hiện hành. Hồ sơ đã
    // vượt khỏi ngưỡng vẫn được giữ nguyên để tra cứu lịch sử; trạng thái
    // "Hoàn tất" của can thiệp không tự thay đổi kết quả cảnh báo học vụ.
    const view = filters.view ?? "current";
    const allowed = !filters.businessStatus ? null
      : normalizeWarningBusinessStatus(filters.businessStatus) === "NORMAL" ? ["NORMAL", "PARTIAL_NO_RISK"]
        : filters.businessStatus === "HIGH_RISK_OR_VERIFY" ? ["HIGH_RISK", "VERIFY_REQUIRED"] : [filters.businessStatus];
    const matching = candidates.filter(row => {
      if (view === "closable" && !isBackToNormal({ status: row.interventionStatus, latestBusinessStatus: row.latestBusinessStatus })) return false;
      if (filters.academicTermId && row.assessmentAcademicTermId !== filters.academicTermId) return false;
      if (filters.status && (filters.status === "ACTIVE_PROCESSING"
        ? !["IN_PROGRESS", "ESCALATED", "REOPENED"].includes(row.interventionStatus)
        : row.interventionStatus !== filters.status)) return false;
      if (allowed) {
        if (!row.latestBusinessStatus || !allowed.includes(row.latestBusinessStatus)) return false;
      } else if (view === "current" && filters.status !== "RESOLVED" && !isInterventionTriggerStatus(row.latestBusinessStatus)) return false;
      if (!asked(termOf.get(row.student.id))) return false;
      return filters.overdue === undefined || row.overdue === filters.overdue;
    });
    const standing = await loadStanding(matching);
    const rows = matching.filter(row => {
      const info = standing.get(row.caseId);
      if (filters.dismissal && (filters.dismissal === "ANY" ? !info?.dismissal : info?.dismissal !== filters.dismissal)) return false;
      return filters.contacted === undefined || Boolean(info?.contactedAt) === filters.contacted;
    });

    // Students without a listed warning who have something to follow this term. Only a case can carry a status,
    // a dismissal line or a contact mark, so those filters leave these students out.
    const listed = new Set(currentInterventionRows(allScoped).filter(row => isInterventionTriggerStatus(row.latestBusinessStatus)
      && (!filters.academicTermId || row.assessmentAcademicTermId === filters.academicTermId)).map(row => row.student.id));
    const unlisted = (term?.rows ?? []).filter(row => row.level && !listed.has(row.studentId) && inClass(row));
    const followed = (row: StudentSignals) => row.level === "URGENT" || row.level === "ATTENTION";
    const joinable = view === "current" && !filters.status && filters.overdue === undefined && !filters.dismissal && filters.contacted === undefined;
    const caseless = !joinable ? [] : unlisted.filter(row => searched(row) && (wanted.length ? asked(row) : followed(row))).map(caselessItem)
      .filter(item => !allowed || allowed.includes(item.latestBusinessStatus));

    // Within one level the queue that asks for action puts more shown reasons first, so it reads them for every row.
    const titles = view === "current" ? await loadQueueReasons(resultIdsOf(rows)) : undefined;
    const dismissalRank = (dismissal: Standing["dismissal"] | undefined) => dismissal === "DECIDED" ? 0 : dismissal === "EXPECTED" ? 1 : 2;
    const entries = [
      ...rows.map(row => ({ row, item: null, student: row.student, id: row.caseId, level: row.latestBusinessStatus,
        contact: standing.get(row.caseId)?.contactedAt ? 1 : 0, dismissal: dismissalRank(standing.get(row.caseId)?.dismissal),
        reasons: titles?.get(row.latestWarningResultId ?? "")?.length ?? 0 })),
      ...caseless.map(item => ({ row: null, item, student: item.student, id: item.caseId, level: item.latestBusinessStatus,
        contact: 0, dismissal: 2, reasons: 0 })),
    ];
    entries.sort((left, right) => (view === "current" && filters.sort !== "class"
      ? left.contact - right.contact || left.dismissal - right.dismissal || queueLevel(left.level) - queueLevel(right.level) || right.reasons - left.reasons
      : 0) || compareStudentOrder(
      { id: left.id, classCode: left.student.classCode, fullName: left.student.fullName, studentCode: left.student.studentCode },
      { id: right.id, classCode: right.student.classCode, fullName: right.student.fullName, studentCode: right.student.studentCode },
    ));
    const total = entries.length;
    const skip = (filters.page - 1) * filters.pageSize;
    const pageEntries = entries.slice(skip, skip + filters.pageSize);
    const explained = new Map((await explainQueueRows(pageEntries.flatMap(entry => entry.row ?? []), titles, standing)).map(row => {
      // The debt total repeats a warning reason, and so does the chain once the saved result shows the dismissal line.
      const thisTerm = (termOf.get(row.student.id)?.signals ?? []).filter(signal =>
        signal.code !== "DEBT_NEAR_LIMIT" && !(row.dismissal && signal.code.startsWith("CHAIN_")));
      return [row.caseId, { ...row, caseless: false, thisTerm }] as const;
    }));

    const codeCounts: Partial<Record<SignalCode, number>> = {};
    for (const row of term?.rows ?? []) {
      if (inClass(row) && searched(row)) for (const signal of row.signals) codeCounts[signal.code] = (codeCounts[signal.code] || 0) + 1;
    }
    return {
      items: pageEntries.map(entry => entry.row ? explained.get(entry.row.caseId)! : entry.item!),
      total,
      page: filters.page,
      pageSize: filters.pageSize,
      totalPages: Math.ceil(total / filters.pageSize),
      /** `only` counts the students added for this term in the class looked at, whatever else is filtered. */
      inTerm: term ? { label: term.label, only: unlisted.filter(followed).length, codeCounts } : null,
    };
  }

  static async summary(actor: Actor, filters: { academicTermId?: string } = {}) {
    const scopedRows = await scopedQueueRows(actor);
    const currentRows = currentInterventionRows(scopedRows);
    const allRows = currentRows.filter((row) => isInterventionTriggerStatus(row.latestBusinessStatus));
    const historicalRows = scopedRows.filter(row => row.interventionStatus === "RESOLVED");
    const rows = filters.academicTermId
      ? allRows.filter((row) => row.assessmentAcademicTermId === filters.academicTermId)
      : allRows;
    const otherPeriodRows = filters.academicTermId
      ? allRows.filter((row) => row.assessmentAcademicTermId && row.assessmentAcademicTermId !== filters.academicTermId)
      : [];
    const counts = {
      open: 0,
      inProgress: 0,
      resolved: 0,
      escalated: 0,
      reopened: 0,
      overdue: 0,
      highRisk: 0,
      verifyRequired: 0,
    };
    const standing = await loadStanding(rows);
    const byClass = new Map<string, {
      classId: string;
      classCode: string | null;
      total: number;
      decided: number;
      expected: number;
      highRisk: number;
      monitoring: number;
      contacted: number;
      open: number;
      inProgress: number;
      overdue: number;
      verifyRequired: number;
    }>();
    for (const row of rows) {
      if (row.interventionStatus === "OPEN") counts.open++;
      else if (row.interventionStatus === "IN_PROGRESS") counts.inProgress++;
      else if (row.interventionStatus === "RESOLVED") counts.resolved++;
      else if (row.interventionStatus === "ESCALATED") counts.escalated++;
      else if (row.interventionStatus === "REOPENED") counts.reopened++;
      if (row.overdue) counts.overdue++;
      if (row.latestBusinessStatus === "HIGH_RISK") counts.highRisk++;
      if (row.latestBusinessStatus === "VERIFY_REQUIRED") counts.verifyRequired++;
      if (row.student.classId) {
        const group = byClass.get(row.student.classId) || {
          classId: row.student.classId,
          classCode: row.student.classCode,
          total: 0,
          decided: 0,
          expected: 0,
          highRisk: 0,
          monitoring: 0,
          contacted: 0,
          open: 0,
          inProgress: 0,
          overdue: 0,
          verifyRequired: 0,
        };
        const info = standing.get(row.caseId);
        group.total++;
        if (info?.dismissal === "DECIDED") group.decided++;
        if (info?.dismissal === "EXPECTED") group.expected++;
        if (row.latestBusinessStatus === "MONITORING") group.monitoring++;
        if (info?.contactedAt) group.contacted++;
        if (row.interventionStatus === "OPEN") group.open++;
        if (row.interventionStatus === "IN_PROGRESS") group.inProgress++;
        if (row.overdue) group.overdue++;
        if (row.latestBusinessStatus === "HIGH_RISK") group.highRisk++;
        if (row.latestBusinessStatus === "VERIFY_REQUIRED") group.verifyRequired++;
        byClass.set(row.student.classId, group);
      }
    }
    return {
      ...counts,
      // Across every term: a case that only waits to be closed has no work left in a particular one.
      closable: currentRows.filter(row => isBackToNormal({ status: row.interventionStatus, latestBusinessStatus: row.latestBusinessStatus })).length,
      total: rows.length,
      studentCount: new Set(rows.map((row) => row.student.id)).size,
      dismissal: {
        decided: rows.filter(row => standing.get(row.caseId)?.dismissal === "DECIDED").length,
        expected: rows.filter(row => standing.get(row.caseId)?.dismissal === "EXPECTED").length,
      },
      contacted: rows.filter(row => standing.get(row.caseId)?.contactedAt).length,
      academicTermId: filters.academicTermId || null,
      history: {
        total: historicalRows.length,
        studentCount: new Set(historicalRows.map(row => row.student.id)).size,
        resolved: historicalRows.filter(row => row.interventionStatus === "RESOLVED").length,
        unlinkedCases: historicalRows.filter(row => !row.assessmentAcademicTermId).length,
      },
      allPeriods: {
        total: allRows.length,
        studentCount: new Set(allRows.map((row) => row.student.id)).size,
        otherPeriodCases: otherPeriodRows.length,
        otherPeriodStudents: new Set(otherPeriodRows.map((row) => row.student.id)).size,
        unlinkedCases: allRows.filter((row) => !row.assessmentAcademicTermId).length,
      },
      // Only those who can see the whole School or faculty can have an advisor appointed.
      ...(actorHasRole(actor, "admin") || actorHasScope(actor, "system") || actorHasRole(actor, "faculty_manager")
        ? { classesWithoutAdvisor: await loadClassesWithoutAdvisor(actor) } : {}),
      ...(actorHasRole(actor, "faculty_manager") || actorHasRole(actor, "admin") || actorHasScope(actor, "system") ? {
        byClass: await (async () => {
          const advisors = await loadClassAdvisorNames([...byClass.keys()]);
          return [...byClass.values()].map(group => ({ ...group, advisorName: advisors.get(group.classId) || null }))
            .sort((left, right) => (left.classCode || "").localeCompare(right.classCode || ""));
        })(),
      } : {}),
    };
  }

  static async getDetail(caseId: string, actor: Actor) {
    const [queueCase] = await scopedQueueRows(actor, { caseId }, true);
    if (!queueCase) throw new ApiError("Không tìm thấy hồ sơ can thiệp.", "NOT_FOUND", 404);
    const student = await prisma.student.findFirst({ where: { id: queueCase.student.id, deletedAt: null },
      select: { sIsInClass: true, leftClassEffectiveAt: true, studySuspensions: { where: suspensionWhere() } } });
    const assignedUser = queueCase.assignedUserId ? await prisma.user.findFirst({
      where: { id: queueCase.assignedUserId, deletedAt: null }, select: { fullName: true },
    }) : null;
    const [result, history] = await Promise.all([
      queueCase.latestWarningResultId
        ? prisma.academicWarningStudentResult.findUnique({
            where: { id: queueCase.latestWarningResultId },
            select: {
              id: true,
              businessStatus: true,
              regulatoryCoverage: true,
              ruleResults: true,
              runId: true,
              sProgramCode: true,
            },
          })
        : null,
      loadWarningActionHistory([caseId]),
    ]);
    const reasons = result
      ? await prisma.academicWarningReason.findMany({
          where: { studentResultId: result.id },
        })
      : [];
    reasons.sort(bySeriousness);
    const studentCases = await prisma.warningAction.findMany({
      where: { studentId: queueCase.student.id, caseType: EARLY_WARNING_CASE_TYPE }, select: { id: true },
    });
    const supportLog = (await loadWarningActionHistory(studentCases.map(item => item.id)))
      .filter(event => event.eventType === "INTERVENTION_RECORDED");
    const threshold = result && reasons.some(reason => reason.reasonCode === "ACADEMIC_WARNING_SEQUENCE_REVIEW")
      ? await sequenceThresholdNow(result) : null;
    return {
      case: { ...queueCase, ...(await (async () => {
        const [explained] = await explainQueueRows([queueCase]);
        return { dismissal: explained.dismissal, contactedAt: explained.contactedAt, contactedByName: explained.contactedByName };
      })()), readOnly: !student || !studentIsInClass(student) || Boolean(studentSuspension(student)), assignedUserName: assignedUser?.fullName || null },
      currentWarning: result ? {
        resultId: result.id,
        businessStatus: normalizeWarningBusinessStatus(result.businessStatus),
        regulatoryCoverage: result.regulatoryCoverage,
        ruleResults: result.ruleResults,
        reasons: withoutRepeatedSignals(reasons).map((reason) => {
          const details = withCurrentThreshold(reason.reasonCode, jsonObject(reason.details), threshold);
          return {
            reasonCode: reason.reasonCode,
            severity: reason.severity,
            title: reason.title,
            observedValue: details.observedValue ?? null,
            thresholdValue: details.thresholdValue ?? null,
            nearThreshold: details.isNearThreshold ?? false,
            thresholdBreached: details.isThresholdBreached ?? false,
            sourceType: reason.sourceType,
            articleReference: details.articleRef ?? null,
            notEvaluatedReason: details.notEvaluatedReason ?? details.reasonCode ?? null,
            details,
          };
        }),
      } : null,
      history,
      /** Every note about this student, whichever case it was written on: the same set the profile shows. */
      supportLog,
      activities: history.flatMap((event) => {
        if (event.eventType !== "INTERVENTION_RECORDED") return [];
        const details = jsonObject(event.details);
        return [{
          eventId: event.id,
          interventionType: details.interventionType ?? null,
          occurredAt: details.occurredAt ?? null,
          content: details.content ?? null,
          result: details.result ?? null,
          note: details.note ?? null,
          nextFollowUpAt: details.nextFollowUpAt ?? null,
          actor: event.actor,
          createdAt: event.createdAt,
        }];
      }),
    };
  }

  static async syncInterventionCasesForRun(runId: string, options: { studentIds?: string[] } = {}): Promise<SyncResult> {
    const run = await prisma.academicWarningRun.findUnique({
      where: { id: runId },
      select: {
        id: true,
        status: true,
        runMode: true,
        assessmentAcademicTermId: true,
        completedAt: true,
      },
    });
    if (!run) throw new ApiError("Không tìm thấy lượt đánh giá cảnh báo.", "NOT_FOUND", 404);
    if (run.status !== "completed" || run.runMode !== "OFFICIAL") {
      throw new ApiError("Chỉ lượt đánh giá chính thức đã hoàn tất mới tạo hồ sơ can thiệp.", "INVALID_WARNING_RUN", 409);
    }

    const monitoringScope = await monitoredStudentResultWhere();
    // Maintenance corrections can synchronize only affected students while
    // retaining the normal monitoring scope and all other intervention records.
    const selectedStudents = options.studentIds === undefined ? {} : { studentId: { ...monitoringScope.studentId, in: options.studentIds } };
    const triggerResults = await prisma.academicWarningStudentResult.findMany({
      where: { runId, ...monitoringScope, ...selectedStudents, businessStatus: { in: [...INTERVENTION_TRIGGER_STATUSES] } },
      select: { id: true, studentId: true, classId: true, businessStatus: true },
    });
    const activeCaseStudents = await prisma.warningAction.findMany({
      where: {
        caseType: EARLY_WARNING_CASE_TYPE,
        ...monitoringScope,
        ...selectedStudents,
        status: { in: [...ACTIVE_INTERVENTION_STATUSES] },
      },
      select: { studentId: true },
    });
    const activeStudentIds = [...new Set(activeCaseStudents.map((item) => item.studentId))];
    const nonTriggerResults = activeStudentIds.length
      ? await prisma.academicWarningStudentResult.findMany({
          where: {
            runId,
            studentId: { in: activeStudentIds },
            businessStatus: { notIn: [...INTERVENTION_TRIGGER_STATUSES] },
          },
          select: { id: true, studentId: true, classId: true, businessStatus: true },
        })
      : [];
    const persistedResults = [...triggerResults, ...nonTriggerResults];
    const [terms, years] = await Promise.all([
      prisma.academicTerm.findMany({ where: { deletedAt: null } }),
      prisma.academicYear.findMany({ where: { deletedAt: null }, select: { id: true, sYearCode: true } }),
    ]);
    const yearById = new Map(years.map(year => [year.id, year.sYearCode]));
    const termsById = new Map(terms.map(term => [term.id, {
      id: term.id, academicYearId: term.academicYearId, academicYearCode: yearById.get(term.academicYearId) || "",
      termOrder: term.sTermOrder, isSummer: term.sIsSummer, startDate: term.startDate, endDate: term.endDate,
    }]));
    const summary: SyncResult = {
      runId,
      processedResults: persistedResults.length,
      createdCases: 0,
      updatedCases: 0,
      unchangedResults: 0,
    };
    for (const result of persistedResults) {
      const outcome = await syncPersistedResult(run, result, termsById);
      if (outcome === "created") summary.createdCases++;
      else if (outcome === "updated") summary.updatedCases++;
      else summary.unchangedResults++;
    }
    return summary;
  }

  /** Closes each case that is still back to normal at the moment of writing; the rest are reported. */
  static async closeBackToNormal(caseIds: string[], actor: Actor) {
    const closed: string[] = [], skipped: Array<{ caseId: string; reason: string }> = [];
    for (const caseId of new Set(caseIds)) {
      try {
        await InterventionCasesService.transitionStatus(caseId, "RESOLVED", actor, { onlyBackToNormal: true });
        closed.push(caseId);
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        skipped.push({ caseId, reason: error.message });
      }
    }
    return { closed, skipped };
  }

  static async transitionStatus(caseId: string, nextStatus: string, actor: Actor, options: { onlyBackToNormal?: boolean } = {}) {
    const scopedCase = await assertCanMutateInterventionCase(caseId, actor);
    const currentStatus = parseWarningActionStatus(scopedCase.status);
    const status = parseWarningActionStatus(nextStatus);
    // Nothing is left to follow up once the warning is gone, so any open case may be closed directly.
    const closing = status === "RESOLVED" && isBackToNormal({ status: currentStatus, latestBusinessStatus: scopedCase.latestBusinessStatus });
    // A bulk close was chosen from a list; a case warned again since then keeps waiting.
    if (options.onlyBackToNormal && !closing) throw new ApiError("Sinh viên còn cảnh báo hoặc hồ sơ đã hoàn tất.", "NOT_BACK_TO_NORMAL", 409);
    if (!closing) assertWarningActionTransition(currentStatus, status);
    if (status === currentStatus) return prisma.warningAction.findUniqueOrThrow({ where: { id: caseId } });
    const now = new Date();

    return prisma.$transaction(async (tx) => {
      const changed = await tx.warningAction.updateMany({
        where: { id: caseId, caseType: EARLY_WARNING_CASE_TYPE, status: currentStatus,
          ...(closing ? { latestBusinessStatus: scopedCase.latestBusinessStatus } : {}) },
        data: {
          status,
          resolvedAt: status === "RESOLVED" ? now : currentStatus === "RESOLVED" ? null : undefined,
          updatedAt: now,
        },
      });
      if (changed.count !== 1) {
        throw new ApiError("Hồ sơ vừa được người khác thay đổi. Vui lòng tải lại rồi thử lại.", "CONCURRENT_UPDATE", 409);
      }
      await tx.warningActionEvent.create({
        data: {
          warningActionId: caseId,
          eventType: "STATUS_CHANGED",
          actorUserId: actor.userId,
          systemGenerated: false,
          details: { from: currentStatus, to: status },
        },
      });
      if (status === "RESOLVED" || status === "REOPENED") {
        await tx.warningActionEvent.create({
          data: {
            warningActionId: caseId,
            eventType: status === "RESOLVED" ? "CASE_RESOLVED" : "CASE_REOPENED",
            actorUserId: actor.userId,
            systemGenerated: false,
            details: { from: currentStatus, to: status },
          },
        });
      }
      return tx.warningAction.findUniqueOrThrow({ where: { id: caseId } });
    });
  }

  static async recordIntervention(caseId: string, data: {
    interventionType: string;
    occurredAt: Date | string;
    content?: string | null;
    result?: string | null;
    note?: string | null;
    nextFollowUpAt?: Date | string | null;
  }, actor: Actor) {
    const scopedCase = await assertCanMutateInterventionCase(caseId, actor);
    const interventionType = data.interventionType as InterventionType;
    if (!INTERVENTION_TYPES.includes(interventionType)) {
      throw new ApiError(`Hình thức hỗ trợ không hợp lệ. Giá trị nhận: ${INTERVENTION_TYPES.join(", ")}.`, "INVALID_INTERVENTION_TYPE", 400);
    }
    const content = data.content?.trim() || null;
    const occurredAt = parseDateTime(data.occurredAt, "occurredAt");
    if (occurredAt.getTime() > Date.now() + CLOCK_SKEW_MS) {
      throw new ApiError("Thời gian thực hiện không được sau thời điểm hiện tại.", "FUTURE_OCCURRED_AT", 400);
    }
    const nextFollowUpAt = data.nextFollowUpAt == null
      ? data.nextFollowUpAt
      : parseDateTime(data.nextFollowUpAt, "nextFollowUpAt");
    const currentStatus = parseWarningActionStatus(scopedCase.status);
    if (currentStatus === "RESOLVED") {
      throw new ApiError("Hồ sơ đã hoàn tất. Hãy mở lại trước khi ghi nhận can thiệp.", "INVALID_STATUS_TRANSITION", 409);
    }
    const status: WarningActionStatus = currentStatus === "OPEN" ? "IN_PROGRESS" : currentStatus;
    const now = new Date();

    return prisma.$transaction(async (tx) => {
      const changed = await tx.warningAction.updateMany({
        where: { id: caseId, caseType: EARLY_WARNING_CASE_TYPE, status: currentStatus },
        data: {
          status,
          ...(data.nextFollowUpAt !== undefined ? { nextFollowUpAt: nextFollowUpAt ?? null } : {}),
          updatedAt: now,
        },
      });
      if (changed.count !== 1) {
        throw new ApiError("Hồ sơ vừa được người khác thay đổi. Vui lòng tải lại rồi thử lại.", "CONCURRENT_UPDATE", 409);
      }
      if (status !== currentStatus) {
        await tx.warningActionEvent.create({
          data: {
            warningActionId: caseId,
            eventType: "STATUS_CHANGED",
            actorUserId: actor.userId,
            systemGenerated: false,
            details: { from: currentStatus, to: status, reason: "FIRST_INTERVENTION" },
          },
        });
      }
      await tx.warningActionEvent.create({
        data: {
          warningActionId: caseId,
          eventType: "INTERVENTION_RECORDED",
          actorUserId: actor.userId,
          systemGenerated: false,
          details: {
            interventionType,
            occurredAt: occurredAt.toISOString(),
            content,
            result: data.result?.trim() || null,
            note: data.note?.trim() || null,
            nextFollowUpAt: nextFollowUpAt?.toISOString() || null,
          },
        },
      });
      if (nextFollowUpAt) {
        await tx.warningActionEvent.create({
          data: {
            warningActionId: caseId,
            eventType: "FOLLOW_UP_SCHEDULED",
            actorUserId: actor.userId,
            systemGenerated: false,
            details: { nextFollowUpAt: nextFollowUpAt.toISOString() },
          },
        });
      }
      return tx.warningAction.findUniqueOrThrow({ where: { id: caseId } });
    });
  }

  /** One tap: the class advisor (or an administrator) has contacted this student about the term now assessed. */
  static async setContacted(caseId: string, contacted: boolean, actor: Actor) {
    const scopedCase = await assertCanMutateInterventionCase(caseId, actor);
    if (scopedCase.status === "RESOLVED") {
      throw new ApiError("Hồ sơ đã hoàn tất. Hãy mở lại trước khi ghi nhận liên hệ.", "INVALID_STATUS_TRANSITION", 409);
    }
    const run = scopedCase.latestWarningRunId ? await prisma.academicWarningRun.findUnique({
      where: { id: scopedCase.latestWarningRunId }, select: { assessmentAcademicTermId: true },
    }) : null;
    if (!run) throw new ApiError("Hồ sơ can thiệp chưa gắn với học kỳ cảnh báo.", "INVALID_ASSIGNMENT", 409);
    const events = await prisma.warningActionEvent.findMany({
      where: { warningActionId: caseId, eventType: { in: [...CONTACT_EVENT_TYPES] } },
      select: { eventType: true, createdAt: true, actorUserId: true, details: true },
    });
    const current = currentContact(events, run.assessmentAcademicTermId);
    if (Boolean(current) === contacted) return { caseId, contacted, contactedAt: current?.contactedAt ?? null };
    const event = await prisma.warningActionEvent.create({
      data: {
        warningActionId: caseId,
        eventType: contacted ? "CONTACTED" : "CONTACT_UNDONE",
        actorUserId: actor.userId,
        systemGenerated: false,
        details: { assessmentAcademicTermId: run.assessmentAcademicTermId },
      },
    });
    return { caseId, contacted, contactedAt: contacted ? event.createdAt : null };
  }

  static async setFollowUp(caseId: string, value: Date | string | null, actor: Actor) {
    const scopedCase = await assertCanMutateInterventionCase(caseId, actor);
    const nextFollowUpAt = value === null ? null : parseDateTime(value, "nextFollowUpAt");
    if (scopedCase.nextFollowUpAt?.getTime() === nextFollowUpAt?.getTime() ||
      (scopedCase.nextFollowUpAt === null && nextFollowUpAt === null)) {
      return prisma.warningAction.findUniqueOrThrow({ where: { id: caseId } });
    }
    const now = new Date();
    return prisma.$transaction(async (tx) => {
      const changed = await tx.warningAction.updateMany({
        where: { id: caseId, caseType: EARLY_WARNING_CASE_TYPE, updatedAt: scopedCase.updatedAt },
        data: { nextFollowUpAt, updatedAt: now },
      });
      if (changed.count !== 1) {
        throw new ApiError("Hồ sơ vừa được người khác thay đổi. Vui lòng tải lại rồi thử lại.", "CONCURRENT_UPDATE", 409);
      }
      await tx.warningActionEvent.create({
        data: {
          warningActionId: caseId,
          eventType: "FOLLOW_UP_SCHEDULED",
          actorUserId: actor.userId,
          systemGenerated: false,
          details: {
            previousNextFollowUpAt: scopedCase.nextFollowUpAt?.toISOString() || null,
            nextFollowUpAt: nextFollowUpAt?.toISOString() || null,
            cleared: nextFollowUpAt === null,
          },
        },
      });
      return tx.warningAction.findUniqueOrThrow({ where: { id: caseId } });
    });
  }

  static async assign(caseId: string, assignedUserId: string, actor: Actor) {
    if (!hasPermission(actor, "academic_warning.case.assign")) {
      throw new ApiError("Bạn không có quyền phân công hồ sơ.", "FORBIDDEN", 403);
    }
    const canAssign = actorHasRole(actor, "admin") || actorHasScope(actor, "system") ||
      (actorHasRole(actor, "faculty_manager") && actorHasScope(actor, "faculty"));
    if (!canAssign) throw new ApiError("Bạn không có quyền phân công hồ sơ.", "FORBIDDEN", 403);
    const [queueCase] = await scopedQueueRows(actor, { caseId });
    if (!queueCase) throw new ApiError("Không tìm thấy hồ sơ can thiệp.", "NOT_FOUND", 404);
    if (!queueCase.student.classId || !queueCase.assessmentAcademicTermId) {
      throw new ApiError("Hồ sơ chưa xác định được lớp hoặc học kỳ.", "INVALID_ASSIGNMENT", 409);
    }
    const [target, advisorRole] = await Promise.all([
      prisma.user.findFirst({
        where: { id: assignedUserId, isActive: true, deletedAt: null },
        select: { id: true },
      }),
      prisma.role.findUnique({ where: { code: "class_advisor", isActive: true, deletedAt: null }, select: { id: true } }),
    ]);
    if (!target || !advisorRole) {
      throw new ApiError("Người được chọn không phải cố vấn học tập đang hoạt động.", "INVALID_ASSIGNEE", 400);
    }
    const [roleMembership, assignment] = await Promise.all([
      prisma.userRole.findUnique({
        where: { userId_roleId: { userId: assignedUserId, roleId: advisorRole.id } },
        select: { userId: true },
      }),
      prisma.classAdvisorAssignment.findFirst({
        where: {
          userId: assignedUserId,
          classId: queueCase.student.classId,
          academicTermId: queueCase.assessmentAcademicTermId,
          status: "active",
          revokedAt: null,
        },
        select: { id: true },
      }),
    ]);
    if (!roleMembership || !assignment) {
      throw new ApiError("Cố vấn được chọn không phụ trách lớp này trong học kỳ này.", "INVALID_ASSIGNEE", 400);
    }
    const current = await prisma.warningAction.findUnique({
      where: { id: caseId },
      select: { assignedUserId: true, updatedAt: true },
    });
    if (!current) throw new ApiError("Không tìm thấy hồ sơ can thiệp.", "NOT_FOUND", 404);
    if (current.assignedUserId === assignedUserId) return prisma.warningAction.findUniqueOrThrow({ where: { id: caseId } });
    const previousAssignedUserId = current.assignedUserId;
    const now = new Date();
    return prisma.$transaction(async (tx) => {
      const changed = await tx.warningAction.updateMany({
        where: { id: caseId, caseType: EARLY_WARNING_CASE_TYPE, updatedAt: current.updatedAt },
        data: { assignedUserId, updatedAt: now },
      });
      if (changed.count !== 1) {
        throw new ApiError("Hồ sơ vừa được người khác thay đổi. Vui lòng tải lại rồi thử lại.", "CONCURRENT_UPDATE", 409);
      }
      await tx.warningActionEvent.create({
        data: {
          warningActionId: caseId,
          eventType: previousAssignedUserId ? "REASSIGNED" : "ASSIGNED",
          actorUserId: actor.userId,
          systemGenerated: false,
          details: { previousAssignedUserId, assignedUserId },
        },
      });
      return tx.warningAction.findUniqueOrThrow({ where: { id: caseId } });
    });
  }
}
