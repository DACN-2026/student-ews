import assert from "node:assert/strict";
import test from "node:test";
import { cumulativeCause, debtCause, gpaHistory, provisionalCauses, termCoursesCause, termDropCause, warningReasonStatement } from "../lib/warning-reason-cause";
import type { ProfileWarningReason } from "../lib/student-warning-view";

const reason = (code: string, details: Record<string, unknown>): ProfileWarningReason =>
  ({ reasonCode: code, severity: "high", title: "Lý do", details: { ruleCode: code, ...details } });
const TERM = "HK02 2025-2026";

test("each reason says the figure and the level it is measured against, in words", () => {
  const say = (code: string, details: Record<string, unknown>) => warningReasonStatement(reason(code, details), TERM);
  assert.equal(say("QD600_ACCUMULATED_DEBT_CREDITS", { observedValue: 36, thresholdValue: 24 }), "Đang nợ 36 tín chỉ. Mức cảnh báo: trên 24 tín chỉ.");
  assert.equal(say("ACCUMULATED_DEBT_CREDIT_RISK", { observedValue: 20, thresholdValue: 18 }), "Đang nợ 20 tín chỉ. Mức theo dõi: từ 18 tín chỉ.");
  assert.equal(say("QD600_FAILED_CREDIT_RATIO", { observedValue: 0.8, thresholdValue: 0.5 }), "Không đạt 80% số tín chỉ đăng ký trong HK02 2025-2026. Mức cảnh báo: trên 50%.");
  assert.equal(say("QD600_TERM_GPA", { observedValue: 0.2, thresholdValue: 1 }), "GPA học kỳ HK02 2025-2026 là 0,20. Mức cảnh báo: dưới 1,00.");
  assert.equal(say("QD600_CUMULATIVE_GPA_NEAR_THRESHOLD", { observedValue: 1.43, thresholdValue: 1.4, margin: 0.2 }),
    "GPA tích lũy là 1,43, đang sát mức cảnh báo (từ 1,40 đến dưới 1,60).");
  assert.equal(say("EARLY_TERM_GPA_DROP", { observedValue: 1.15, thresholdValue: 1 }), "GPA học kỳ giảm 1,15 so với kỳ trước. Mức theo dõi: giảm từ 1.");
  assert.equal(say("TRAINING_PROGRESS_CREDIT_DEFICIT", { observedValue: 40, thresholdValue: 12 }), "Thiếu 40 tín chỉ so với lộ trình. Mức theo dõi: từ 12 tín chỉ.");
  assert.equal(say("EARLY_EXAM_ABSENCE", { observedValue: 2, absenceCredits: 7, absenceCourses: [{ isPass: false }, { isPass: true }] }),
    "Vắng thi 2 học phần (7 tín chỉ) trong HK02 2025-2026, trong đó 1 học phần không đạt.");
  assert.equal(say("ACADEMIC_WARNING_SEQUENCE_REVIEW", { observedValue: 3, thresholdValue: 3, currentThresholdValue: 2, explanation: "Chuỗi cảnh báo: 2 lần theo quyết định + 1 dự kiến (hệ thống tính, chưa phải quyết định). Phần sau." }),
    "Cảnh báo liên tiếp: 2 theo quyết định + 1 dự kiến. Từ 2 kỳ liên tiếp thuộc diện xét thôi học (chưa phải quyết định thôi học).");
  // A rule with no figure keeps its own saved sentence.
  assert.equal(say("ACADEMIC_REPRIEVE_FOLLOWUP", {}), null);
  assert.equal(say("QD600_TERM_GPA", {}), null);
});

const course = (credits: number, isPass: boolean | null, letter: string | null = null, score4: number | null = null) => ({ credits, isPass, letter, score4 });

test("the cause of a term's figure is read from that term's courses", () => {
  const term = { failedCredits: 16, registeredCredits: 20, courses: [course(4, false, "VT"), course(4, false, "VT"), course(4, false, "VT"), course(4, false, "VT"), course(4, true, "D", 1)] };
  assert.equal(termCoursesCause(term), "4 trên 5 môn của kỳ không đạt (16/20 tín chỉ), đều do vắng thi.");
  assert.equal(termCoursesCause({ ...term, courses: [course(4, false, "F"), course(4, false, "VT"), course(4, true, "B", 3)], failedCredits: 8, registeredCredits: 12 }),
    "2 trên 3 môn của kỳ không đạt (8/12 tín chỉ), trong đó 1 môn vắng thi.");
  assert.equal(termCoursesCause({ failedCredits: 0, registeredCredits: 8, courses: [course(4, true, "D", 1), course(4, true, "B", 3)] }),
    "Không rớt môn nào, nhưng 1 trên 2 môn chỉ đạt điểm D hoặc D+.");
  assert.equal(termCoursesCause({ failedCredits: null, registeredCredits: null, courses: [] }), null);
  // For a GPA, courses passed with low marks pull it down too; the failed-credit ratio does not count them.
  const mixed = { failedCredits: 3, registeredCredits: 9, courses: [course(3, false, "F"), course(3, true, "D", 1), course(3, true, "B", 3)] };
  assert.equal(termCoursesCause(mixed, true), "1 trên 3 môn của kỳ không đạt (3/9 tín chỉ); thêm 1 môn chỉ đạt điểm D hoặc D+.");
  assert.equal(termCoursesCause(mixed), "1 trên 3 môn của kỳ không đạt (3/9 tín chỉ).");
});

test("the cause of debt splits it into required and elective", () => {
  assert.equal(debtCause({ mandatory: 27, elective: 9, courses: [{ credits: 20 }, { credits: 7 }] }),
    "2 môn bắt buộc chưa qua (27 tín chỉ) và còn thiếu 9 tín chỉ môn tự chọn.");
  // A list that does not add up to the figure is not counted.
  assert.equal(debtCause({ mandatory: 27, elective: 0, courses: [{ credits: 4 }] }), "27 tín chỉ môn bắt buộc chưa qua.");
  assert.equal(debtCause({ mandatory: null, elective: null, courses: [] }), null);
});

const term = (academicYear: string, termCode: string, gpa4: number | null, cumulativeGpa4: number | null) =>
  ({ academicYear, termCode, programCode: "CT", gpa4, cumulativeGpa4, gpa10: null, cumulativeGpa10: null, classificationName: null, conductScore: null });

test("a cumulative figure is shown term by term up to the term assessed", () => {
  const rows = gpaHistory([term("2025-2026", "HK02", 0.2, 1.43), term("2026-2027", "HK01", 3, 2), term("2025-2026", "HK01", 1.5, 1.7), term("2024-2025", "HK03", null, null)],
    { academicYear: "2025-2026", termCode: "HK02", programCode: "CT" });
  assert.deepEqual(rows.map((row) => `${row.termCode} ${row.academicYear}`), ["HK01 2025-2026", "HK02 2025-2026"]);
  assert.equal(cumulativeCause(rows), "Sau HK02 2025-2026 (GPA kỳ 0,20), GPA tích lũy giảm từ 1,70 xuống 1,43.");
  assert.equal(cumulativeCause([term("2025-2026", "HK02", 3, 2)]), null);
  assert.equal(termDropCause(rows), "GPA học kỳ từ 1,50 (HK01 2025-2026) xuống 0,20.");
  assert.equal(termDropCause([term("2025-2026", "HK02", 3, 2)]), null);
});

test("a term the system counts as expected names what it broke", () => {
  const breached = (code: string, value: number) => reason(code, { observedValue: value, sourceType: "REGULATORY", isThresholdBreached: true });
  assert.equal(provisionalCauses([breached("QD600_ACCUMULATED_DEBT_CREDITS", 36), breached("QD600_FAILED_CREDIT_RATIO", 0.8), breached("QD600_TERM_GPA", 0.2),
    reason("QD600_CUMULATIVE_GPA_NEAR_THRESHOLD", { observedValue: 1.43, sourceType: "EARLY_WARNING" })]),
    "nợ 36 tín chỉ, không đạt 80% số tín chỉ đăng ký, GPA học kỳ 0,20");
  assert.equal(provisionalCauses([]), "");
});
