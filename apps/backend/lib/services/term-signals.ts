/** Support signals of the term in progress, computed on read from the synced records. Writes nothing. */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isConditionalCourse, normalizeProgramCourseCode } from "../academic-course-rules";
import { compareAcademicTerms } from "../academic-terms";
import {
  admissionYear, buildTermSignals, leaveEndOrdinal, mainTermLabel, mainTermOrdinal, programTermNumber, signalLevel,
  SIGNAL_CODES, SIGNAL_LEVELS, termForecast, weakConductStreak, type SignalCode, type SignalLevel, type TermSignal, type TermSignalInput,
} from "../academic-timeline/term-signals";
import { studentScopeWhere } from "../auth/data-scope";
import type { Actor } from "../auth/types";
import { loadClassAdvisorNames } from "./class-advisors";
import type { ExportTable } from "./export";
import { classMembershipWhere, monitoredStudentWhere, studentSuspension, suspensionWhere } from "../student-monitoring-scope";
import { compareStudentOrder } from "../student-list-order";
import { studentProgressCohort } from "../student-progress-cohort";
import { lastDataUpdateAt } from "../sync/sync-service";
import { ApiError } from "../utils/api-error";
import { loadAcademicDebt } from "./academic-debt";
import { isBeforeCohortAdmission } from "./academic-standing";
import { studentWarningTermSets } from "./academic-standing-rules";
import { findEarlyWarningPolicy } from "./early-warning-policy";
import { DEFAULT_EARLY_WARNING_SETTINGS } from "./early-warning-settings";
import { loadProgramCurriculum } from "./program-curriculum";
import { loadStudentWarningSequences } from "./student-warning-sequence";

export type StudentSignals = {
  studentId: string; studentCode: string; fullName: string; classId: string | null; classCode: string | null;
  level: SignalLevel | null; signals: TermSignal[]; forecast: ReturnType<typeof termForecast> | null;
};
export type SignalSnapshot = {
  term: { id: string; label: string; isSummer: boolean } | null; dataUpdatedAt: string | null; students: Map<string, StudentSignals>;
};

type StudentDebt = NonNullable<TermSignalInput["debt"]>;

/** The list filters of the request, shared by the screen and the file. */
export function parseSignalFilters(params: URLSearchParams) {
  const level = params.get("level") || undefined, code = params.get("code") || undefined;
  if (level && level !== "ALL" && !SIGNAL_LEVELS.includes(level as SignalLevel) || code && code !== "CHAIN" && !SIGNAL_CODES.includes(code as SignalCode)) {
    throw new ApiError("Bộ lọc tín hiệu không hợp lệ.", "INVALID_FILTER", 400);
  }
  return { level: level as SignalLevel | "ALL" | undefined, code: code as SignalCode | "CHAIN" | undefined,
    classId: params.get("classId") || undefined, search: params.get("search") || undefined };
}

/** One page of the signals the actor may see, each row naming its class advisor. */
export async function listSignals(actor: Actor, filters: ReturnType<typeof parseSignalFilters>, page: number, pageSize: number) {
  // The snapshot covers the whole School; the actor's scope is applied to every request.
  const [snapshot, scope] = await Promise.all([loadSignalSnapshot(), studentScopeWhere(actor)]);
  const visible = await prisma.student.findMany({ where: { AND: [{ deletedAt: null }, signalStudentWhere(), scope] }, select: { id: true } });
  const selected = selectSignalPage(visible.flatMap(student => snapshot.students.get(student.id) ?? []), { ...filters, page, pageSize });
  const advisors = await loadClassAdvisorNames([...new Set(selected.items.flatMap(item => item.classId ?? []))]);
  return { term: snapshot.term, dataUpdatedAt: snapshot.dataUpdatedAt, ...selected,
    items: selected.items.map(item => ({ ...item, advisorName: (item.classId && advisors.get(item.classId)) || null })) };
}

const SIGNAL_LEVEL_NAMES: Record<SignalLevel, string> = { URGENT: "Khẩn", ATTENTION: "Cần chú ý", NOTE: "Lưu ý" };

/** The filtered signals as a file. No phone numbers leave the screen. */
export function signalExportTable(header: { label: string; dataUpdatedAt: string | null },
  rows: Array<StudentSignals & { advisorName: string | null }>): ExportTable {
  const updated = header.dataUpdatedAt
    ? ` · dữ liệu cập nhật lúc ${new Date(header.dataUpdatedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}` : "";
  return {
    title: "TÍN HIỆU CẦN CHÚ Ý",
    subtitle: `Học kỳ đang học ${header.label} · ${rows.length} sinh viên theo bộ lọc${updated}`,
    sheetName: "Tín hiệu",
    columns: [
      { header: "MSSV", key: "studentCode", width: 14 }, { header: "Họ và tên", key: "studentName", width: 28 },
      { header: "Lớp", key: "classCode", width: 12 }, { header: "Cố vấn", key: "advisor", width: 24 },
      { header: "Mức", key: "level", width: 13 }, { header: "Tín hiệu", key: "signals", width: 70 },
    ],
    rows: rows.map(row => ({ studentCode: row.studentCode, studentName: row.fullName, classCode: row.classCode ?? "—",
      advisor: row.advisorName ?? "Chưa phân công", level: SIGNAL_LEVEL_NAMES[row.level!],
      signals: row.signals.map(signal => signal.text).join("\n") })),
  };
}

/** Filters and pages rows already limited to what the actor may see. */
export function selectSignalPage(rows: StudentSignals[], filters: {
  level?: SignalLevel | "ALL"; code?: SignalCode | "CHAIN"; classId?: string; search?: string; page: number; pageSize: number;
}) {
  const search = filters.search?.trim().toLocaleLowerCase("vi");
  const within = rows.filter(row => row.level
    && (!filters.classId || row.classId === filters.classId || row.classCode === filters.classId)
    && (!search || `${row.studentCode} ${row.fullName}`.toLocaleLowerCase("vi").includes(search)));
  const counts: Record<SignalLevel, number> = { URGENT: 0, ATTENTION: 0, NOTE: 0 };
  const codeCounts: Partial<Record<SignalCode, number>> = {};
  for (const row of within) {
    counts[row.level!]++;
    for (const signal of row.signals) codeCounts[signal.code] = (codeCounts[signal.code] || 0) + 1;
  }
  const wanted: SignalCode[] = filters.code === "CHAIN" ? ["CHAIN_DISMISSAL", "CHAIN_ATTENTION"] : filters.code ? [filters.code] : [];
  // Without a chosen level or kind, students who only have notes stay out of the list.
  const levels: SignalLevel[] = filters.level && filters.level !== "ALL" ? [filters.level]
    : filters.level === "ALL" || filters.code ? SIGNAL_LEVELS : ["URGENT", "ATTENTION"];
  const matched = within.filter(row => levels.includes(row.level!) && (!wanted.length || row.signals.some(signal => wanted.includes(signal.code))));
  const key = (row: StudentSignals) => ({ id: row.studentId, classCode: row.classCode, fullName: row.fullName, studentCode: row.studentCode });
  matched.sort((a, b) => SIGNAL_LEVELS.indexOf(a.level!) - SIGNAL_LEVELS.indexOf(b.level!) || compareStudentOrder(key(a), key(b)));
  const start = (filters.page - 1) * filters.pageSize;
  return { items: matched.slice(start, start + filters.pageSize), total: matched.length, page: filters.page, pageSize: filters.pageSize,
    totalPages: Math.ceil(matched.length / filters.pageSize), counts, codeCounts };
}

/** Monitored students, and students still in a class whose studies are paused. */
export function signalStudentWhere(now = new Date()): Prisma.StudentWhereInput {
  return { OR: [monitoredStudentWhere(undefined, now),
    { ...classMembershipWhere(undefined, now), studySuspensions: { some: suspensionWhere(undefined, now) } }] };
}

async function debtWatchFrom() {
  try {
    return (await findEarlyWarningPolicy()).definition.advisory.earlyWarning?.debtMonitoringFrom ?? DEFAULT_EARLY_WARNING_SETTINGS.debtMonitoringFrom;
  } catch (error) {
    if (error instanceof ApiError && error.code === "QD600_POLICY_NOT_FOUND") return DEFAULT_EARLY_WARNING_SETTINGS.debtMonitoringFrom;
    throw error;
  }
}

/** Debt up to the term before the current one. Students whose calculation is incomplete are left out. */
async function loadDebts(
  students: Array<{ id: string; programCode: string }>, programs: Array<{ id: string; sProgramCode: string }>,
  cutoffTermId: string, registered: ReadonlyMap<string, ReadonlySet<string>>,
) {
  const debts = new Map<string, StudentDebt>(), lastSemesters = new Map<string, number>();
  for (const program of programs) {
    const ids = students.filter(student => student.programCode === program.sProgramCode).map(student => student.id);
    if (!ids.length) continue;
    const curriculum = await loadProgramCurriculum(program.id);
    const lastSemester = Math.max(0, ...curriculum.map(course => course.semesterNo ?? 0));
    if (lastSemester) lastSemesters.set(program.sProgramCode, lastSemester);
    if (!cutoffTermId) continue;
    const normalize = (code: string) => normalizeProgramCourseCode(code, program.sProgramCode);
    const names = new Map(curriculum.map(course => [normalize(course.courseCode), course.courseName]));
    for (const [studentId, debt] of await loadAcademicDebt(ids, program.id, cutoffTermId)) {
      if (debt.dataStatus !== "COMPLETE" || debt.accumulatedDebtCredits === null) continue;
      const taking = registered.get(studentId);
      const owed = new Map(debt.outstandingCourses.map(code => [normalize(code), code]));
      debts.set(studentId, { credits: debt.accumulatedDebtCredits,
        unregistered: [...owed].filter(([key]) => !taking?.has(key)).map(([key, code]) => ({ code, name: names.get(key) || code })) });
    }
  }
  return { debts, lastSemesters };
}

export async function computeTermSignals(studentIds: string[], now = new Date()): Promise<SignalSnapshot> {
  const [{ timeline, views, decisions }, dataUpdatedAt] = await Promise.all([loadStudentWarningSequences(studentIds), lastDataUpdateAt()]);
  const snapshot: SignalSnapshot = { term: null, dataUpdatedAt, students: new Map() };
  const current = timeline.find(term => term.isCurrent && !term.isSummer) || timeline.find(term => term.isCurrent);
  if (!current) return snapshot;
  const label = (term: { termOrder: number; academicYearCode: string }) => `HK0${term.termOrder} ${term.academicYearCode}`;
  snapshot.term = { id: current.id, label: label(current), isSummer: current.isSummer };

  const earlier = timeline.filter(term => compareAcademicTerms(term, current) < 0).sort(compareAcademicTerms);
  const previousMain = earlier.filter(term => !term.isSummer).at(-1) ?? null;
  const latestMain = current.isSummer ? previousMain : current;

  const students = await prisma.student.findMany({ where: { id: { in: studentIds }, deletedAt: null },
    select: { id: true, sStudentId: true, sFullName: true, sClassStudentId: true, sStudyProgramId: true, progressCohortCode: true, progressCohortFromYear: true } });
  const classCodes = [...new Set(students.map(student => student.sClassStudentId).filter((code): code is string => Boolean(code)))];
  const programCodes = [...new Set(students.map(student => student.sStudyProgramId).filter((code): code is string => Boolean(code)))];
  const [classes, programs, offerings, anyRegistration, pastOfferings, suspensions, conductTerms, conductRecords, watchFrom] = await Promise.all([
    prisma.class.findMany({ where: { classId: { in: classCodes }, deletedAt: null }, select: { id: true, classId: true, cohortId: true } }),
    prisma.trainingProgram.findMany({ where: { sProgramCode: { in: programCodes }, deletedAt: null }, select: { id: true, sProgramCode: true } }),
    // Zero-credit SHCD activity records do not establish course registration.
    prisma.studentCourseOffering.findMany({ where: { studentId: { in: studentIds }, academicTermId: { in: [current.id, ...(previousMain ? [previousMain.id] : [])] }, sCredits: { gt: 0 } },
      select: { studentId: true, academicTermId: true, sCurriculumId: true, sCourseName: true, sCredits: true } }),
    prisma.studentCourseOffering.findFirst({ where: { academicTermId: current.id, sCredits: { gt: 0 } }, select: { id: true } }),
    // Only the summer load limit depends on whether a course was taken before.
    current.isSummer && earlier.length ? prisma.studentCourseOffering.findMany({ where: { studentId: { in: studentIds }, academicTermId: { in: earlier.map(term => term.id) } },
      select: { studentId: true, academicTermId: true, sCurriculumId: true, sCourseName: true, sCredits: true } }) : Promise.resolve([]),
    prisma.studentStudySuspension.findMany({ where: { studentId: { in: studentIds }, isRevoked: false } }),
    // The latest recognised conduct term is a fact about the School, not about the requested students.
    prisma.studentConductRecord.findMany({ where: { statusId: "1", lastScore: { not: null } }, distinct: ["academicTermId"], select: { academicTermId: true } }),
    prisma.studentConductRecord.findMany({ where: { studentId: { in: studentIds }, statusId: "1", lastScore: { not: null } },
      select: { studentId: true, academicTermId: true, lastScore: true } }),
    debtWatchFrom(),
  ]);
  const cohortIds = [...new Set(classes.map(row => row.cohortId).filter((id): id is string => Boolean(id)))];
  const cohorts = cohortIds.length ? await prisma.cohort.findMany({ where: { id: { in: cohortIds } }, select: { id: true, sCohortName: true } }) : [];
  const classByCode = new Map(classes.map(row => [row.classId, row]));
  const cohortNames = new Map(cohorts.map(row => [row.id, row.sCohortName]));
  const programOf = new Map(students.map(student => [student.id, student.sStudyProgramId || ""]));

  const group = <T extends { studentId: string }>(rows: T[]) => {
    const result = new Map<string, T[]>();
    for (const row of rows) result.set(row.studentId, [...(result.get(row.studentId) || []), row]);
    return result;
  };
  const codeOf = (studentId: string, code: string) => normalizeProgramCourseCode(code, programOf.get(studentId));
  const offeringsByStudent = group(offerings), pastByStudent = group(pastOfferings), suspensionsByStudent = group(suspensions), conductByStudent = group(conductRecords);
  const registered = new Map([...offeringsByStudent].map(([studentId, rows]) =>
    [studentId, new Set(rows.filter(row => row.academicTermId === current.id).map(row => codeOf(studentId, row.sCurriculumId)))]));
  const { debts, lastSemesters } = await loadDebts(students.map(student => ({ id: student.id, programCode: programOf.get(student.id)! })),
    programs, earlier.at(-1)?.id ?? "", registered);

  const conductTermIds = new Set(conductTerms.map(row => row.academicTermId));
  const mainTerms = [...earlier, current].filter(term => !term.isSummer);
  const conductEnd = mainTerms.findLastIndex(term => conductTermIds.has(term.id));
  const conductWindow = mainTerms.slice(0, conductEnd + 1).map(term => ({ id: term.id, label: label(term) }));

  for (const student of students) {
    const studentClass = student.sClassStudentId ? classByCode.get(student.sClassStudentId) : undefined;
    const cohortName = (studentClass?.cohortId && cohortNames.get(studentClass.cohortId)) || "";
    const ownDecisions = decisions.get(student.id) || [];
    const leaveTerms = studentWarningTermSets(ownDecisions, timeline, now).leave;
    const suspension = studentSuspension({ studySuspensions: suspensionsByStudent.get(student.id) }, undefined, now);
    let leave: TermSignalInput["leave"] = null;
    if (suspension && !suspensionsByStudent.get(student.id)!.find(row => row.decisionId === suspension.decisionId)?.returnDecisionId && latestMain) {
      const fullText = ownDecisions.find(decision => decision.id === suspension.decisionId)?.fullText || "";
      const end = leaveEndOrdinal({ fullText, fromYear: suspension.fromYear, fromTerm: suspension.fromTerm });
      if (end === null) leave = { state: "CHECK" };
      else if (mainTermOrdinal(latestMain) > end) leave = { state: "EXPIRED", lastTermLabel: mainTermLabel(end) };
    }

    const own = offeringsByStudent.get(student.id) || [];
    const taken = new Set((pastByStudent.get(student.id) || []).map(row => codeOf(student.id, row.sCurriculumId)));
    const registrations = own.filter(row => row.academicTermId === current.id);
    const programCode = programOf.get(student.id)!;
    const progressCohortCode = studentProgressCohort(student, current.academicYearCode);
    const startYear = admissionYear({ cohortName, progressCohortCode });
    const lastSemester = lastSemesters.get(programCode);
    const debt = debts.get(student.id) ?? null;
    const onLeaveThisTerm = leaveTerms.has(current.id);
    const signals = buildTermSignals({
      termLabel: snapshot.term.label, isSummer: current.isSummer, previousMainTermLabel: previousMain ? label(previousMain) : null,
      suspended: Boolean(suspension), leave, onLeaveThisTerm,
      previousTermExcused: Boolean(previousMain && (leaveTerms.has(previousMain.id) || isBeforeCohortAdmission(previousMain.academicYearCode, cohortName))),
      registrationsOpen: Boolean(anyRegistration),
      courses: registrations.map(row => ({ code: codeOf(student.id, row.sCurriculumId), credits: row.sCredits, takenBefore: taken.has(codeOf(student.id, row.sCurriculumId)) })),
      previousCourseCount: own.filter(row => row.academicTermId === previousMain?.id).length,
      finalTerm: startYear && lastSemester ? programTermNumber(startYear, current) >= lastSemester : null,
      sequence: views.get(student.id)?.sequence ?? null,
      conductStreak: weakConductStreak(conductWindow, new Map((conductByStudent.get(student.id) || []).map(row => [row.academicTermId, Number(row.lastScore)]))),
      debt, debtWatchFrom: watchFrom,
    });
    // Article 18 counts credits without the conditional courses.
    const countedCredits = new Map(registrations.filter(row => !isConditionalCourse(row.sCurriculumId, row.sCourseName))
      .map(row => [codeOf(student.id, row.sCurriculumId), row.sCredits]));
    snapshot.students.set(student.id, {
      studentId: student.id, studentCode: student.sStudentId, fullName: student.sFullName,
      classId: studentClass?.id ?? null, classCode: studentClass?.classId ?? student.sClassStudentId ?? null,
      level: signalLevel(signals), signals,
      forecast: suspension || onLeaveThisTerm ? null
        : termForecast({ registeredCredits: [...countedCredits.values()].reduce((sum, credits) => sum + credits, 0), debtCredits: debt?.credits ?? null }),
    });
  }
  return snapshot;
}

/** Changes whenever something the signals are computed from changes. */
async function snapshotKey(now: Date) {
  const [term, dataUpdatedAt, run, policy, decisions, suspensions] = await Promise.all([
    prisma.academicTerm.findFirst({ where: { isCurrent: true, deletedAt: null }, orderBy: { sIsSummer: "asc" }, select: { id: true } }),
    lastDataUpdateAt(),
    prisma.academicWarningRun.findFirst({ where: { status: "completed", runMode: "OFFICIAL" }, orderBy: { completedAt: "desc" }, select: { id: true } }),
    prisma.academicWarningPolicy.findFirst({ where: { status: "draft" }, orderBy: { updatedAt: "desc" }, select: { id: true, updatedAt: true } }),
    prisma.studentDecision.aggregate({ _max: { updatedAt: true } }),
    prisma.studentStudySuspension.aggregate({ _max: { updatedAt: true } }),
  ]);
  return JSON.stringify([term?.id, dataUpdatedAt, run?.id, policy?.id, policy?.updatedAt, decisions._max.updatedAt, suspensions._max.updatedAt,
    now.toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" })]);
}

let cached: { key: string; value: Promise<SignalSnapshot> } | null = null;

export function clearSignalSnapshotCache() {
  cached = null;
}

/** The snapshot of every student of `signalStudentWhere()`, shared until the data changes. */
export async function loadSignalSnapshot(now = new Date()): Promise<SignalSnapshot> {
  const key = await snapshotKey(now);
  if (cached?.key === key) return cached.value;
  const entry = { key, value: prisma.student.findMany({ where: signalStudentWhere(now), select: { id: true } })
    .then(rows => computeTermSignals(rows.map(row => row.id), now)) };
  cached = entry;
  // A failed computation is retried by the next call.
  entry.value.catch(() => { if (cached === entry) cached = null; });
  return entry.value;
}
