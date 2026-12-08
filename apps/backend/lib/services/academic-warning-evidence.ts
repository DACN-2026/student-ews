import { prisma } from "@/lib/prisma";
import type { Actor } from "@/lib/auth/types";
import { ApiError } from "@/lib/utils/api-error";
import { courseOutcome, sourcePassOutcome, isConditionalCourse } from "@/lib/academic-course-rules";
import { InterventionCasesService } from "./intervention-cases";
import { StudentTrainingProgressService } from "./student-training-progress";
import { academicWarningProgressSignal } from "./academic-warning-progress";
import { loadAcademicDebt, type AcademicDebtCalculation } from "./academic-debt";
import { calculateAssessmentTermFailedCredits } from "./academic-warning-capabilities";
import { loadAcademicStandingSources } from "./academic-standing";
import { teachingSemesterSurplus } from "../semester-teaching-requirements";

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** Runs saved before issued terms were recorded are compared on the inputs they did record. */
export function comparableStandingSources(recorded: Record<string, unknown>, live: object): object {
  if ("issuedWarningTermIds" in recorded) return live;
  const comparable: Record<string, unknown> = { ...live };
  delete comparable.issuedWarningTermIds;
  return comparable;
}

/** A term's printed name is wording, not a source figure; runs saved under older wording still match. */
function withoutTermLabels(sources: object): object {
  const terms = (sources as { terms?: unknown }).terms;
  return Array.isArray(terms) ? { ...sources, terms: terms.map(term => ({ ...object(term), label: undefined })) } : sources;
}
export function sameStandingSources(recorded: Record<string, unknown>, live: object): boolean {
  return canonical(withoutTermLabels(recorded)) === canonical(withoutTermLabels(comparableStandingSources(recorded, live)));
}

export function evidenceNumber(value: unknown): number | null {
  if (value == null || (typeof value === "string" && value.trim() === "") || typeof value === "boolean" || Array.isArray(value)) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
export function compareWarningEvidence(recorded: number | null, current: number | null, complete = true) {
  if (!complete || recorded == null || current == null) return "UNAVAILABLE" as const;
  return Math.abs(recorded - current) < 0.00001 ? "MATCHED" as const : "CHANGED" as const;
}
function sameCodes(left: unknown, right: string[]) {
  return Array.isArray(left) && JSON.stringify(left.map(String).sort()) === JSON.stringify([...right].sort());
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return JSON.stringify(value.map(canonical).sort());
  if (value && typeof value === "object") return JSON.stringify(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]));
  return JSON.stringify(value) ?? "undefined";
}
export function sameDebtEvidence(recorded: Record<string, unknown>, current: Partial<AcademicDebtCalculation>) {
  return sameCodes(recorded.outstandingCourses, current.outstandingCourses || [])
    && ["electiveSelections", "replacements"].every((key) => canonical(recorded[key]) === canonical(current[key as keyof AcademicDebtCalculation]));
}

type AssessedRow = { courseCode: string; courseName: string; credits: number; semesterNo?: number; status: string; requirementType: string;
  countedScore10?: number | null; countedScore4?: number | null; countedLetterCode?: string | null; attemptCount?: number; passedAcademicYear?: string | null; passedTermCode?: string | null };
/** A curriculum course with the result that counts for it, as shown to whoever checks a warning. */
export function evidenceCourse(course: AssessedRow) {
  return { courseCode: course.courseCode, courseName: course.courseName, credits: course.credits, semesterNo: course.semesterNo, status: course.status, requirementType: course.requirementType,
    score10: course.countedScore10 ?? null, score4: course.countedScore4 ?? null, letter: course.countedLetterCode ?? null, attemptCount: course.attemptCount,
    passedAcademicYear: course.passedAcademicYear ?? null, passedTermCode: course.passedTermCode ?? null };
}

type PlannedRow = { courseCode: string; courseName: string; credits: number; requirementType: string; status?: string };
/** The courses of the elective choice that holds one of these codes; without a plan, those courses themselves. */
export function electiveChoiceCourses<T extends PlannedRow>(semester: number, programCode: string, memberCodes: string[], courses: T[]): T[] {
  // Counting every course as passed makes the teaching plan name the curriculum courses of each of its choices.
  const choice = teachingSemesterSurplus(semester, programCode, courses.map((course) => ({ ...course, status: "PASSED" })))
    ?.groups.find((group) => group.passedCourses.some((course) => memberCodes.includes(course.courseCode)));
  const codes = choice ? choice.passedCourses.map((course) => course.courseCode) : memberCodes;
  return courses.filter((course) => codes.includes(course.courseCode));
}

/** Keep the recorded warning intact; verify current sources at its assessment cutoff. */
export class AcademicWarningEvidenceService {
  static async getForCase(caseId: string, actor: Actor, expectedResultId?: string | null) {
    // Authorize the case before reading any student grades or supporting results.
    const detail = await InterventionCasesService.getDetail(caseId, actor);
    const resultId = expectedResultId || detail.currentWarning?.resultId;
    if (!resultId) throw new ApiError("Chưa có kết quả cảnh báo.", "NOT_FOUND", 404);
    const result = await prisma.academicWarningStudentResult.findUnique({ where: { id: resultId } });
    if (!result || result.studentId !== detail.case.student.id) throw new ApiError("Không tìm thấy kết quả cảnh báo của hồ sơ này.", "NOT_FOUND", 404);
    const run = await prisma.academicWarningRun.findUniqueOrThrow({ where: { id: result.runId } });
    const term = await prisma.academicTerm.findUniqueOrThrow({ where: { id: run.assessmentAcademicTermId } });
    const year = await prisma.academicYear.findUniqueOrThrow({ where: { id: term.academicYearId } });
    const snapshot = object(run.sourceSnapshot);
    const studentSnapshot = Array.isArray(snapshot.students) ? object(snapshot.students.find((student) => object(student).id === result.studentId)) : {};
    const capability = object(studentSnapshot.qd600CapabilityData);
    const recordedProgress = object(capability.trainingProgress);
    const recordedDebt = object(capability.accumulatedDebtCreditCalculation);
    const recordedFailed = object(capability.failedCreditCalculation);
    const context = { academicYear: year.sYearCode, termCode: term.sTermCode, termOrder: term.sTermOrder, programCode: result.sProgramCode || undefined, cohortId: run.cohortId };
    const reads = await Promise.allSettled([
      StudentTrainingProgressService.getStudentTrainingProgress(result.studentId, null, context),
      loadAcademicDebt([result.studentId], run.trainingProgramId, term.id),
      prisma.studentTermSummary.findFirst({ where: { studentId: result.studentId, academicTermId: term.id, sProgramCode: result.sProgramCode || "" } }),
      prisma.studentCourseOffering.findMany({ where: { studentId: result.studentId, academicTermId: term.id, sProgramCode: result.sProgramCode || "" }, orderBy: { sCurriculumId: "asc" } }),
    ] as const);
    const progress = reads[0].status === "fulfilled" ? reads[0].value : null;
    const debt = reads[1].status === "fulfilled" ? reads[1].value.get(result.studentId) ?? null : null;
    const summary = reads[2].status === "fulfilled" ? reads[2].value : null;
    const offerings = reads[3].status === "fulfilled" ? reads[3].value : [];
    const unavailableSources = reads.flatMap((read, index) => read.status === "rejected" ? [["Tiến độ học tập", "Nợ tín chỉ", "GPA học kỳ", "Bảng điểm học kỳ"][index]] : []);
    const grades = offerings.length ? await prisma.studentCourseGrade.findMany({ where: { offeringId: { in: offerings.map((offering) => offering.id) } } }) : [];
    const gradesById = new Map(grades.map((grade) => [grade.offeringId, grade]));
    const failed = calculateAssessmentTermFailedCredits(term.id, offerings.map((offering) => {
      const grade = gradesById.get(offering.id);
      return { offeringId: offering.id, academicTermId: term.id, credits: offering.sCredits, courseCode: offering.sCurriculumId, courseName: offering.sCourseName,
        scoreStatus: grade?.scoreStatus ?? null, hasFinalGrade: grade?.scoreStatus === "graded", isPass: grade?.specialCode?.trim().toUpperCase() === "VT" ? sourcePassOutcome(grade.sourcePayload) : grade?.isPass ?? null, specialCode: grade?.specialCode, letterCode: grade?.letterCode, notScore: grade?.notScore ?? null };
    }));
    const progressSignal = progress ? academicWarningProgressSignal(progress, run.trainingProgramId) : null;
    const sameProgram = progress?.curriculum.programCode === result.sProgramCode;
    const checks: Array<{ key: string; label: string; status: "MATCHED" | "CHANGED" | "UNAVAILABLE"; recorded: number | null; current: number | null }> = [];
    const reasons = await prisma.academicWarningReason.findMany({ where: { studentResultId: result.id } });
    const ruleCodes = reasons.map((reason) => String(object(reason.details).ruleCode || reason.reasonCode));
    const addCheck = (key: string, label: string, recorded: unknown, current: unknown, complete = true, sameDetails = true) => {
      const storedValue = evidenceNumber(recorded), currentValue = evidenceNumber(current);
      const numericStatus = compareWarningEvidence(storedValue, currentValue, complete);
      checks.push({ key, label, recorded: storedValue, current: currentValue, status: numericStatus === "MATCHED" && !sameDetails ? "CHANGED" : numericStatus });
    };
    if (ruleCodes.some((code) => code.includes("TERM_GPA"))) addCheck("termGpa", "GPA học kỳ (hệ 4)", result.termGpa4, summary?.gpa4);
    if (ruleCodes.some((code) => code.includes("CUMULATIVE_GPA"))) addCheck("cumulativeGpa", "GPA tích lũy (hệ 4)", result.cumulativeGpa4, summary?.cumulativeGpa4);
    if (ruleCodes.some((code) => code.includes("FAILED_CREDIT_RATIO"))) addCheck("failedRatio", "Tỷ lệ tín chỉ không đạt", recordedFailed.failedCreditRatio, failed.failedCreditRatio, recordedFailed.dataStatus === "COMPLETE" && failed.dataStatus === "COMPLETE",
      evidenceNumber(recordedFailed.registeredCredits) === failed.registeredCredits && evidenceNumber(recordedFailed.failedCredits) === failed.failedCredits);
    if (ruleCodes.some((code) => code.includes("ACCUMULATED_DEBT"))) addCheck("debt", "Nợ tín chỉ còn lại", recordedDebt.accumulatedDebtCredits, debt?.accumulatedDebtCredits,
      recordedDebt.dataStatus === "COMPLETE" && debt?.dataStatus === "COMPLETE", sameDebtEvidence(recordedDebt, debt || {}));
    if (ruleCodes.some((code) => code.includes("PROGRESS"))) {
      const recordedMissing = Array.isArray(recordedProgress.missingRequiredCourses) ? recordedProgress.missingRequiredCourses.map((course) => String(object(course).courseCode)) : null;
      addCheck("progress", "Thiếu so với lộ trình học kỳ", recordedProgress.creditDeficit, progressSignal?.creditDeficit, recordedProgress.dataStatus === "COMPLETE" && sameProgram && progressSignal?.dataStatus === "COMPLETE",
        evidenceNumber(recordedProgress.expectedCreditsToDate) === progressSignal?.expectedCreditsToDate && evidenceNumber(recordedProgress.earnedCreditsToDate) === progressSignal?.earnedCreditsToDate
        && sameCodes(recordedMissing, progressSignal?.missingRequiredCourses?.map((course) => course.courseCode) || []));
    }
    if (ruleCodes.some(code => code.includes("NO_REGISTRATION") || code === "EARLY_MISSING_TERM_DATA" || code.startsWith("ACADEMIC_"))) {
      const recorded = object(studentSnapshot.academicStandingSources);
      try {
        const live = (await loadAcademicStandingSources([result.studentId], result.sProgramCode || "", term.id, run.cohortId)).get(result.studentId);
        checks.push({ key: "standing", label: "Đăng ký, dữ liệu kỳ học và hiệu lực quyết định", recorded: null, current: null,
          status: !Object.keys(recorded).length || !live ? "UNAVAILABLE" : sameStandingSources(recorded, live) ? "MATCHED" : "CHANGED" });
      } catch {
        checks.push({ key: "standing", label: "Đăng ký, dữ liệu kỳ học và hiệu lực quyết định", recorded: null, current: null, status: "UNAVAILABLE" });
        unavailableSources.push("Đăng ký và quyết định học vụ");
      }
    }
    // Each elective choice still owed is shown course by course, with the results at the same cutoff.
    const electiveSelections = Array.isArray(recordedDebt.electiveSelections) ? (recordedDebt.electiveSelections as NonNullable<AcademicDebtCalculation["electiveSelections"]>).map((selection) => {
      const planned = (sameProgram && progress?.semesters.find((semester) => semester.semesterNo === selection.semesterNo)?.courses.filter((course) => !course.isConditional)) || [];
      const choice = electiveChoiceCourses(selection.semesterNo, result.sProgramCode || "", selection.failedCourseCodes, planned);
      return { ...selection, choiceCourses: choice.length ? choice.map(evidenceCourse) : undefined };
    }) : undefined;
    return {
      context: { resultId: result.id, academicYear: year.sYearCode, termCode: term.sTermCode, programCode: result.sProgramCode, capturedAt: run.sourceCapturedAt?.toISOString() ?? result.createdAt.toISOString(), checkedAt: new Date().toISOString() },
      checks, unavailableSources,
      courseNames: Object.fromEntries(progress?.semesters.flatMap((semester) => semester.courses.map((course) => [course.courseCode, course.courseName])) || []),
      debt: evidenceNumber(recordedDebt.accumulatedDebtCredits) == null ? null : { ...recordedDebt as Partial<AcademicDebtCalculation>, electiveSelections },
      term: { gpa4: evidenceNumber(summary?.gpa4), cumulativeGpa4: evidenceNumber(summary?.cumulativeGpa4), registeredCredits: failed.dataStatus === "COMPLETE" ? failed.registeredCredits : null, failedCredits: failed.dataStatus === "COMPLETE" ? failed.failedCredits : null,
        courses: offerings.filter((offering) => !isConditionalCourse(offering.sCurriculumId, offering.sCourseName)).map((offering) => {
          const grade = gradesById.get(offering.id);
          const outcome = grade ? courseOutcome({ ...grade, score10: evidenceNumber(grade.score10), score4: evidenceNumber(grade.score4) }) : "unknown";
          return { id: offering.id, courseCode: offering.sCurriculumId, courseName: offering.sCourseName, credits: offering.sCredits, score4: evidenceNumber(grade?.score4), score10: evidenceNumber(grade?.score10), letter: grade?.specialCode || grade?.letterCode || null,
            isPass: outcome === "passed" ? true : outcome === "failed" ? false : null,
            status: grade?.specialCode?.trim().toUpperCase() === "VT" ? "ABSENT" : outcome === "passed" ? "PASSED" : outcome === "failed" ? "FAILED" : outcome === "pending" ? "PENDING" : "UNKNOWN", excludedFromGpa: grade?.notComputeAverageScore ?? false };
        }) },
      progress: progress && sameProgram ? { latestSemester: progress.scheduleProgress.latestCompletedSemester, expectedCredits: progress.scheduleProgress.expectedCreditsToDate, earnedCredits: progress.scheduleProgress.earnedCreditsToDate,
        electiveMissingCredits: Math.max(0, progress.scheduleProgress.expectedElectiveCredits - progress.scheduleProgress.earnedElectiveCredits),
        missingRequiredCourses: progress.scheduleProgress.missingRequiredCourses.map(evidenceCourse),
        semesters: progress.semesters.filter((semester) => semester.semesterNo <= progress.scheduleProgress.latestCompletedSemester).map((semester) => ({ semesterNo: semester.semesterNo, plannedCredits: semester.plannedCredits ?? null, earnedCredits: semester.completedCredits,
          mandatoryCredits: semester.mandatoryCredits ?? null, electivePlannedCredits: semester.electivePlannedCredits ?? null,
          courses: semester.courses.filter((course) => !course.isConditional).map(evidenceCourse) })) } : null,
    };
  }
}
