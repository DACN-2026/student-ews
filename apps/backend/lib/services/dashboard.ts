import { monitoredStudentWhere } from "../student-monitoring-scope";
import { distributeAcademicBands } from "../academic-bands";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { ReportsService } from "@/lib/services/reports";
import { buildAcademicTermLinks } from "@/lib/academic-terms";
import { StudentTrainingProgressService } from "@/lib/services/student-training-progress";
import { isFinalCohortTerm } from "../final-cohort";
import { classesAdmittedAfter, graduationForecastCounts, graduationForecastReason, progressAssessmentFor, summerScope, termAnchor, warningStudentsMetric } from "./dashboard-period";

interface DashboardFilters {
  academicYear?: string;
  termCode?: string;
  programCode?: string;
  classId?: string;
  gpaScope?: string;
  gpaAggregation?: string;
  page?: number;
  pageSize?: number;
  cohortId?: string;
  trainingProgramId?: string;
  academicTermId?: string;
  warningLevel?: string;
  supportStatus?: string;
}

type WarningSnapshot = {
  runId: string;
  studentId: string;
  classId: string | null;
  cohortId: string | null;
  sStudentId: string;
  sStudentName: string;
  sClassName: string | null;
  sProgramCode: string | null;
  termGpa4: Prisma.Decimal | null;
  cumulativeGpa4: Prisma.Decimal | null;
  registrationStatus: string;
  scheduleStatus: string;
  maxSeverity: string;
  reasonCount: number;
};

const availableMetric = (value: number, numerator?: number, denominator?: number) => ({
  value,
  ...(numerator === undefined ? {} : { numerator }),
  ...(denominator === undefined ? {} : { denominator }),
  status: "available",
});

const unavailableMetric = (reason = "Chưa có dữ liệu cho bộ lọc đã chọn.") => ({
  value: null,
  status: "unavailable",
  reason,
});

export function dashboardProgressStatus(status: string) {
  return status === "ON_TRACK" ? "on_track" : status === "BEHIND" ? "behind_schedule" : "data_error";
}

function percentage(pass: number, total: number) {
  return total ? availableMetric((pass * 100) / total, pass, total) : unavailableMetric();
}

function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function decimalNumber(value: Prisma.Decimal | null) {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function progressPoint(
  code: string,
  name: string,
  rows: Array<Record<string, any>>,
  field: "scheduleStatus" | "registrationStatus",
) {
  const values = rows.map((row) => String(row[field] || ""));
  if (field === "scheduleStatus") {
    return {
      code,
      name,
      total: rows.length,
      pass: values.filter((value) => value === "on_track").length,
      fail: values.filter((value) => value === "behind_schedule").length,
      pending: values.filter((value) => value === "pending_result").length,
      error: values.filter((value) => value === "data_error" || value === "no_due_plan").length,
    };
  }
  return {
    code,
    name,
    total: rows.length,
    pass: values.filter((value) => value === "pass").length,
    fail: values.filter((value) => value === "fail").length,
    pending: values.filter((value) => value === "pending").length,
    error: values.filter((value) => value === "data_error").length,
  };
}

export class DashboardService {
  /** The same summary for a chosen term. Its stated type keeps the call below from defining its own type. */
  private static forTerm(...args: [DashboardFilters, Prisma.StudentWhereInput, Prisma.AcademicWarningRunWhereInput, boolean]): Promise<never> {
    return DashboardService.getSummary(...args) as Promise<never>;
  }

  static async getSummary(
    filters: DashboardFilters = {},
    studentScope: Prisma.StudentWhereInput = {},
    warningScope: Prisma.AcademicWarningRunWhereInput = {},
    includeAcademicWarnings = true,
  ) {
    const page = filters.page && filters.page > 0 ? filters.page : 1;
    const pageSize = filters.pageSize && filters.pageSize > 0 ? Math.min(filters.pageSize, 100) : 10;
    let gpaScope = filters.gpaScope === "term" && filters.academicYear && filters.termCode
      ? "term"
      : "cumulative";
    const gpaAggregation = filters.gpaAggregation === "average" ? "average" : "median";

    const selectedProgram = filters.trainingProgramId
      ? await prisma.trainingProgram.findFirst({ where: { id: filters.trainingProgramId, deletedAt: null } })
      : filters.programCode
        ? await prisma.trainingProgram.findFirst({ where: { sProgramCode: filters.programCode, deletedAt: null } })
        : null;

    const filteredClasses = filters.classId || filters.cohortId
      ? await prisma.class.findMany({
          where: {
            deletedAt: null,
            isActive: true,
            ...(filters.classId ? { id: filters.classId } : {}),
            ...(filters.cohortId ? { cohortId: filters.cohortId } : {}),
          },
        })
      : null;
    const supportConditions: Prisma.StudentWhereInput[] = [];
    if (filters.supportStatus) {
      const actions = await prisma.warningAction.findMany({
        orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
        select: { studentId: true, status: true },
      });
      const latestByStudent = new Map<string, string>();
      for (const action of actions) {
        if (!latestByStudent.has(action.studentId)) latestByStudent.set(action.studentId, action.status);
      }
      if (filters.supportStatus === "NONE") {
        supportConditions.push({ id: { notIn: [...latestByStudent.keys()] } });
      } else {
        supportConditions.push({ id: { in: [...latestByStudent]
          .filter(([, status]) => status === filters.supportStatus)
          .map(([studentId]) => studentId) } });
      }
    }
    let selectedYear = filters.academicYear
      ? await prisma.academicYear.findFirst({ where: { sYearCode: filters.academicYear, deletedAt: null } })
      : null;
    let selectedTerm = filters.academicTermId
      ? await prisma.academicTerm.findFirst({ where: { id: filters.academicTermId, deletedAt: null } })
      : null;
    if (!selectedTerm && filters.termCode) {
      if (selectedYear) {
        selectedTerm = await prisma.academicTerm.findFirst({
          where: { academicYearId: selectedYear.id, sTermCode: filters.termCode.toUpperCase(), deletedAt: null },
        });
      } else {
        const currentOrLatestYear =
          (await prisma.academicYear.findFirst({ where: { isCurrent: true, deletedAt: null } })) ||
          (await prisma.academicYear.findFirst({ where: { deletedAt: null }, orderBy: { sYearCode: "desc" } }));
        if (currentOrLatestYear) {
          selectedTerm = await prisma.academicTerm.findFirst({
            where: { academicYearId: currentOrLatestYear.id, sTermCode: filters.termCode.toUpperCase(), deletedAt: null },
          });
        }
        if (!selectedTerm) {
          selectedTerm = await prisma.academicTerm.findFirst({
            where: { sTermCode: filters.termCode.toUpperCase(), deletedAt: null },
            orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
          });
        }
      }
    }
    if (selectedTerm && !selectedYear) {
      selectedYear = await prisma.academicYear.findFirst({ where: { id: selectedTerm.academicYearId, deletedAt: null } });
    }
    if (filters.gpaScope === "term" && (selectedTerm || filters.termCode)) {
      gpaScope = "term";
    }

    // A past period counts only students who had been admitted by then.
    const admittedLater = selectedYear
      ? classesAdmittedAfter(...await Promise.all([
          prisma.class.findMany({ where: { deletedAt: null }, select: { classId: true, cohortId: true } }),
          prisma.cohort.findMany({ where: { deletedAt: null }, select: { id: true, sCohortName: true } }),
        ]), selectedYear.sYearCode)
      : [];

    const studentWhere: Prisma.StudentWhereInput = {
      AND: [
        monitoredStudentWhere(selectedTerm && selectedYear ? { yearCode: selectedYear.sYearCode, termOrder: selectedTerm.sTermOrder } : undefined),
        studentScope,
        ...(filters.trainingProgramId || filters.programCode
          ? [{ sStudyProgramId: selectedProgram ? selectedProgram.sProgramCode : { in: [] } }]
          : []),
        ...(filteredClasses ? [{ sClassStudentId: { in: filteredClasses.map((item) => item.classId) } }] : []),
        ...supportConditions,
        ...(admittedLater.length ? [{ OR: [{ sClassStudentId: null }, { sClassStudentId: { notIn: admittedLater } }] }] : []),
      ],
    };
    const scopedStudents = await prisma.student.findMany({
      where: studentWhere,
      select: { id: true, sClassStudentId: true, sStudyProgramId: true },
    });
    const scopedStudentIds = scopedStudents.map((student) => student.id);

    const hasExplicitTermFilter = Boolean(filters.academicTermId || filters.termCode);
    const summer = hasExplicitTermFilter && selectedTerm?.sIsSummer
      ? summerScope(selectedTerm.id,
          await prisma.academicTerm.findMany({ where: { deletedAt: null } }),
          await prisma.academicYear.findMany({ where: { deletedAt: null }, select: { id: true, sYearCode: true } }))
      : null;
    const liveWarningReport = includeAcademicWarnings && !summer
      ? await ReportsService.academicWarningStudents(
          {
            page,
            pageSize,
            academicTermId: hasExplicitTermFilter ? selectedTerm?.id || "__invalid_term__" : undefined,
            academicYearId: selectedYear?.id,
            severity: filters.warningLevel,
          },
          studentWhere,
        )
      : {
          items: [], total: 0, page, pageSize, totalPages: 0,
          counts: { students: 0, evaluated: 0, available: 0, termGpaAvailable: 0, cumulativeGpaAvailable: 0, unassessed: 0, high: 0, medium: 0, safe: 0 },
          policy: null,
          mode: { code: "permission_required", label: "Yêu cầu academic_warning.read", source: "UNAVAILABLE", runIds: [], evaluator: "academic-warning-rules", periodSelection: "none", generatedAt: new Date().toISOString() },
          latestPeriod: null,
          trend: [],
          classBreakdown: [],
          reportContext: { isSummer: false, classification: "unavailable", participantStudents: 0, scopedStudents: 0, coverage: 0, note: null },
          filterOptions: { terms: [] },
        };
    // With no period chosen the page names the latest evaluated term, so it must read it as selected.
    if (!filters.academicTermId && !filters.termCode && !filters.academicYear && liveWarningReport.latestPeriod) {
      return DashboardService.forTerm({ ...filters, academicTermId: liveWarningReport.latestPeriod.academicTermId },
        studentScope, warningScope, includeAcademicWarnings);
    }
    if (!hasExplicitTermFilter && liveWarningReport.latestPeriod) {
      selectedTerm = await prisma.academicTerm.findFirst({
        where: { id: liveWarningReport.latestPeriod.academicTermId, deletedAt: null },
      });
      if (selectedTerm) {
        selectedYear = await prisma.academicYear.findFirst({
          where: { id: selectedTerm.academicYearId, deletedAt: null },
        });
      }
    }
    // Resolve an explicit year to a term; never silently use today's progress
    // under a historical filter. With no reporting period, use the current one.
    if (!selectedTerm) {
      selectedTerm = await prisma.academicTerm.findFirst({
        where: { deletedAt: null, ...(selectedYear ? { academicYearId: selectedYear.id } : { isCurrent: true }) },
        orderBy: [{ isCurrent: "desc" }, { sTermOrder: "desc" }],
      });
      if (selectedTerm && !selectedYear) selectedYear = await prisma.academicYear.findFirst({ where: { id: selectedTerm.academicYearId, deletedAt: null } });
    }
    const progressAssessment = selectedTerm && selectedYear ? progressAssessmentFor(selectedTerm, selectedYear.sYearCode) : undefined;
    const progressStudentWhere: Prisma.StudentWhereInput = { AND: [
      monitoredStudentWhere(progressAssessment ? { yearCode: progressAssessment.academicYear, termOrder: progressAssessment.termOrder } : undefined),
      studentScope,
      ...(Array.isArray(studentWhere.AND) ? studentWhere.AND.slice(2) : []),
    ] };
    const directGpaRows = !scopedStudentIds.length
      ? []
      : gpaScope === "term"
        ? selectedTerm
          ? (await prisma.studentTermSummary.findMany({
              where: { studentId: { in: scopedStudentIds }, academicTermId: selectedTerm.id },
              select: { studentId: true, sProgramCode: true, gpa4: true },
            })).map((row) => ({ ...row, value: row.gpa4 }))
          : []
        : (await prisma.studentCumulativeSummary.findMany({
            where: { studentId: { in: scopedStudentIds } },
            orderBy: { refreshedAt: "desc" },
            select: { studentId: true, sProgramCode: true, cumulativeGpa4: true },
          })).map((row) => ({
            studentId: row.studentId,
            sProgramCode: row.sProgramCode,
            value: row.cumulativeGpa4,
          }));
    const scopedStudentMap = new Map(scopedStudents.map((student) => [student.id, student]));
    const directGpaByStudent = new Map<string, number>();
    for (const row of directGpaRows) {
      if (directGpaByStudent.has(row.studentId)) continue;
      const student = scopedStudentMap.get(row.studentId);
      if (student?.sStudyProgramId && row.sProgramCode && student.sStudyProgramId !== row.sProgramCode) continue;
      const value = decimalNumber(row.value);
      if (value !== null) directGpaByStudent.set(row.studentId, value);
    }

    const conductRows = selectedTerm && scopedStudentIds.length
      ? await prisma.studentConductRecord.findMany({
          where: { studentId: { in: scopedStudentIds }, academicTermId: selectedTerm.id },
          select: { id: true, studentId: true, sClassStudentId: true, statusId: true, lastScore: true },
        })
      : [];
    const approvedConduct = conductRows.flatMap((row) =>
      row.statusId === "1" && row.lastScore != null
        ? [{ ...row, score: Number(row.lastScore) }]
        : [],
    );
    const conductValues = approvedConduct.map((row) => row.score);
    const conductGroups = [
      { name: "Xuất sắc", min: 90, max: 101 },
      { name: "Tốt", min: 80, max: 90 },
      { name: "Khá", min: 65, max: 80 },
      { name: "Trung bình", min: 50, max: 65 },
      { name: "Yếu", min: 35, max: 50 },
      { name: "Kém", min: 0, max: 35 },
    ].map((group) => ({
      name: group.name,
      count: conductValues.filter((score) => score >= group.min && score < group.max).length,
    }));

    const [gpaHistoryRows, chronologyTerms, chronologyYears] = await Promise.all([scopedStudentIds.length ? prisma.$queryRaw<Array<{
      student_id: string;
      academic_term_id: string;
      s_program_code: string;
      gpa_4: unknown;
      s_year_code: string;
      s_term_code: string;
      s_term_order: number;
      s_is_summer: boolean;
    }>>`
      SELECT s.student_id::text, s.academic_term_id::text, s.s_program_code, s.gpa_4,
             y.s_year_code, t.s_term_code, t.s_term_order, t.s_is_summer
      FROM student_term_summaries s
      JOIN academic_terms t ON t.id = s.academic_term_id
      JOIN academic_years y ON y.id = t.academic_year_id
      WHERE s.student_id = ANY(${scopedStudentIds}::uuid[]) AND s.gpa_4 IS NOT NULL
      ORDER BY y.s_year_code, t.s_term_order
    ` : Promise.resolve([]),
    prisma.academicTerm.findMany({ where: { deletedAt: null } }),
    prisma.academicYear.findMany({ where: { deletedAt: null }, select: { id: true, sYearCode: true } }),
    ]);
    const chronologyYearCodes = new Map(chronologyYears.map((year) => [year.id, year.sYearCode]));
    const termLinks = buildAcademicTermLinks(chronologyTerms.map((term) => ({
      id: term.id,
      academicYearId: term.academicYearId,
      academicYearCode: chronologyYearCodes.get(term.academicYearId) || "",
      termOrder: term.sTermOrder,
      isSummer: term.sIsSummer,
      startDate: term.startDate,
      endDate: term.endDate,
    })));
    const chronologyTermMap = new Map(chronologyTerms.map((term) => [term.id, term]));
    const trendGroups = new Map<string, {
      label: string;
      academicYear: string;
      termCode: string;
      order: string;
      isSummer: boolean;
      values: number[];
    }>();
    for (const row of gpaHistoryRows) {
      const student = scopedStudentMap.get(row.student_id);
      if (student?.sStudyProgramId && row.s_program_code !== student.sStudyProgramId) continue;
      const key = row.academic_term_id;
      const group = trendGroups.get(key) || {
        label: `${row.s_term_code} ${row.s_year_code}`,
        academicYear: row.s_year_code,
        termCode: row.s_term_code,
        order: `${row.s_year_code}|${String(row.s_term_order).padStart(2, "0")}`,
        isSummer: row.s_is_summer,
        values: [],
      };
      group.values.push(Number(row.gpa_4));
      trendGroups.set(key, group);
    }
    const selectedOrder = selectedTerm && selectedYear
      ? `${selectedYear.sYearCode}|${String(selectedTerm.sTermOrder).padStart(2, "0")}`
      : null;
    const gpaTrend = [...trendGroups.values()]
      .filter((group) => !selectedOrder || group.order <= selectedOrder)
      .sort((left, right) => left.order.localeCompare(right.order))
      .slice(-8)
      .map((group) => {
        const average = group.values.reduce((sum, value) => sum + value, 0) / group.values.length;
        const termId = [...trendGroups].find(([, candidate]) => candidate === group)?.[0] || null;
        const links = termId ? termLinks.get(termId) : null;
        const relatedMain = links?.previousMainTermId ? chronologyTermMap.get(links.previousMainTermId) : null;
        return {
          academicTermId: termId,
          label: group.label,
          academicYear: group.academicYear,
          termCode: group.termCode,
          isSummer: group.isSummer,
          average,
          officialAverage: group.isSummer ? null : average,
          descriptiveSummerAverage: group.isSummer ? average : null,
          studentCount: group.values.length,
          count: group.values.length,
          coverage: scopedStudents.length ? group.values.length / scopedStudents.length : 0,
          calculationMode: group.isSummer ? "raw_summer_descriptive" : "source_term_summary",
          mergedIntoMainTerm: relatedMain ? {
            academicTermId: relatedMain.id,
            termCode: relatedMain.sTermCode,
            academicYear: chronologyYearCodes.get(relatedMain.academicYearId) || null,
            status: "source_merge_unverified",
          } : null,
        };
      });

    const warningFilter: Prisma.AcademicWarningRunWhereInput = {
      status: "completed",
      runMode: "OFFICIAL",
      ...(filters.cohortId ? { cohortId: filters.cohortId } : {}),
    };
    if (filters.trainingProgramId || filters.programCode) {
      warningFilter.trainingProgramId = selectedProgram ? selectedProgram.id : { in: [] };
    }
    if (hasExplicitTermFilter && selectedTerm) {
      warningFilter.assessmentAcademicTermId = selectedTerm.id;
    }

    const progressFilter: Prisma.TrainingProgressCompletionRunWhereInput = {
      status: "completed",
      publicationStatus: "active", evaluationMode: "standard",
      ...(filters.cohortId ? { cohortId: filters.cohortId } : {}),
      ...(selectedProgram
        ? { trainingProgramId: selectedProgram.id }
        : filters.trainingProgramId || filters.programCode
        ? { trainingProgramId: { in: [] } }
        : {}),
      ...(selectedTerm ? { assessmentAcademicTermId: selectedTerm.id } : {}),
    };

    const gradEvalFilter: Prisma.GraduationEvaluationWhereInput = {
      status: "completed",
      ...(filters.cohortId ? { cohortId: filters.cohortId } : {}),
      ...(selectedProgram
        ? { trainingProgramId: selectedProgram.id }
        : filters.trainingProgramId || filters.programCode
        ? { trainingProgramId: { in: [] } }
        : {}),
      ...(hasExplicitTermFilter && selectedTerm ? { assessmentAcademicTermId: selectedTerm.id } : {}),
    };
    // A year filter without a term still names a period: never show another year's evaluation.
    if (filters.academicYear && !hasExplicitTermFilter) {
      const yearTerms = selectedYear
        ? await prisma.academicTerm.findMany({ where: { academicYearId: selectedYear.id, deletedAt: null }, select: { id: true } })
        : [];
      gradEvalFilter.assessmentAcademicTermId = { in: yearTerms.map((term) => term.id) };
    }

    const [
      years,
      programs,
      allVisibleClasses,
      cohorts,
      completedRuns,
      completionRuns,
      calcRuns,
      gradEvals,
    ] = await Promise.all([
      prisma.academicYear.findMany({ where: { deletedAt: null }, orderBy: { sYearCode: "desc" } }),
      prisma.trainingProgram.findMany({ where: { deletedAt: null, status: "active" }, orderBy: { sProgramName: "asc" } }),
      prisma.class.findMany({ where: { deletedAt: null, isActive: true }, orderBy: { className: "asc" } }),
      prisma.cohort.findMany({ where: { deletedAt: null, isActive: true }, orderBy: { sCohortName: "asc" } }),
      includeAcademicWarnings ? prisma.academicWarningRun.findMany({
        where: {
          AND: [
            warningFilter,
            warningScope,
          ],
        },
        orderBy: [{ completedAt: "desc" }, { startedAt: "desc" }],
        take: 500,
        omit: { sourceSnapshot: true },
      }) : Promise.resolve([]),
      prisma.trainingProgressCompletionRun.findMany({
        omit: { sourceSnapshot: true },
        where: progressFilter,
        orderBy: [{ completedAt: "desc" }, { startedAt: "desc" }],
        take: 500,
      }),
      prisma.trainingProgressCalculationRun.findMany({
        omit: { sourceSnapshot: true },
        where: { status: "completed" },
        orderBy: [{ completedAt: "desc" }, { startedAt: "desc" }],
        take: 500,
      }),
      prisma.graduationEvaluation.findMany({
        omit: { sourceSnapshot: true },
        where: gradEvalFilter,
        orderBy: [{ evaluatedAt: "desc" }, { createdAt: "desc" }],
        take: 500,
      }),
    ]);

    const latestRunByScope = new Map<string, (typeof completedRuns)[number]>();
    for (const run of completedRuns) {
      const key = `${run.cohortId}:${run.trainingProgramId}:${run.assessmentAcademicTermId}`;
      if (!latestRunByScope.has(key)) latestRunByScope.set(key, run);
    }
    const latestRuns = [...latestRunByScope.values()];

    const latestCompletionByScope = new Map<string, (typeof completionRuns)[number]>();
    for (const run of completionRuns) {
      const key = `${run.cohortId}:${run.trainingProgramId}`;
      if (!latestCompletionByScope.has(key)) latestCompletionByScope.set(key, run);
    }
    const latestCompletionRuns = [...latestCompletionByScope.values()];

    const latestCalcByPlan = new Map<string, (typeof calcRuns)[number]>();
    for (const r of calcRuns) {
      if (!latestCalcByPlan.has(r.planId)) latestCalcByPlan.set(r.planId, r);
    }
    const latestCalcRuns = [...latestCalcByPlan.values()];

    const latestGradByScope = new Map<string, (typeof gradEvals)[number]>();
    for (const g of gradEvals) {
      const key = `${g.cohortId}:${g.trainingProgramId}`;
      if (!latestGradByScope.has(key)) latestGradByScope.set(key, g);
    }
    const latestGradEvals = [...latestGradByScope.values()];

    const [warningRows, completionStudentRows, calcStudentRows, gradStudentRows, liveProgressOverview] = await Promise.all([
      latestRuns.length && scopedStudentIds.length
        ? prisma.academicWarningStudentResult.findMany({
            where: { runId: { in: latestRuns.map((run) => run.id) }, studentId: { in: scopedStudentIds } },
            select: {
              runId: true,
              studentId: true,
              classId: true,
              cohortId: true,
              sStudentId: true,
              sStudentName: true,
              sClassName: true,
              sProgramCode: true,
              termGpa4: true,
              cumulativeGpa4: true,
              registrationStatus: true,
              scheduleStatus: true,
              maxSeverity: true,
              reasonCount: true,
            },
          })
        : [],
      latestCompletionRuns.length && scopedStudentIds.length
        ? prisma.trainingProgressCompletionStudentResult.findMany({
            where: { runId: { in: latestCompletionRuns.map((run) => run.id) }, studentId: { in: scopedStudentIds } },
            select: {
              runId: true,
              studentId: true,
              classId: true,
              cohortId: true,
              sStudentId: true,
              sStudentName: true,
              sClassName: true,
              sProgramCode: true,
              scheduleStatus: true,
              programCompletionStatus: true,
            },
          })
        : [],
      latestCalcRuns.length && scopedStudentIds.length
        ? prisma.trainingProgressStudentResult.findMany({
            where: { runId: { in: latestCalcRuns.map((run) => run.id) }, studentId: { in: scopedStudentIds } },
            select: {
              runId: true,
              studentId: true,
              classId: true,
              cohortId: true,
              sStudentId: true,
              sStudentName: true,
              sClassName: true,
              sProgramCode: true,
              status: true,
            },
          })
        : [],
      latestGradEvals.length && scopedStudentIds.length
        ? prisma.graduationEvaluationStudent.findMany({
            where: { evaluationId: { in: latestGradEvals.map((g) => g.id) }, studentId: { in: scopedStudentIds } },
            select: {
              evaluationId: true,
              studentId: true,
              classId: true,
              cohortId: true,
              sStudentId: true,
              sStudentName: true,
              sClassName: true,
              sProgramCode: true,
              finalStatus: true,
            },
          })
        : [],
      StudentTrainingProgressService.getDepartmentProgressOverview({
        scopeWhere: progressStudentWhere,
        assessment: progressAssessment,
        page: 1,
        pageSize: 1,
        progressStatus: "ALL",
      }).catch(() => null),
    ]);

    const latestWarningByStudent = new Map<string, WarningSnapshot>();
    for (const row of warningRows) {
      if (!latestWarningByStudent.has(row.studentId)) latestWarningByStudent.set(row.studentId, row);
    }
    const latestWarnings = [...latestWarningByStudent.values()];

    // Progress rows: prioritize live training progress overview, fallback to completionStudentRows, then warningRows
    const liveEvaluations = liveProgressOverview?.allEvaluations || [];
    const latestCompletionByStudent = new Map<string, (typeof completionStudentRows)[number]>();
    for (const row of completionStudentRows) {
      if (!latestCompletionByStudent.has(row.studentId)) latestCompletionByStudent.set(row.studentId, row);
    }
    const completionRows = [...latestCompletionByStudent.values()];
    const progressRows = liveProgressOverview !== null
      ? liveEvaluations.map((item) => ({
          studentId: item.id,
          sStudentId: item.studentId,
          sStudentName: item.fullName,
          sClassName: item.className,
          cohortCode: item.cohortCode,
          sProgramCode: item.programCode,
          scheduleStatus: dashboardProgressStatus(item.progressStatus),
        }))
      : completionRows;

    // Registration rows: prioritize TrainingProgressStudentResult, fallback to warningRows
    const latestCalcByStudent = new Map<string, (typeof calcStudentRows)[number]>();
    for (const row of calcStudentRows) {
      if (!latestCalcByStudent.has(row.studentId)) latestCalcByStudent.set(row.studentId, row);
    }
    const calcRows = [...latestCalcByStudent.values()].map((row) => ({
      ...row,
      registrationStatus: row.status,
    }));
    const regRows = calcRows.length > 0 ? calcRows : latestWarnings;

    const classCodes = new Set(scopedStudents.map((student) => student.sClassStudentId).filter(Boolean));
    const programCodes = new Set(scopedStudents.map((student) => student.sStudyProgramId).filter(Boolean));
    const classes = allVisibleClasses.filter((item) => classCodes.has(item.classId));
    const red = liveWarningReport.counts.high;
    const yellow = liveWarningReport.counts.medium;
    const warningsAssessed = includeAcademicWarnings && !summer && liveWarningReport.counts.evaluated > 0;

    const gpaValues = [...directGpaByStudent.values()];
    const averageGpa = gpaValues.length
      ? gpaValues.reduce((sum, value) => sum + value, 0) / gpaValues.length
      : null;
    const aggregateGpa = gpaAggregation === "average" ? averageGpa : median(gpaValues);

    const gradeDistribution = distributeAcademicBands(gpaValues);

    const byCohort = cohorts.map((cohort) => progressPoint(
      cohort.sCohortCode,
      cohort.sCohortName,
      progressRows.filter((row: any) => (row.cohortCode ? row.cohortCode === cohort.sCohortCode : row.cohortId === cohort.id)),
      "scheduleStatus",
    )).filter((item) => item.total > 0);
    const byProgram = programs.map((program) => progressPoint(
      program.sProgramCode,
      program.sProgramName,
      progressRows.filter((row: any) => row.sProgramCode === program.sProgramCode),
      "scheduleStatus",
    )).filter((item) => item.total > 0);
    const byClass = classes.map((item) => progressPoint(
      item.classId,
      item.className,
      progressRows.filter((row: any) => row.sClassName === item.className || row.sClassName === item.classId || row.classId === item.id),
      "scheduleStatus",
    )).filter((item) => item.total > 0);
    const registrationByCohort = cohorts.map((cohort) => progressPoint(
      cohort.sCohortCode,
      cohort.sCohortName,
      regRows.filter((row) => row.cohortId === cohort.id),
      "registrationStatus",
    )).filter((item) => item.total > 0);
    const registrationByProgram = programs.map((program) => progressPoint(
      program.sProgramCode,
      program.sProgramName,
      regRows.filter((row) => row.sProgramCode === program.sProgramCode),
      "registrationStatus",
    )).filter((item) => item.total > 0);
    const registrationByClass = classes.map((item) => progressPoint(
      item.classId,
      item.className,
      regRows.filter((row: any) => row.sClassName === item.className || row.sClassName === item.classId || row.classId === item.id),
      "registrationStatus",
    )).filter((item) => item.total > 0);

    const gpaByClass = classes.map((item) => {
      const values = scopedStudents
        .filter((student) => student.sClassStudentId === item.classId)
        .map((student) => directGpaByStudent.get(student.id))
        .filter((value): value is number => value !== undefined);
      const value = gpaAggregation === "average"
        ? (values.length ? values.reduce((sum, current) => sum + current, 0) / values.length : null)
        : median(values);
      return { classId: item.classId, className: item.className, value, count: values.length };
    });

    const scheduleAll = progressPoint("all", "Toàn Khoa", progressRows, "scheduleStatus");
    const registrationAll = progressPoint("all", "Toàn Khoa", regRows, "registrationStatus");

    // Graduation Forecast metrics from GraduationEvaluationStudent
    const latestGradByStudent = new Map<string, (typeof gradStudentRows)[number]>();
    for (const row of gradStudentRows) {
      if (!latestGradByStudent.has(row.studentId)) latestGradByStudent.set(row.studentId, row);
    }
    const uniqueGradStudents = [...latestGradByStudent.values()];

    // Without a chosen term the rows may come from several terms: each is judged by its own run's term.
    const gradRunById = new Map(latestGradEvals.map((run) => [run.id, run]));
    const cohortCodes = new Map(cohorts.map((c) => [c.id, c.sCohortCode]));
    const counted = summer ? null : graduationForecastCounts(uniqueGradStudents, (row) => {
      const run = gradRunById.get(row.evaluationId);
      const term = chronologyTerms.find((item) => item.id === run?.assessmentAcademicTermId);
      return isFinalCohortTerm(cohortCodes.get(run?.cohortId || ""), chronologyYearCodes.get(term?.academicYearId || ""), term?.sTermCode);
    });
    // The card names a term only when its evaluations were narrowed to that term.
    const noForecast = graduationForecastReason(counted, summer?.reason,
      hasExplicitTermFilter && selectedTerm ? termAnchor(selectedTerm.id, chronologyTerms, chronologyYears)?.label : undefined);
    const gradForecast = noForecast ? null : counted;
    const graduationForecastRate = gradForecast
      ? { ...percentage(gradForecast.onTime, gradForecast.total), eligible: gradForecast.eligible, pendingGrade: gradForecast.pendingGrade,
        incomplete: gradForecast.incomplete, conditional: gradForecast.conditional, cannotDetermine: gradForecast.cannotDetermine }
      : unavailableMetric(noForecast!);
    // Another term's evaluation is never shown in its place; the page only offers to open it.
    // Prisma ignores an undefined condition, so this matches the evaluations of any term.
    const anyTermEvaluation = { ...gradEvalFilter, assessmentAcademicTermId: undefined };
    const otherEvaluation = counted || summer ? null : await prisma.graduationEvaluation.findFirst({
      where: anyTermEvaluation, orderBy: [{ evaluatedAt: "desc" }, { createdAt: "desc" }], select: { assessmentAcademicTermId: true } });
    const latestForecast = otherEvaluation && otherEvaluation.assessmentAcademicTermId !== selectedTerm?.id
      ? termAnchor(otherEvaluation.assessmentAcademicTermId, chronologyTerms, chronologyYears)
      : null;
    const currentYear = selectedYear || years.find((year) => year.isCurrent) || null;
    const terms = currentYear
      ? await prisma.academicTerm.findMany({ where: { academicYearId: currentYear.id, deletedAt: null }, orderBy: { sTermOrder: "asc" } })
      : [];
    const activeClassCodes = new Set(allVisibleClasses.map((item) => item.classId));
    const studentsWithoutClass = scopedStudents.filter((student) => !student.sClassStudentId || !activeClassCodes.has(student.sClassStudentId)).length;
    const selectedTermParticipants = selectedTerm && scopedStudentIds.length
      ? await prisma.studentCourseOffering.findMany({
          where: { academicTermId: selectedTerm.id, studentId: { in: scopedStudentIds } },
          distinct: ["studentId"],
          select: { studentId: true },
        })
      : [];
    const selectedTermLinks = selectedTerm ? termLinks.get(selectedTerm.id) : null;

    const sweResponse = {
      studentCount: scopedStudents.length,
      classCount: classes.length,
      currentAcademicYear: currentYear ? { id: currentYear.id, yearCode: currentYear.sYearCode } : null,
      alerts: [{ code: "STUDENT_WITHOUT_ACTIVE_CLASS", count: studentsWithoutClass, severity: "warning" }],
      generatedAt: new Date().toISOString(),
      filter: {
        ...(currentYear ? { academicYear: currentYear.sYearCode } : {}),
        ...(selectedTerm ? { termCode: selectedTerm.sTermCode } : {}),
        ...(selectedProgram ? { programCode: selectedProgram.sProgramCode } : {}),
        ...(filters.classId ? { classId: filters.classId } : {}),
        ...(filters.warningLevel ? { warningLevel: filters.warningLevel } : {}),
        ...(filters.supportStatus ? { supportStatus: filters.supportStatus } : {}),
        gpaScope,
        gpaAggregation,
      },
      metrics: {
        studentCount: availableMetric(scopedStudents.length),
        classCount: availableMetric(classes.length),
        averageGpa: aggregateGpa === null ? unavailableMetric() : availableMetric(aggregateGpa, gpaValues.length, gpaValues.length),
        completionRate: percentage(scheduleAll.pass, scheduleAll.total),
        registrationRate: percentage(registrationAll.pass, registrationAll.total),
        warningStudents: !includeAcademicWarnings
          ? unavailableMetric()
          : summer
            ? unavailableMetric(summer.reason)
            : warningStudentsMetric({ red, yellow, evaluated: liveWarningReport.counts.evaluated, scoped: scopedStudents.length }),
        graduationForecastRate,
        averageConductScore: conductValues.length
          ? availableMetric(conductValues.reduce((sum, score) => sum + score, 0) / conductValues.length, conductValues.length, scopedStudents.length)
          : unavailableMetric(),
      },
      gradeDistribution,
      gpaTrend,
      cohortProgress: [scheduleAll, ...byCohort],
      programProgress: [scheduleAll, ...byProgram],
      classProgress: [scheduleAll, ...byClass],
      conductByClass: classes.map((item) => {
        const values = approvedConduct.filter((row) => row.sClassStudentId === item.classId).map((row) => row.score);
        return { classId: item.classId, className: item.className, median: median(values), count: values.length };
      }),
      conductDistribution: conductGroups,
      gpaByClass,
      registrationProgress: [registrationAll, ...registrationByCohort],
      programRegistrationProgress: [registrationAll, ...registrationByProgram],
      classRegistrationProgress: [registrationAll, ...registrationByClass],
      graduationForecast: gradForecast,
      academicWarnings: includeAcademicWarnings && !summer ? {
        items: liveWarningReport.items.map((row) => ({
          studentId: row.studentId,
          studentCode: row.studentCode,
          studentName: row.studentName,
          className: row.classCode,
          programCode: row.programCode,
          termGpa: row.termGpa4,
          cumulativeGpa: row.cumulativeGpa4,
          registrationStatus: "unassessed",
          scheduleStatus: "unassessed",
          severity: row.severity,
          reasonCount: row.reasonCount,
        })),
        total: liveWarningReport.total,
        page,
        pageSize,
      } : null,
      dataContext: {
        gpa: {
          mode: gpaScope === "term" ? "term_summary" : "latest_cumulative_summary",
          academicTermId: gpaScope === "term" ? selectedTerm?.id || null : null,
          periodLabel: gpaScope === "term" && selectedTerm
            ? `${currentYear?.sYearCode || ""} ${selectedTerm.sTermCode}`.trim()
            : "Tích lũy mới nhất theo từng sinh viên",
          aggregation: gpaAggregation,
          availableStudents: gpaValues.length,
        },
        warnings: !includeAcademicWarnings ? { code: "permission_required", label: "Yêu cầu academic_warning.read" }
          : summer ? { code: "summer_term", label: summer.reason, anchor: summer.anchor } : {
          ...liveWarningReport.mode,
          academicTermId: liveWarningReport.latestPeriod?.academicTermId || null,
          periodLabel: liveWarningReport.latestPeriod?.label || null,
          policy: liveWarningReport.policy,
          evaluatedStudents: liveWarningReport.counts.evaluated,
          unassessedStudents: liveWarningReport.counts.unassessed,
        },
        progress: {
          code: liveProgressOverview !== null ? "curriculum_progress_at_period" : "completion_run_evaluations",
          label: liveProgressOverview !== null
            ? progressAssessment ? "Đối chiếu yêu cầu học phần đến hết kỳ đã chọn" : "Đối chiếu yêu cầu học phần trước kỳ hiện tại"
            : "Đánh giá tiến độ chuẩn đã công bố của kỳ đã chọn",
          academicTermId: selectedTerm?.id || null,
          periodLabel: selectedTerm && selectedYear ? `${selectedTerm.sTermCode} ${selectedYear.sYearCode}` : null,
          boundary: progressAssessment ? "END_OF_TERM" : "BEFORE_TERM",
          evaluatedStudents: progressRows.length,
          reviewStudents: scheduleAll.error,
          runIds: liveProgressOverview !== null ? [] : latestCompletionRuns.map((run) => run.id),
          cutoff: liveProgressOverview !== null ? null : latestCompletionRuns[0]?.completedAt || null,
          reasonCodes: ["PROGRAM_PROGRESS_BEHIND"],
        },
        conduct: {
          academicTermId: selectedTerm?.id || null,
          periodLabel: selectedTerm ? `${currentYear?.sYearCode || ""} ${selectedTerm.sTermCode}`.trim() : null,
          approvedStudents: conductValues.length,
          pendingStudents: conductRows.filter((row) => row.statusId === "0").length,
          missingStudents: Math.max(0, scopedStudents.length - conductRows.length),
          recognizedField: "lastScore",
          isSummer: Boolean(selectedTerm?.sIsSummer),
          evaluationTermId: selectedTerm?.sIsSummer ? selectedTermLinks?.nextMainTermId || null : selectedTerm?.id || null,
          note: selectedTerm?.sIsSummer
            ? "Nội dung phát sinh trong kỳ hè được dùng khi đánh giá kỳ chính tiếp theo."
            : null,
        },
        graduationForecast: gradForecast ? {
          academicTermId: selectedTerm?.id || null,
          assessedStudents: gradForecast.total,
          onTime: gradForecast.onTime,
          behindSchedule: gradForecast.incomplete,
          pending: gradForecast.conditional,
          cannotDetermine: gradForecast.cannotDetermine,
        } : {
          academicTermId: selectedTerm?.id || null,
          reason: noForecast,
          anchor: summer?.anchor || null,
          latest: latestForecast,
        },
      },
      filterOptions: {
        academicYears: years.map((year) => ({ value: year.sYearCode, label: year.sYearCode })),
        terms: terms.map((term) => ({
          value: term.sTermCode,
          label: term.sTermName,
          isSummer: term.sIsSummer,
          previousMainTermId: termLinks.get(term.id)?.previousMainTermId || null,
          nextMainTermId: termLinks.get(term.id)?.nextMainTermId || null,
        })),
        programs: programs
          .filter((program) => programCodes.has(program.sProgramCode))
          .map((program) => ({ value: program.sProgramCode, label: program.sProgramName })),
        classes: classes.map((item) => ({ value: item.id, label: item.className })),
        warningLevels: [
          { value: "high", label: "Nguy cơ cao" },
          { value: "medium", label: "Cần chú ý" },
        ],
        supportStatuses: [
          { value: "NONE", label: "Chưa hỗ trợ" },
          { value: "OPEN", label: "Mở" },
          { value: "IN_PROGRESS", label: "Đang xử lý" },
          { value: "ESCALATED", label: "Đã chuyển cấp" },
          { value: "REOPENED", label: "Mở lại" },
          { value: "RESOLVED", label: "Đã giải quyết" },
        ],
      },
    };

    return {
      ...sweResponse,
      totalStudents: scopedStudents.length,
      totalClasses: classes.length,
      totalPrograms: new Set(scopedStudents.map((student) => student.sStudyProgramId).filter(Boolean)).size,
      currentTerm: selectedTerm
        ? {
            id: selectedTerm.id,
            termCode: selectedTerm.sTermCode,
            termName: selectedTerm.sTermName,
            academicYear: currentYear?.sYearCode || null,
            isSummer: selectedTerm.sIsSummer,
            previousMainTermId: selectedTermLinks?.previousMainTermId || null,
            nextMainTermId: selectedTermLinks?.nextMainTermId || null,
          }
        : null,
      summerContext: selectedTerm?.sIsSummer ? {
        isSummer: true,
        participantStudents: selectedTermParticipants.length,
        scopedStudents: scopedStudents.length,
        coverage: scopedStudents.length ? selectedTermParticipants.length / scopedStudents.length : 0,
        previousMainTermId: selectedTermLinks?.previousMainTermId || null,
        nextMainTermId: selectedTermLinks?.nextMainTermId || null,
        classification: "descriptive",
        anchor: summer?.anchor || null,
      } : null,
      counts: {
        ...(warningsAssessed ? {
          red,
          yellow,
          green: liveWarningReport.counts.safe,
          evaluated: liveWarningReport.counts.evaluated,
          unassessed: liveWarningReport.counts.unassessed,
        } : {}),
        conductApproved: conductValues.length,
        conductPending: conductRows.filter((row) => row.statusId === "0").length,
        conductMissing: Math.max(0, scopedStudents.length - conductRows.length),
      },
      topClasses: warningsAssessed ? classes.map((item) => {
        const total = scopedStudents.filter((student) => student.sClassStudentId === item.classId).length;
        const warning = liveWarningReport.classBreakdown.find((row) => row.classCode === item.classId)?.warningStudents || 0;
        return {
          classId: item.classId,
          className: item.className,
          total,
          warning,
          rate: total ? Math.round((warning / total) * 100) : 0,
          faculty: selectedProgram?.s_faculty_code || "",
        };
      }).sort((a, b) => b.rate - a.rate).slice(0, 5) : [],
      warningByClass: warningsAssessed ? liveWarningReport.classBreakdown.map((item) => ({
        classId: item.classCode,
        className: item.className,
        red: item.high,
        yellow: item.medium,
      })) : [],
      semesterTrend: [],
      updatedAt: sweResponse.generatedAt,
    };
  }
}
