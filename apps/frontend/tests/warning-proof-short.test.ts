import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CaseReasons } from "../components/warnings/WarningCaseReasons";
import { DebtNotes, evidenceCause, GpaHistoryTable, WarningEvidenceDetail, WarningReasonNotes, type WarningEvidence } from "../components/warnings/WarningVerification";
import type { ProfileWarningReason } from "../lib/student-warning-view";

const course = (id: string, name: string, over: Record<string, unknown> = {}) =>
  ({ id, courseCode: id, courseName: name, credits: 3, score10: 7.5 as number | null, score4: 3 as number | null, letter: "B", status: "PASSED", excludedFromGpa: false, ...over });
const evidence: WarningEvidence = {
  context: { resultId: "r", academicYear: "2025-2026", termCode: "HK02", programCode: "CT", capturedAt: "2026-12-01T00:00:00Z", checkedAt: "2026-12-07T00:00:00Z" },
  checks: [], unavailableSources: [], courseNames: { E1: "Môn tự chọn một" },
  debt: { accumulatedDebtCredits: 6, outstandingCourses: ["M1"], electiveSelections: [{ semesterNo: 3, requiredCredits: 6, passedCredits: 3, remainingDebtCredits: 3, failedCourseCodes: ["E1"], choiceCourses: [
    { courseCode: "E1", courseName: "Môn tự chọn một", credits: 3, status: "FAILED", letter: "F", score10: 2.4, score4: 0, attemptCount: 1 },
    { courseCode: "E2", courseName: "Môn tự chọn hai", credits: 3, status: "PASSED", letter: "C", score10: 6.1, score4: 2, attemptCount: 1 },
    { courseCode: "E3", courseName: "Môn tự chọn ba", credits: 3, status: "NOT_COMPLETED", letter: null, score10: null, score4: null, attemptCount: 0 },
  ] }] },
  term: { gpa4: 0.2, cumulativeGpa4: 1.1, registeredCredits: 20, failedCredits: 16, courses: [
    course("A1", "Giải tích"), course("A2", "Đại số", { score10: null, score4: null, letter: "VT", status: "FAILED", isPass: false }),
  ] },
  progress: { latestSemester: 4, expectedCredits: 60, earnedCredits: 40, electiveMissingCredits: 2, semesters: [],
    missingRequiredCourses: [{ courseCode: "M1", courseName: "Cấu trúc dữ liệu", credits: 3, semesterNo: 3, status: "FAILED", letter: "F", requirementType: "mandatory", attemptCount: 2, score10: 3, score4: 0 }] },
};
const detail = (kind: "debt" | "progress" | "failedRatio" | "termGpa" | "cumulativeGpa", data = evidence) =>
  renderToStaticMarkup(createElement(WarningEvidenceDetail, { data, kind, studentId: "s" }));

const headings = (html: string) => [...html.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((match) => match[1]);

test("a term's grades are a table of one row a course, with no sentence about how it is made", () => {
  const html = detail("termGpa");
  const columns = ["Mã HP", "Tên học phần", "TC", "Điểm 10", "Điểm 4", "Chữ"];
  assert.deepEqual(headings(html), [...columns, ...columns]);
  assert.equal((html.match(/<tr/g) ?? []).length, 4);
  assert.match(html, />7,5<\/td>/);
  // The letter says it: no "Vắng thi" is written under VT.
  assert.match(html, />VT<\/span><\/td>/);
  assert.doesNotMatch(html, />Vắng thi</);
  assert.match(html, />B<\/span>/);
  assert.doesNotMatch(html, /Điểm hệ|Bảng dưới|theo bảng tổng hợp|Chi tiết học phần được kiểm tra/);
});

test("courses owed show their scores in numbers and letter, and so does each elective of a short choice", () => {
  const html = detail("debt");
  assert.deepEqual(headings(html), ["Mã HP", "Tên học phần", "Học kỳ", "TC", "Điểm 10", "Điểm 4", "Chữ",
    "Mã HP", "Tên học phần", "TC", "Điểm 10", "Điểm 4", "Chữ"]);
  // The required course owed.
  assert.match(html, />3<\/td><td[^>]*>0<\/td><td[^>]*><span class="[^"]*text-red-700">F<\/span>/);
  // The elective choice is listed course by course: failed, passed and not yet taken.
  assert.match(html, /Năm 2 - HK1: cần chọn 6 tín chỉ, đã đạt 3, còn nợ 3\./);
  assert.match(html, />2,4</);
  assert.match(html, /Môn tự chọn hai[\s\S]*>6,1<[\s\S]*text-emerald-700">C</);
  assert.match(html, /Môn tự chọn ba[\s\S]*>Chưa học</);
});

test("without the course list a short elective choice still names what was failed", () => {
  const selections = evidence.debt!.electiveSelections!.map((selection) => ({ ...selection, choiceCourses: undefined }));
  assert.match(detail("debt", { ...evidence, debt: { ...evidence.debt!, electiveSelections: selections } }), /Không đạt: (<!-- -->)?Môn tự chọn một \(E1\)/);
});

test("missed exams are listed in the same kind of table", () => {
  const absence: ProfileWarningReason = { reasonCode: "EARLY_EXAM_ABSENCE", severity: "high", title: "Vắng thi",
    details: { ruleCode: "EARLY_EXAM_ABSENCE", observedValue: 1, absenceCourses: [{ offeringId: "o", courseCode: "A2", courseName: "Đại số", credits: 3, isPass: false }] } };
  const html = renderToStaticMarkup(createElement(CaseReasons, { studentId: "s", termLabel: "HK02", reasons: [absence] }));
  assert.deepEqual(headings(html), ["Mã HP", "Tên học phần", "TC", "Kết quả"]);
  assert.match(html, />Không đạt</);
});

test("a missed exam recorded as not passed is red, as in the debt list", () => {
  const missed = course("A3", "Mạng máy tính", { score10: null, score4: null, letter: "VT", status: "UNKNOWN", isPass: false });
  assert.match(detail("termGpa", { ...evidence, term: { ...evidence.term, courses: [missed] } }), /text-red-700">VT<\/span><\/td>/);
});

test("a term's figure has its cause above the lists, and lists the courses not passed apart from the rest", () => {
  const html = detail("failedRatio");
  assert.equal(evidenceCause(evidence, "failedRatio"), "1 trên 2 môn của kỳ không đạt (16/20 tín chỉ), do vắng thi.");
  // The line above the list says it, so the list does not say it again.
  assert.doesNotMatch(html, /Nguyên nhân/);
  assert.ok(html.indexOf("Không đạt: 1 môn, 3 tín chỉ") < html.indexOf("Đại số"));
  assert.ok(html.indexOf("Đại số") < html.indexOf("Đạt: 1 môn, 3 tín chỉ"));
  assert.ok(html.indexOf("Đạt: 1 môn, 3 tín chỉ") < html.indexOf("Giải tích"));
});

test("the check against the School's figures closes the proof", () => {
  const html = detail("termGpa", { ...evidence, checks: [{ key: "termGpa", label: "", status: "MATCHED", recorded: 0.2, current: 0.2 }] });
  assert.ok(html.indexOf("Đại số") < html.indexOf("Đúng với số liệu kỳ xét"));
});

test("a cumulative figure is shown term by term, with the term assessed marked", () => {
  const row = (termCode: string, gpa4: number, cumulativeGpa4: number) =>
    ({ academicYear: "2025-2026", termCode, gpa4, cumulativeGpa4, gpa10: null, cumulativeGpa10: null, classificationName: null, conductScore: null });
  const html = renderToStaticMarkup(createElement(GpaHistoryTable, { rows: [row("HK01", 1.5, 1.7), row("HK02", 0.2, 1.43)], cumulative: true }));
  assert.deepEqual(headings(html), ["Học kỳ", "GPA học kỳ", "GPA tích lũy"]);
  assert.match(html, /giảm từ 1,70 xuống 1,43/);
  assert.match(html, /<tr class="bg-slate-50 font-bold">/);
});

test("one term's grades do not stand in for a cumulative figure, and the transcript is one tap away", () => {
  const html = detail("cumulativeGpa");
  assert.doesNotMatch(html, /Giải tích/);
  assert.match(html, /href="\/students\/s\?tab=grades"/);
  assert.match(html, /Xem điểm từng học kỳ trong Bảng điểm/);
});

test("debt shows its sum and courses; how it is counted waits with the basis", () => {
  const html = detail("debt");
  assert.equal(evidenceCause(evidence, "debt"), "1 môn bắt buộc chưa qua (3 tín chỉ) và còn thiếu 3 tín chỉ môn tự chọn.");
  assert.match(html, /Học phần bắt buộc còn nợ: 1 môn, 3 tín chỉ/);
  assert.match(html, /Tự chọn còn thiếu: 3 tín chỉ/);
  assert.match(html, /Cấu trúc dữ liệu/);
  assert.match(html, /Môn tự chọn một/);
  assert.doesNotMatch(html, /không cộng toàn bộ tín chỉ|Cách tính nợ theo đúng/);
  assert.match(renderToStaticMarkup(createElement(WarningReasonNotes, { ruleCode: "QD600_ACCUMULATED_DEBT_CREDITS" })), /không cộng toàn bộ tín chỉ/);
});

const choice = (over: Record<string, number>) => detail("debt", { ...evidence, debt: { ...evidence.debt!, electiveSelections: [{
  semesterNo: 3, requiredCredits: 12, passedCredits: 10, failedCredits: 6, initialDebtCredits: 2, remainingDebtCredits: 2, failedCourseCodes: ["E1"], ...over }] } });

test("a choice's line is the three figures, and says so only when other credits have covered part of it", () => {
  assert.match(choice({}), /cần chọn 12 tín chỉ, đã đạt 10, còn nợ 2\.<\/p>/);
  assert.match(choice({ passedCredits: 6, initialDebtCredits: 6, remainingDebtCredits: 3 }), /còn nợ 3\. Đã được bù 3 tín chỉ\.<\/p>/);
});

test("offset credits wait with the basis, told from the failed course", () => {
  const data: WarningEvidence = { ...evidence, courseNames: { E1: "Kinh tế học", D1: "Khởi nghiệp" },
    progress: { ...evidence.progress!, semesters: [{ semesterNo: 5, plannedCredits: null, earnedCredits: 0, mandatoryCredits: null, electivePlannedCredits: null,
      courses: [{ courseCode: "E1", courseName: "Kinh tế học", credits: 3, semesterNo: 5, status: "FAILED" }] }] },
    debt: { ...evidence.debt!, replacements: [{ semesterNo: 4, donorCourseCode: "D1", settledDebtCredits: 3, settledCourses: [{ courseCode: "E1", credits: 3 }] }] } };
  assert.doesNotMatch(detail("debt", data), /Khởi nghiệp|được bù|bù nợ/);
  const notes = renderToStaticMarkup(createElement(DebtNotes, { data }));
  assert.match(notes, />Đã được bù, không còn tính nợ: (<!-- -->)?3(<!-- -->)? tín chỉ</);
  assert.match(notes, />Kinh tế học \(Năm 3 - HK1\): bù bằng Khởi nghiệp, học dư ở Năm 2 - HK2\.</);
});

test("progress keeps the sum and the missing courses, without the paragraphs around them", () => {
  const html = detail("progress");
  assert.match(html, /60 TC theo lộ trình − 40 TC đã đạt = 20 TC thiếu tiến độ/);
  assert.match(html, /text-red-700">F<\/span>/);
  assert.doesNotMatch(html, /Điểm lượt gần nhất|Các cột tín chỉ|Theo yêu cầu môn|Chọn học kỳ/);
});

test("figures that moved since the evaluation stay in sight", () => {
  const html = detail("termGpa", { ...evidence, checks: [{ key: "termGpa", label: "GPA học kỳ", status: "CHANGED", recorded: 0.2, current: 1.5 }] });
  assert.match(html, /role="alert"/);
  assert.match(html, /Lúc đánh giá: 0,2\. Số liệu hiện tại của cùng kỳ: 1,5/);
});

const reason = (code: string, explanation: string): ProfileWarningReason =>
  ({ reasonCode: code, severity: "high", title: "Lý do", details: { ruleCode: code, observedValue: 36, thresholdValue: 24, sourceType: "REGULATORY", explanation } });
const reasons = (list: ProfileWarningReason[], caseId?: string) =>
  renderToStaticMarkup(createElement(CaseReasons, { caseId, studentId: "s", termLabel: "HK02", reasons: list }));
const beforeBasis = (html: string) => {
  const at = html.indexOf("Căn cứ và cách tính");
  assert.ok(at >= 0, "the basis line is there");
  return html.slice(0, at);
};

test("a reason with data to check does not repeat its own line; without a case the sentence says why", () => {
  const debt = reason("QD600_ACCUMULATED_DEBT_CREDITS", "Tín chỉ nợ đọng 36 lớn hơn ngưỡng 24.");
  assert.doesNotMatch(beforeBasis(reasons([debt], "case")), /Lý do:<\/span>|lớn hơn ngưỡng/);
  assert.match(beforeBasis(reasons([debt])), /Lý do:<\/span> (<!-- -->)?Đang nợ 36 tín chỉ\. Mức cảnh báo: trên 24 tín chỉ\./);
  assert.match(reasons([debt], "case"), /lớn hơn ngưỡng/);
});

test("a reason with no figure of its own says why in its saved sentence", () => {
  for (const code of ["ACADEMIC_REPRIEVE_FOLLOWUP", "EARLY_LOW_CONDUCT_SCORE"]) {
    assert.match(beforeBasis(reasons([reason(code, "Cần đối chiếu thêm với hồ sơ.")], "case")), /Lý do:<\/span> (<!-- -->)?Cần đối chiếu thêm/, code);
  }
});
