/** Criteria deliberately outside this feature's current scope. Source conduct
 * records and the student profile remain independent of graduation forecasts. */
export function isGraduationCriterionEnabled(code: string) {
  return code !== "WHOLE_COURSE_TRAINING" && code !== "WHOLE_COURSE_TRAINING_CONFIG";
}

export function omitGraduationConduct<T extends object>(record: T) {
  return Object.fromEntries(Object.entries(record).filter(([key]) => key !== "wholeCourseTrainingScore" && key !== "trainingStatus")) as Omit<T, "wholeCourseTrainingScore" | "trainingStatus">;
}

export function graduationReasonsWithoutConduct(reasons: unknown) {
  return Array.isArray(reasons) ? reasons.filter(reason => {
    if (!reason || typeof reason !== "object") return true;
    return isGraduationCriterionEnabled(String(reason.code || "")) && !/rèn luyện|whole.course.training/i.test(String(reason.message || ""));
  }).map(reason => typeof reason?.message === "string" ? { ...reason, message: commaGpa(reason.message) } : reason) : [];
}

/** Saved sentences write "GPA 1.80 ... ngưỡng 2.00"; Vietnamese decimals take a comma. */
const commaGpa = (message: string) => message.replace(/(GPA|ngưỡng) (\d+)\.(\d+)/g, "$1 $2,$3");

/** Runs saved before settled electives were left out still ask to retake them;
 * keep only the elective failures the forecast lists today. */
export function reasonsWithoutSettledElectives(reasons: Array<Record<string, unknown>>, stillFailed: Array<{ courseCode: string }>) {
  const listed = new Set(stillFailed.map(course => course.courseCode));
  return reasons.filter(reason => reason.code !== "FAILED_COURSE" || reason.isMandatory !== false || listed.has(String(reason.courseCode)));
}

const CREDIT_KINDS: Record<string, string> = { TOTAL_CREDITS: "tích lũy", COMPULSORY_CREDITS: "bắt buộc", ELECTIVE_CREDITS: "tự chọn" };
export const creditPendingReason = (code: string, pending: number) => `Đang chờ điểm ${pending} tín chỉ ${CREDIT_KINDS[code]}.`;
export const creditShortfallReason = (code: string, missing: number) => `Còn thiếu ${missing} tín chỉ ${CREDIT_KINDS[code]} ngay cả khi đạt toàn bộ học phần đang chờ điểm.`;

/** An elective group or programme line already says what the elective condition would say again. */
export const electiveAlreadyExplained = (ruleCode: string, reasons: Array<{ code: string }>) =>
  ruleCode === "ELECTIVE_CREDITS" && reasons.some(reason => reason.code === "MISSING_ELECTIVE_CREDITS" || reason.code === "PENDING_ELECTIVE_CREDITS");

export function graduationSnapshotWithoutConduct(snapshot: Record<string, unknown>) {
  const result = { ...snapshot };
  if (Array.isArray(result.rules)) result.rules = result.rules.filter(rule => isGraduationCriterionEnabled(String(rule?.code || "")));
  if (result.readiness && typeof result.readiness === "object" && !Array.isArray(result.readiness)) {
    result.readiness = Object.fromEntries(Object.entries(result.readiness).filter(([key]) => key !== "missingWholeCourseTraining"));
  }
  return result;
}
