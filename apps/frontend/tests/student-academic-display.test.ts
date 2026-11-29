import { profileTabs } from "../lib/student-profile";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { displayedCourseOutcome, latestTermWithGpa, courseFailureLabel, completionCoursePresentation, courseResultLabel } from "../lib/student-academic-display";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TermHistory, { type TermBlock } from "../components/students/TermHistory";
import PendingRegistrations from "../components/students/PendingRegistrations";
import TranscriptContext from "../components/students/TranscriptContext";

test("transcript context keeps cross-cohort registrations separate from recognized credits and historical cutoffs", () => {
  const props = {
    context: { academicYear: "2026-2027", termCode: "HK01", termOrder: 1, boundary: "BEFORE_TERM" as const, programCode: "CQ23CT-PM" },
    pendingRegistrations: [{ courseCode: "TN1001D", courseName: "Toán cao cấp B1", credits: 3, academicYear: "2026-2027", termCode: "HK01" }],
    recognizedCourses: [{ courseCode: "QP2101D", credits: 0, academicYear: "", termCode: "", kind: "UNDATED_CERTIFICATE" as const }],
    historicalWarning: true,
  };
  const before = JSON.stringify(props);
  const html = renderToStaticMarkup(createElement(TranscriptContext, props));
  assert.match(html, /Mốc tính tiến độ/);
  assert.match(html, /Trước HK01 2026-2027/);
  assert.match(html, /CQ23CT-PM/);
  assert.match(html, /TN1001D/);
  assert.match(html, /Toán cao cấp B1/);
  assert.match(html, /Chưa cộng tín chỉ đã đạt hoặc quy đổi/);
  assert.match(html, /QP2101D/);
  assert.match(html, /0 TC/);
  assert.match(html, /Được miễn học \(M\); không ghi học kỳ gốc/);
  assert.match(html, /Kết quả học lại hoặc bù môn ở kỳ sau không được tính/);
  assert.equal((html.match(/<details\b/g) || []).length, 1);
  assert.doesNotMatch(html, /<details[^>]*\bopen\b/);
  assert.equal(JSON.stringify(props), before);
  assert.equal(renderToStaticMarkup(createElement(TranscriptContext, {})), "");
  const current = renderToStaticMarkup(createElement(TranscriptContext, { context: { ...props.context, boundary: "END_OF_TERM" } }));
  assert.match(current, /Hết HK01 2026-2027/);
  assert.doesNotMatch(current, /Kết quả học lại hoặc bù môn|Xem chi tiết|đang chờ kết quả/);
});

test("transcript never invents F for VT or a pass for an unknown result", () => {
  assert.equal(displayedCourseOutcome({ specialCode: "VT", isPassed: true, notScore: true }), "passed");
  assert.equal(displayedCourseOutcome({ specialCode: "VT", isPassed: false, scoreStatus: "special" }), "failed");
  assert.equal(displayedCourseOutcome({ specialCode: "VT" }), "unknown");
  assert.equal(displayedCourseOutcome({ scoreStatus: "unknown", isPassed: false }), "unknown");
  assert.equal(displayedCourseOutcome({ scoreStatus: "graded", isPass: true }), "passed");
  assert.equal(displayedCourseOutcome({ isPassed: false, scoreStatus: "pending", notScore: true }), "pending");
  assert.equal(displayedCourseOutcome({ isPassed: true, isRecognized: true, scoreStatus: "unknown" }), "passed");
  assert.equal(displayedCourseOutcome({ isPassed: false, notScore: false, scoreStatus: "unknown" }), "failed");
  assert.equal(displayedCourseOutcome({ isPassed: null, notScore: false, scoreStatus: "unknown" }), "unknown");
});

test("I and X are waiting for a result unless the School already recorded a pass", () => {
  for (const specialCode of ["I", "X"]) assert.equal(displayedCourseOutcome({ specialCode, isPassed: false, notScore: false, scoreStatus: "special" }), "pending");
  assert.equal(displayedCourseOutcome({ letterGrade: "i", isPass: false, notScore: false, scoreStatus: "graded", score10: 0 }), "pending");
  assert.equal(displayedCourseOutcome({ specialCode: "I", isPass: true, notScore: false, scoreStatus: "special" }), "passed");
});

test("cross-cohort pending registration shows the actual source code and period without inventing a result", () => {
  const items = [{ courseCode: "TN1001D", courseName: "Toán cao cấp B1", credits: 3, academicYear: "2026-2027", termCode: "HK01" }];
  const html = renderToStaticMarkup(createElement(PendingRegistrations, { items }));
  assert.match(html, /TN1001D/);
  assert.match(html, /Toán cao cấp B1/);
  assert.match(html, /HK01 2026-2027/);
  assert.match(html, /Chờ kết quả/);
  assert.doesNotMatch(html, /20TN1201|Cần đối soát|Không đạt/);
  assert.equal(renderToStaticMarkup(createElement(PendingRegistrations, { items: [] })), "");
});

test("latest GPA keeps zero and current-program context while excluding later ungraded periods", () => {
  const terms = [{ programCode: "CURRENT", gpa4: 0 }, { programCode: "OTHER", gpa4: 3 }, { programCode: "CURRENT", gpa4: null }];
  assert.equal(latestTermWithGpa(terms, "CURRENT"), terms[0]);
  assert.equal(latestTermWithGpa(terms, "MISSING"), undefined);
});

test("failure advice preserves VT and only names F when the source actually supplies F", () => {
  const grade = { specialCode: "VT", letterGrade: "VT", isPassed: false, scoreStatus: "special" };
  const before = JSON.stringify(grade);
  assert.match(courseFailureLabel(grade), /Vắng thi — Trường ghi không đạt/);
  assert.doesNotMatch(courseFailureLabel(grade), /\(F\)/);
  assert.equal(courseFailureLabel({ letterGrade: "F" }), "Chưa đạt (F)");
  assert.equal(courseFailureLabel({ letterGrade: "D", isPassed: false }), "Chưa đạt");
  assert.equal(courseFailureLabel(), "Chưa đạt");
  assert.equal(JSON.stringify(grade), before);
});

test("completion distinguishes elective alternatives, pending outcomes, future requirements and review", () => {
  const course = { passed: false, pendingResult: false, requirementType: "elective", isRegistrationRequired: false };
  assert.equal(completionCoursePresentation(course, true).tone, "neutral");
  assert.match(completionCoursePresentation(course, true).label, /Môn lựa chọn/);
  assert.equal(completionCoursePresentation({ ...course, pendingResult: true }, true).label, "Chờ kết quả");
  assert.equal(completionCoursePresentation(course, false).label, "Chưa đến hạn");
  assert.equal(completionCoursePresentation(course, true, true).label, "Chưa kết luận");
  assert.equal(completionCoursePresentation({ ...course, passed: true }, true).label, "Đã tích lũy");
  assert.equal(completionCoursePresentation({ ...course, requirementType: "mandatory" }, true).label, "Chưa hoàn thành yêu cầu");
});

test("course results read plainly, and an absence states what the School recorded", () => {
  assert.deepEqual((["passed", "failed", "pending", "unknown"] as const).map(outcome => courseResultLabel(outcome, "B")),
    ["Đạt", "Không đạt", "Chờ điểm", "Chưa rõ kết quả"]);
  assert.equal(courseResultLabel("failed", "VT"), "Vắng thi — Trường ghi không đạt");
  assert.equal(courseResultLabel("passed", " vt "), "Vắng thi — Trường ghi đạt");
  assert.equal(courseResultLabel("unknown", "VT"), "Vắng thi — chưa rõ kết quả");
  assert.equal(courseResultLabel("pending", "VT"), "Vắng thi — chưa rõ kết quả");
  assert.equal(courseResultLabel("failed", null), "Không đạt");
});

test("the latest term with a GPA is a main term", () => {
  const terms = [{ gpa4: 2.5, isSummer: false }, { gpa4: 4, isSummer: true }];
  assert.equal(latestTermWithGpa(terms), terms[0]);
});

const attempt = (offeringId: string, extra: Partial<TermBlock["attempts"][number]> = {}): TermBlock["attempts"][number] => ({
  offeringId, courseCode: offeringId, courseName: `Course ${offeringId}`, credits: 3, score10: 7, score4: 3, mark: "B", outcome: "passed", attemptNo: 1, ...extra });
const block = (id: string, termCode: string, extra: Partial<TermBlock> = {}): TermBlock => ({
  term: { id, academicYear: "2025-2026", termCode, isSummer: termCode === "HK03", isCurrent: false },
  summary: null, yearLevel: null, warnings: [], decisions: [], attempts: [], summers: [], afterSummer: null, ...extra });
const history = (blocks: TermBlock[], unscoped: Parameters<typeof TermHistory>[0]["unscoped"] = []) =>
  renderToStaticMarkup(createElement(TermHistory, { terms: blocks, unscoped }));
const summerBlock = (debtCredits: number | null) => block("s", "HK03", {
  attempts: [attempt("CT1", { attemptNo: 2 })], afterSummer: { cumulativeCredits: 72, debtCredits } });

test("term history keeps a summer under its main term with the figures after it", () => {
  const before = block("m", "HK02", {
    attempts: [attempt("CT1", { mark: "F", outcome: "failed" }), attempt("CT2", { mark: "VT", outcome: "failed" })],
    yearLevel: { level: 3, afterSummer: true }, warnings: ["PROVISIONAL"],
    decisions: [{ id: "q", name: "Quyết định thử", number: "12/QĐ", signedAt: "2026-07-01T00:00:00.000Z" }], summers: [summerBlock(4)] });
  const current = block("c", "HK01", { term: { id: "c", academicYear: "2026-2027", termCode: "HK01", isSummer: false, isCurrent: true },
    attempts: [attempt("CT3", { mark: null, outcome: "pending" })] });
  const html = history([current, before]);
  for (const text of ["Học kỳ hè", "Sau hè: tích lũy 72 TC, nợ còn lại 4 TC", "lần học thứ 2", "Năm 3 (sau hè)", "Cảnh báo: dự kiến",
    "Đang học", "Chờ điểm", "Vắng thi — Trường ghi không đạt", "Quyết định trong kỳ", "12/QĐ"]) assert.ok(html.includes(text), text);
  assert.equal((html.match(/>CT1<\/td>/g) ?? []).length, 2);
  assert.equal((html.match(/<details[^>]*\bopen\b/g) ?? []).length, 1);
  assert.ok(html.indexOf("HK01 2026-2027") >= 0 && html.indexOf("HK01 2026-2027") < html.indexOf("HK02 2025-2026"));
});

test("a term that only carries decisions does not add two empty notes", () => {
  const decisions = [{ id: "q", name: "Quyết định thử", number: "12/QĐ", signedAt: null }];
  const only = history([block("m", "HK02", { summers: [block("s", "HK03", { decisions })] })]);
  assert.equal((only.match(/Trường chưa có tổng kết kỳ này/g) ?? []).length, 1);
  assert.equal((only.match(/Không có lượt học nào trong kỳ này/g) ?? []).length, 1);
  assert.match(only, /12\/QĐ/);
});

test("on a narrow screen the transcript keeps the result in view and moves the rest under the course name", () => {
  const html = history([block("m", "HK02", { attempts: [attempt("CT1", { credits: 3, score10: 7.5, score4: 3 })] })]);
  assert.match(html, /<th scope="col" class="[^"]*hidden sm:table-cell[^"]*">Mã HP<\/th>/);
  assert.match(html, /<th scope="col" class="(?![^"]*hidden)[^"]*">Kết quả<\/th>/);
  assert.match(html, /class="[^"]*sm:hidden[^"]*">CT1 · 3 TC · Điểm 10: 7,5 · Điểm 4: 3</);
});

test("term history leaves out what the viewer may not see and figures that are unknown", () => {
  const html = history([block("m", "HK02", { warnings: null, decisions: null, summers: [{ ...summerBlock(null), warnings: null, decisions: null }] })]);
  assert.doesNotMatch(html, /Cảnh báo|Quyết định trong kỳ|nợ còn lại/);
  assert.match(html, /Sau hè: tích lũy 72 TC/);
});

test("a term summary shows only the figures the School recorded", () => {
  const empty = { registeredCredits: null, creditsEarned: null, gpa10: null, gpa4: null, cumulativeCredits: null,
    cumulativeGpa10: null, cumulativeGpa4: null, classificationName: null };
  const partial = history([block("m", "HK02", { summary: { ...empty, registeredCredits: 14, cumulativeGpa4: 2.5 } })]);
  assert.match(partial, /Tích lũy 2,5 \(hệ 4\) · Tín chỉ đăng ký 14</);
  assert.doesNotMatch(partial, /GPA kỳ|hệ 10|—\s*\(|đăng ký\/đạt/);
  const full = history([block("m", "HK02", { summary: { ...empty, gpa4: 0, gpa10: 1.2, cumulativeGpa4: 2, cumulativeGpa10: 6, registeredCredits: 14, creditsEarned: 0 } })]);
  assert.match(full, /GPA kỳ 0 \(hệ 4\) · 1,2 \(hệ 10\) · Tích lũy 2 \(hệ 4\) · 6 \(hệ 10\) · Tín chỉ đăng ký\/đạt 14\/0</);
  assert.match(history([block("m", "HK02", { summary: { ...empty, creditsEarned: 12 } })]), />Tín chỉ đạt 12</);
  assert.match(history([block("m", "HK02", { summary: empty })]), /Trường chưa có tổng kết kỳ này/);
});

test("recognised courses without a term are listed apart, only when there are any", () => {
  const html = history([block("m", "HK02")], [{ id: "m", courseCode: "QP2101D", courseName: "Miễn theo nguồn", credits: 3, isPassed: true, isRecognized: true, recognitionCode: "M" }]);
  assert.match(html, /Công nhận, chưa gắn học kỳ/);
  assert.match(html, /Miễn theo nguồn[\s\S]*?Đạt/);
  assert.doesNotMatch(history([block("m", "HK02")]), /Công nhận, chưa gắn học kỳ/);
  assert.match(history([]), /Chưa có học kỳ nào được ghi nhận/);
});

test("the profile has no registrations tab, and warnings is the sixth tab", () => {
  const page = readFileSync(join(__dirname, "../app/(dashboard)/students/[id]/page.tsx"), "utf8");
  assert.doesNotMatch(page, /registrations/i);
  assert.equal(profileTabs({ can: () => true, feeCount: 1, feeFailed: false, activeTab: "overview", warningFlag: false })[5].label, "Cảnh báo học vụ");
});
