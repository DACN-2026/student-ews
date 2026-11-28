/** What the saved reasons of one graduation result say is still in the way, in a few words. */
export type SavedReason = { code: string; result?: string; courseCode?: string; courseName?: string; semesterNo?: number | null; isMandatory?: boolean };
export type BlockerInput = { reasons?: SavedReason[] | null; missingElectiveCredits?: number | string | null; pendingResultCourses?: number | string | null };

const COURSE_CODES = ["MISSING_REQUIRED_COURSE", "OVERDUE_MANDATORY_COURSE", "FAILED_COURSE", "PENDING_REQUIRED_COURSE"];
const ELECTIVE_CODES = ["MISSING_ELECTIVE_CREDITS", "PENDING_ELECTIVE_CREDITS", "ELECTIVE_CREDITS"];
const CREDIT_TOTALS = ["TOTAL_CREDITS", "COMPULSORY_CREDITS"];
const FAILED: Record<string, string> = {
  CUMULATIVE_GPA: "GPA tích lũy chưa đạt",
  PHYSICAL_EDUCATION: "chưa đạt Giáo dục thể chất",
  NATIONAL_DEFENSE: "chưa đạt GDQP-AN",
  FOREIGN_LANGUAGE: "chưa đạt ngoại ngữ",
  DISCIPLINE: "vướng kỷ luật",
  LEGAL: "vướng điều kiện pháp lý",
};
const AWAITED: Record<string, string> = {
  PHYSICAL_EDUCATION: "Giáo dục thể chất",
  NATIONAL_DEFENSE: "GDQP-AN",
  FOREIGN_LANGUAGE: "ngoại ngữ",
  DISCIPLINE: "điều kiện",
  LEGAL: "điều kiện",
};

export function graduationBlockers(input: BlockerInput): { blocking: string[]; pending: string[] } {
  const reasons = Array.isArray(input.reasons) ? input.reasons : [];
  const waiting = new Set(reasons.filter(reason => reason.code === "PENDING_REQUIRED_COURSE").map(reason => reason.courseCode));
  const courses = new Map<string, SavedReason>();
  for (const reason of reasons) {
    const open = reason.code === "MISSING_REQUIRED_COURSE" || reason.code === "OVERDUE_MANDATORY_COURSE"
      || (reason.code === "FAILED_COURSE" && reason.isMandatory === true);
    if (open && reason.courseCode && !waiting.has(reason.courseCode)) courses.set(reason.courseCode, reason);
  }
  const blocking = [...courses.values()]
    .sort((left, right) => (left.semesterNo || 99) - (right.semesterNo || 99) || (left.courseName ?? "").localeCompare(right.courseName ?? "", "vi"))
    .map(reason => reason.courseName || reason.courseCode!);

  if (reasons.some(reason => reason.code === "MISSING_ELECTIVE_CREDITS" || (reason.code === "ELECTIVE_CREDITS" && reason.result === "FAIL"))) {
    const credits = Number(input.missingElectiveCredits);
    // The saved total also holds credits whose result is still awaited, when the student has any.
    const word = Number(input.pendingResultCourses) > 0 ? "chưa tích lũy" : "thiếu";
    blocking.push(credits > 0 ? `${word} ${credits} tín chỉ tự chọn` : "thiếu tín chỉ tự chọn");
  }
  const failedRules = reasons.filter(reason => reason.result === "FAIL"
    && ![...COURSE_CODES, ...ELECTIVE_CODES, ...CREDIT_TOTALS].includes(reason.code));
  blocking.push(...new Set(failedRules.map(reason => FAILED[reason.code] ?? "điều kiện khác chưa đạt")));
  // The credit totals only repeat what the lines above explain.
  if (!blocking.length && reasons.some(reason => CREDIT_TOTALS.includes(reason.code) && reason.result === "FAIL")) {
    blocking.push("chưa đủ tín chỉ tích lũy");
  }

  const pending: string[] = [];
  const courseCount = Number(input.pendingResultCourses);
  if (courseCount > 0) pending.push(`chờ điểm ${courseCount} học phần`);
  pending.push(...new Set(reasons.filter(reason => reason.result === "PENDING" && AWAITED[reason.code])
    .map(reason => `chờ xác nhận ${AWAITED[reason.code]}`)));
  if (reasons.some(reason => reason.result === "NOT_AVAILABLE")) pending.push("cần kiểm tra điều kiện");

  return { blocking, pending };
}

/** Two items at most, what blocks first. */
export function blockerSummary(input: BlockerInput): string {
  const { blocking, pending } = graduationBlockers(input);
  const items = [...blocking, ...pending];
  if (!items.length) return "—";
  const more = items.length > 2 ? ` và ${items.length - 2} mục khác` : "";
  const text = items.slice(0, 2).join("; ") + more;
  return text.charAt(0).toLocaleUpperCase("vi") + text.slice(1);
}
