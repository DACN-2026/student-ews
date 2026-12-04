import { academicExplanation } from "./academic-explanation";
import { decimal } from "./format-number";

export type ProfileWarningReason = {
  id?: string; reasonCode: string; severity: string; title: string | null;
  sourceType?: string | null; details: Record<string, unknown>;
};
export type ProfileWarningScan = {
  id: string; academicTermId?: string | null; termCode: string | null; academicYear: string | null;
  businessStatus: string; reasonCount: number; termGpa4: number | null; createdAt: string;
  runMode?: string; isSummer?: boolean;
};
export const WARNING_STATE_LABELS: Record<string, string> = {
  HIGH_RISK: "Nguy cơ cao", VERIFY_REQUIRED: "Cần xác minh", MONITORING: "Cần chú ý",
  INSUFFICIENT_DATA: "Chưa đủ dữ liệu", NORMAL: "Chưa ghi nhận nguy cơ", PARTIAL_NO_RISK: "Chưa ghi nhận nguy cơ",
  NOT_APPLICABLE: "Không thuộc phạm vi đánh giá kỳ này",
};
export const studentWarningEndpoint = (studentId: string) => `/api/v1/academic-warnings/students/${encodeURIComponent(studentId)}`;
export function warningRuleResults(value: unknown): Array<Record<string, unknown>> {
  const rules = Array.isArray(value) ? value : value && typeof value === "object" && "rules" in value ? value.rules : [];
  return Array.isArray(rules) ? rules.filter((rule): rule is Record<string, unknown> => Boolean(rule && typeof rule === "object") && rule.ruleCode !== "ACADEMIC_STUDY_DURATION_REVIEW") : [];
}

export function warningPendingProgressCourses(value: unknown) {
  const rule = warningRuleResults(value).find(item => item.ruleCode === "TRAINING_PROGRESS_CREDIT_DEFICIT");
  if (!Array.isArray(rule?.pendingProgressCourses)) return [];
  return rule.pendingProgressCourses.filter((course): course is { courseCode: string; courseName: string; credits: number; context: "IMPROVEMENT" | "RETAKE" | "AWAITING_RESULT" } =>
    Boolean(course && typeof course === "object" && typeof course.courseCode === "string" && typeof course.courseName === "string"
      && typeof course.credits === "number" && Number.isFinite(course.credits) && course.credits >= 0
      && ["IMPROVEMENT", "RETAKE", "AWAITING_RESULT"].includes(course.context)));
}
export function isMainConductTerm(record: { termCode: string | null; isSummer: boolean }) {
  return !record.isSummer && !/^HK0?3$/i.test(String(record.termCode || "").trim());
}
export function warningPendingDebtCourses(value: unknown) {
  const rule = warningRuleResults(value).find(rule => rule.ruleCode === "QD600_ACCUMULATED_DEBT_CREDITS");
  if (!Array.isArray(rule?.pendingDebtCourses)) return [];
  return rule.pendingDebtCourses.flatMap(course => {
    if (!course || typeof course !== "object" || typeof course.courseCode !== "string" || typeof course.courseName !== "string"
      || typeof course.credits !== "number" || !Number.isFinite(course.credits) || course.credits < 0
      || !["PASSED", "FAILED", "NONE"].includes(course.previousOutcome)) return [];
    return [{ courseCode: course.courseCode as string, courseName: course.courseName as string, credits: course.credits as number, previousOutcome: course.previousOutcome as "PASSED" | "FAILED" | "NONE" }];
  });
}
export function warningCurriculumReviewCourses(value: unknown) {
  const rule = warningRuleResults(value).find(rule => rule.ruleCode === "QD600_ACCUMULATED_DEBT_CREDITS");
  if (!Array.isArray(rule?.curriculumReviewCourses)) return [];
  return rule.curriculumReviewCourses.flatMap(course => {
    if (!course || typeof course !== "object" || typeof course.courseCode !== "string" || typeof course.courseName !== "string"
      || typeof course.catalogProgramCode !== "string" || typeof course.credits !== "number" || !Number.isFinite(course.credits) || course.credits < 0
      || !["passed", "failed", "pending", "unknown", "VT"].includes(course.outcome)) return [];
    return [{ courseCode: course.courseCode as string, courseName: course.courseName as string, credits: course.credits as number,
      catalogProgramCode: course.catalogProgramCode as string, outcome: course.outcome as string,
      academicYear: typeof course.academicYear === "string" ? course.academicYear : "",
      termCode: typeof course.termCode === "string" ? course.termCode : "" }];
  });
}
export function warningRuleCode(reason: ProfileWarningReason) {
  return String(reason.details.ruleCode || reason.reasonCode);
}
export function numericWarningValue(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string" || typeof value === "string" && value.trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
export function visibleWarningReasons(reasons: ProfileWarningReason[]) {
  const breachedRatios = new Set(reasons
    .filter(reason => warningRuleCode(reason) === "QD600_FAILED_CREDIT_RATIO"
      && (reason.details.sourceType || reason.sourceType) === "REGULATORY"
      && reason.details.evaluationStatus === "EVALUATED"
      && reason.details.isThresholdBreached === true)
    .map(reason => numericWarningValue(reason.details.observedValue))
    .filter(value => value !== null));
  // Show the stronger threshold once for the same measurement; retain independent signals such as VT.
  return reasons.filter(reason => {
    const code = warningRuleCode(reason);
    if (code === "ACADEMIC_STUDY_DURATION_REVIEW") return false;
    const observed = numericWarningValue(reason.details.observedValue);
    return code !== "EARLY_FAILED_CREDIT_RATIO" || observed === null || !breachedRatios.has(observed);
  });
}
const SEQUENCE_RULE = "ACADEMIC_WARNING_SEQUENCE_REVIEW";
/** A saved sequence explanation opens with its count: "Chuỗi cảnh báo: 2 lần theo quyết định + 1 dự kiến (…)." */
function sequenceSentence(reason: ProfileWarningReason) {
  if (warningRuleCode(reason) !== SEQUENCE_RULE) return null;
  return /^Chuỗi cảnh báo: [^.]*\./.exec(String(reason.details.explanation || ""))?.[0] ?? null;
}
/** Decided and expected warnings stay apart: the saved level adds a system result to the School's decisions. */
export function warningSequenceMetric(reason: ProfileWarningReason) {
  const match = /: (\d+) lần theo quyết định([^.]*)/.exec(sequenceSentence(reason) || "");
  if (!match) return null;
  const decided = Number(match[1]) ? `${match[1]} theo quyết định` : "";
  if (!match[2].includes("1 dự kiến")) return decided || null;
  return match[2].includes("chưa cộng dồn")
    ? [decided, "1 dự kiến chưa cộng dồn"].filter(Boolean).join("; ")
    : [decided, "1 dự kiến"].filter(Boolean).join(" + ");
}
/** Set by the API when the saved reason used a dismissal threshold the rule has since moved. */
export function warningOutdatedThresholdNote(reason: ProfileWarningReason) {
  const saved = numericWarningValue(reason.details.thresholdValue);
  if (saved === null || numericWarningValue(reason.details.currentThresholdValue) === null) return null;
  return `Kết quả này được lưu theo mốc cũ (từ ${saved} kỳ liên tiếp). Cần chạy lại đánh giá cảnh báo để cập nhật.`;
}
export function warningReasonSummary(reason: ProfileWarningReason) {
  // The rest of an outdated explanation quotes the old rule.
  const outdated = warningOutdatedThresholdNote(reason) ? sequenceSentence(reason) : null;
  if (outdated) return outdated;
  const details = reason.details;
  const code = warningRuleCode(reason);
  const observed = numericWarningValue(details.observedValue);
  const missing = Array.isArray(details.missingRequiredCourses) ? details.missingRequiredCourses.length : 0;
  if (code === "EARLY_EXAM_ABSENCE" && observed !== null) {
    const credits = numericWarningValue(details.absenceCredits);
    return `Học kỳ này ghi nhận ${observed} lượt vắng thi (VT)${credits === null ? "" : `, tổng cộng ${credits} tín chỉ`}. Kết quả đạt hoặc không đạt được giữ theo ghi nhận của Trường. Cần kiểm tra từng học phần để hướng dẫn thi bổ sung hoặc học lại theo quy định.`;
  }
  if (code.includes("PROGRESS") && observed === 0 && missing > 0) {
    return `Đã đủ tổng tín chỉ theo lộ trình, nhưng còn ${missing} học phần bắt buộc của các học kỳ đã qua chưa hoàn thành (${numericWarningValue(details.missingRequiredCredits) ?? "—"} TC).`;
  }
  return typeof details.explanation === "string" ? academicExplanation(details.explanation) : "Xem số liệu và bảng điểm của tiêu chí này để xác nhận nguyên nhân.";
}
export function warningThresholdLabel(reason: ProfileWarningReason) {
  const code = warningRuleCode(reason);
  if (code === "EARLY_EXAM_ABSENCE") return "Có lượt vắng thi trong kỳ";
  if (code === "EARLY_MISSING_TERM_DATA" || code === "ACADEMIC_REPRIEVE_FOLLOWUP") return "Cần đối chiếu hồ sơ";
  const value = numericWarningValue(reason.details.currentThresholdValue) ?? numericWarningValue(reason.details.thresholdValue);
  if (value == null) return "Chưa có ngưỡng";
  if (code === "EARLY_NO_REGISTRATION") return "Chưa ghi nhận đăng ký";
  if (code.includes("NO_REGISTRATION_CONSECUTIVE") || code === "ACADEMIC_WARNING_SEQUENCE_REVIEW") return `từ ${value} kỳ liên tiếp`;
  if (code.includes("CREDIT_RATIO")) return `${code.startsWith("EARLY_") ? "từ" : ">"} ${Math.round(value * 100)}%`;
  if (code.includes("DROP")) return `giảm từ ${String(value).replace(".", ",")}${code.includes("CONDUCT") ? " điểm" : " GPA"}`;
  if (code.includes("CONDUCT")) return `< ${value} điểm`;
  if (code.includes("REPEATED")) return `từ ${value} lần`;
  const margin = numericWarningValue(reason.details.margin);
  // An early-warning band sits above the regulation threshold, so the measured value is not below it.
  if (code.includes("GPA") && code.includes("NEAR_THRESHOLD") && margin !== null) return `từ ${decimal(value)} đến dưới ${decimal(value + margin)}`;
  if (code.includes("GPA")) return `< ${decimal(value)}`;
  if (code.includes("PROGRESS") || code === "ACCUMULATED_DEBT_CREDIT_RISK") return `từ ${value} tín chỉ`;
  return `> ${value} tín chỉ`;
}

const TERM_GPA_LEVEL_CODES = new Set(["QD600_TERM_GPA", "QD600_TERM_GPA_FIRST_TERM", "EARLY_LOW_TERM_GPA"]);
export type TermGpaWarningGroup = {
  reasons: ProfileWarningReason[];
  observedValue: number | null;
  regulatoryThreshold: number | null;
  earlyThreshold: number | null;
  regulatoryBreached: boolean;
  regulatoryReason: ProfileWarningReason | null;
  earlyReason: ProfileWarningReason | null;
};

export function termGpaWarningGroup(reasons: ProfileWarningReason[], storedRules: unknown): TermGpaWarningGroup | null {
  const grouped = reasons.filter(reason => TERM_GPA_LEVEL_CODES.has(warningRuleCode(reason)));
  if (!grouped.length) return null;
  const values = new Set(grouped.map(reason => numericWarningValue(reason.details.observedValue)).filter(value => value !== null));
  // Conflicting recorded measurements must remain visible for verification.
  if (values.size > 1) return null;
  const rules = warningRuleResults(storedRules);
  const ruleReason = (codes: string[]) => {
    const reason = grouped.find(reason => codes.includes(warningRuleCode(reason)));
    if (reason) return reason;
    const rule = rules.find(rule => codes.includes(String(rule.ruleCode)));
    return rule ? { reasonCode: String(rule.ruleCode), severity: "medium", title: null, details: rule } : null;
  };
  const regulatoryReason = ruleReason(["QD600_TERM_GPA", "QD600_TERM_GPA_FIRST_TERM"]);
  const earlyReason = ruleReason(["EARLY_LOW_TERM_GPA"]);
  return {
    reasons: grouped,
    observedValue: values.values().next().value ?? null,
    regulatoryThreshold: numericWarningValue(regulatoryReason?.details.thresholdValue),
    earlyThreshold: numericWarningValue(earlyReason?.details.thresholdValue),
    regulatoryBreached: regulatoryReason?.details.evaluationStatus !== "NOT_EVALUATED" && regulatoryReason?.details.isThresholdBreached === true,
    regulatoryReason,
    earlyReason,
  };
}
export function warningRegulatoryAssessment(value: unknown) {
  const rules = warningRuleResults(value).filter(rule => rule.sourceType === "REGULATORY");
  if (rules.some(rule => rule.evaluationStatus === "EVALUATED" && rule.isThresholdBreached === true)) return "Chạm ngưỡng QĐ600";
  return rules.length === 4 && rules.every(rule => rule.evaluationStatus === "EVALUATED") ? "Chưa chạm ngưỡng QĐ600" : "Chưa đánh giá đủ các tiêu chí QĐ600";
}
export function warningSupportSuggestions(codes: string[]) {
  const suggestions = new Set<string>();
  for (const code of codes) {
    if (code === "EARLY_EXAM_ABSENCE") suggestions.add("Rà soát các học phần sinh viên vắng thi (VT), đối chiếu kết quả đạt hoặc không đạt do Trường ghi nhận và hướng dẫn thi bổ sung hoặc học lại theo quy định.");
    if (code.includes("NO_REGISTRATION") || code === "EARLY_MISSING_TERM_DATA") suggestions.add("Liên hệ sinh viên, đối chiếu đăng ký đúng chương trình và dữ liệu nguồn. Nếu cần nghỉ học, phối hợp hoàn tất thủ tục và xác minh quyết định có hiệu lực trong kỳ; không chờ thêm một kỳ mới xử lý.");
    if (code.startsWith("ACADEMIC_") && code !== "ACADEMIC_STUDY_DURATION_REVIEW") suggestions.add("Phối hợp đơn vị phụ trách rà soát quyết định cảnh báo và cứu xét; thống nhất phương án hỗ trợ và lịch theo dõi với sinh viên.");
    if (code.includes("GPA")) suggestions.add("Trao đổi nguyên nhân kết quả học tập thấp hoặc suy giảm; thống nhất kế hoạch học và theo dõi kết quả môn tiếp theo.");
    if (code.includes("CREDIT_RATIO") || code.includes("REPEATED")) suggestions.add("Rà soát các môn không đạt, ưu tiên môn tiên quyết và lập kế hoạch học lại với CVHT.");
    if (code.includes("DEBT") || code.includes("PROGRESS")) suggestions.add("Đối chiếu học phần bắt buộc còn thiếu và khả năng mở lớp; lập lộ trình đăng ký phù hợp để giải quyết nợ, tránh chậm tiến độ thêm.");
    if (code.includes("CONDUCT")) suggestions.add("Trao đổi về khó khăn trong học tập, sinh hoạt và rèn luyện; xác nhận điểm đã công nhận và nhu cầu hỗ trợ của sinh viên.");
  }
  return [...suggestions];
}
// A rerun is not an additional semester of warning. Show one official result per term in academic order.
export function warningSemesterHistory(scans: ProfileWarningScan[]) {
  const byTerm = new Map<string, ProfileWarningScan>();
  for (const scan of scans) {
    if (scan.isSummer || scan.runMode && scan.runMode !== "OFFICIAL") continue;
    const key = scan.academicTermId || `${scan.academicYear}:${scan.termCode}`;
    const existing = byTerm.get(key);
    if (!existing || Date.parse(scan.createdAt) > Date.parse(existing.createdAt)) byTerm.set(key, scan);
  }
  return [...byTerm.values()].sort((a, b) => String(b.academicYear).localeCompare(String(a.academicYear))
    || Number(String(b.termCode).replace(/\D/g, "")) - Number(String(a.termCode).replace(/\D/g, "")));
}
