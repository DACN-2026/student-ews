import { profileTabs } from "../lib/student-profile";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { displayedCourseOutcome, latestTermWithGpa, courseFailureLabel, completionCoursePresentation, courseResultLabel } from "../lib/student-academic-display";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TranscriptTab from "../components/students/TranscriptTab";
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
  assert.equal(courseFailureLabel(grade), "Vắng thi");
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
  assert.equal(courseResultLabel("failed", "VT"), "Vắng thi");
  assert.equal(courseResultLabel("passed", " vt "), "Vắng thi — Trường ghi đạt");
  assert.equal(courseResultLabel("unknown", "VT"), "Vắng thi — chưa rõ kết quả");
  assert.equal(courseResultLabel("pending", "VT"), "Vắng thi — chưa rõ kết quả");
  assert.equal(courseResultLabel("failed", null), "Không đạt");
});

test("the latest term with a GPA is a main term", () => {
  const terms = [{ gpa4: 2.5, isSummer: false }, { gpa4: 4, isSummer: true }];
  assert.equal(latestTermWithGpa(terms), terms[0]);
});

test("the profile has no registrations tab, and warnings is the sixth tab", () => {
  const page = readFileSync(join(__dirname, "../app/(dashboard)/students/[id]/page.tsx"), "utf8");
  assert.doesNotMatch(page, /registrations/i);
  assert.equal(profileTabs({ can: () => true, feeCount: 1, feeFailed: false, activeTab: "overview", warningFlag: false })[4].label, "Cảnh báo học tập");
});

test("the transcript tab has one view, term by term, with no switch to another", () => {
  const html = renderToStaticMarkup(createElement(TranscriptTab, { studentId: "x" }));
  assert.doesNotMatch(html, /Theo học kỳ đã học|Cách xem bảng điểm|<button/);
  assert.match(html, /Đang tải bảng điểm/);
});
