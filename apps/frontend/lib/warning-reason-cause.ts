import { decimal } from "./format-number";
import { numericWarningValue, warningRuleCode, warningSequenceMetric, warningThresholdLabel, type ProfileWarningReason } from "./student-warning-view";
import { shortTerm } from "./term-choice";
import type { TermSummary } from "./term-transcript";

const sum = (courses: Array<{ credits: number }>) => courses.reduce((total, course) => total + course.credits, 0);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "Lý do": the figure of a reason and the level it is measured against. Null keeps the saved sentence. */
export function warningReasonStatement(reason: ProfileWarningReason, termLabel: string): string | null {
  const code = warningRuleCode(reason);
  const { details } = reason;
  const observed = numericWarningValue(details.observedValue);
  const inTerm = termLabel ? ` trong ${termLabel}` : "";
  if (code === "ACADEMIC_WARNING_SEQUENCE_REVIEW") {
    const counted = warningSequenceMetric(reason);
    const limit = numericWarningValue(details.currentThresholdValue) ?? numericWarningValue(details.thresholdValue);
    return counted && limit !== null ? `Cảnh báo liên tiếp: ${counted}. Từ ${limit} kỳ liên tiếp thuộc diện xét thôi học (chưa phải quyết định thôi học).` : null;
  }
  if (observed === null) return null;
  if (code === "EARLY_EXAM_ABSENCE") {
    const credits = numericWarningValue(details.absenceCredits);
    const courses = Array.isArray(details.absenceCourses) ? details.absenceCourses as Array<{ isPass?: boolean | null }> : [];
    const failed = courses.filter((course) => course.isPass === false).length;
    return `Vắng thi ${observed} học phần${credits === null ? "" : ` (${credits} tín chỉ)`}${inTerm}${failed ? `, trong đó ${failed} học phần không đạt` : ""}.`;
  }
  if (numericWarningValue(details.currentThresholdValue) === null && numericWarningValue(details.thresholdValue) === null) return null;
  const level = warningThresholdLabel(reason).replace(/^> /, "trên ").replace(/^< /, "dưới ");
  const kind = code.startsWith("QD600_") ? "Mức cảnh báo" : "Mức theo dõi";
  if (code.includes("GPA") && code.includes("DROP")) {
    return `GPA ${code.includes("CUMULATIVE") ? "tích lũy" : "học kỳ"} giảm ${decimal(observed)} so với kỳ trước. ${kind}: ${level.replace(/ GPA$/, "")}.`;
  }
  if (code.includes("DEBT")) return `Đang nợ ${observed} tín chỉ. ${kind}: ${level}.`;
  if (code.includes("CREDIT_RATIO")) return `Không đạt ${Math.round(observed * 100)}% số tín chỉ đăng ký${inTerm}. ${kind}: ${level}.`;
  if (code.includes("NEAR_THRESHOLD") && code.includes("GPA")) return `GPA tích lũy là ${decimal(observed)}, đang sát mức cảnh báo (${level}).`;
  if (code.includes("CUMULATIVE_GPA")) return `GPA tích lũy là ${decimal(observed)}. ${kind}: ${level}.`;
  if (code.includes("TERM_GPA")) return `GPA học kỳ${termLabel ? ` ${termLabel}` : ""} là ${decimal(observed)}. ${kind}: ${level}.`;
  // Enough credits overall with required courses left over is told by the saved sentence.
  if (code.includes("PROGRESS") && observed > 0) return `Thiếu ${observed} tín chỉ so với lộ trình. ${kind}: ${level}.`;
  return null;
}

/** "Nguyên nhân" of a figure drawn from one term: which of its courses did it. */
export function termCoursesCause(term: { failedCredits: number | null; registeredCredits: number | null; courses: Array<{ credits: number; isPass?: boolean | null; letter?: string | null; score4?: number | null }> }, gpa = false) {
  const { courses } = term;
  if (!courses.length) return null;
  const failed = courses.filter((course) => course.isPass === false);
  const low = courses.filter((course) => course.isPass === true && course.score4 != null && course.score4 <= 1.5).length;
  if (failed.length) {
    const absent = failed.filter((course) => course.letter === "VT").length;
    const why = absent === failed.length ? `, ${absent > 1 ? "đều " : ""}do vắng thi` : absent ? `, trong đó ${absent} môn vắng thi` : "";
    return `${failed.length} trên ${courses.length} môn của kỳ không đạt (${term.failedCredits ?? sum(failed)}/${term.registeredCredits ?? sum(courses)} tín chỉ)${why}${gpa && low ? `; thêm ${low} môn chỉ đạt điểm D hoặc D+` : ""}.`;
  }
  return low && courses.every((course) => course.isPass === true) ? `Không rớt môn nào, nhưng ${low} trên ${courses.length} môn chỉ đạt điểm D hoặc D+.` : null;
}

export function debtCause({ mandatory, elective, courses }: { mandatory: number | null; elective: number | null; courses: Array<{ credits: number }> }) {
  if (mandatory === null) return null;
  const parts = [
    // The courses are counted only when the list adds up to the figure.
    mandatory > 0 && (courses.length && sum(courses) === mandatory ? `${courses.length} môn bắt buộc chưa qua (${mandatory} tín chỉ)` : `${mandatory} tín chỉ môn bắt buộc chưa qua`),
    !!elective && `còn thiếu ${elective} tín chỉ môn tự chọn`,
  ].filter(Boolean);
  return parts.length ? `${capital(parts.join(" và "))}.` : null;
}

/** The terms behind a cumulative figure: one programme, oldest first, none after the term assessed. */
export function gpaHistory(terms: TermSummary[], assessed: { academicYear: string; termCode: string; programCode: string | null }) {
  const key = (row: { academicYear?: string | null; termCode?: string | null }) => `${row.academicYear}|${row.termCode}`;
  return terms
    .filter((row) => (!row.programCode || !assessed.programCode || row.programCode === assessed.programCode) && (row.gpa4 != null || row.cumulativeGpa4 != null) && key(row) <= key(assessed))
    .sort((a, b) => key(a).localeCompare(key(b)));
}

export function cumulativeCause(rows: TermSummary[]) {
  const last = rows.at(-1);
  const before = rows.slice(0, -1).reverse().find((row) => row.cumulativeGpa4 != null);
  if (!last || !before || last.cumulativeGpa4 == null || last.cumulativeGpa4 >= before.cumulativeGpa4!) return null;
  return `Sau ${shortTerm(last.termCode, last.academicYear)}${last.gpa4 == null ? "" : ` (GPA kỳ ${decimal(last.gpa4)})`}, GPA tích lũy giảm từ ${decimal(before.cumulativeGpa4!)} xuống ${decimal(last.cumulativeGpa4)}.`;
}

export function termDropCause(rows: TermSummary[]) {
  const last = rows.at(-1);
  const before = rows.slice(0, -1).reverse().find((row) => row.gpa4 != null);
  if (!last || !before || last.gpa4 == null) return null;
  return `GPA học kỳ từ ${decimal(before.gpa4!)} (${shortTerm(before.termCode, before.academicYear)}) xuống ${decimal(last.gpa4)}.`;
}

/** What the system found broken in the term it counts as an expected warning. */
export function provisionalCauses(reasons: ProfileWarningReason[]) {
  return reasons.flatMap((reason) => {
    const code = warningRuleCode(reason);
    const value = numericWarningValue(reason.details.observedValue);
    if ((reason.details.sourceType || reason.sourceType) !== "REGULATORY" || reason.details.isThresholdBreached !== true || value === null || code.includes("NEAR_THRESHOLD")) return [];
    if (code.includes("DEBT")) return [`nợ ${value} tín chỉ`];
    if (code.includes("CREDIT_RATIO")) return [`không đạt ${Math.round(value * 100)}% số tín chỉ đăng ký`];
    if (code.includes("CUMULATIVE_GPA")) return [`GPA tích lũy ${decimal(value)}`];
    return code.includes("TERM_GPA") ? [`GPA học kỳ ${decimal(value)}`] : [];
  }).join(", ");
}
