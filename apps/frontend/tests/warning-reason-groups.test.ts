import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CaseReasons } from "../components/warnings/WarningCaseReasons";
import { reasonGroups } from "../lib/warning-reason-groups";
import type { ProfileWarningReason } from "../lib/student-warning-view";

const reason = (code: string, title: string, observedValue: number | null, thresholdValue: number | null, details: Record<string, unknown> = {}): ProfileWarningReason =>
  ({ reasonCode: code, severity: "high", title, details: { ruleCode: code, observedValue, thresholdValue, sourceType: "REGULATORY", ...details } });
const debt = reason("QD600_ACCUMULATED_DEBT_CREDITS", "Nợ tín chỉ tích lũy", 29, 24);
const ratio = reason("QD600_FAILED_CREDIT_RATIO", "Không đạt quá nhiều tín chỉ trong học kỳ", 1, 0.5);
const gpa = reason("QD600_TERM_GPA", "Điểm trung bình học kỳ (GPA) thấp", 0, 1);
const absence = reason("EARLY_EXAM_ABSENCE", "Vắng thi trong kỳ (VT)", 6, null, { absenceCredits: 17, absenceCourses: [{ offeringId: "o", courseCode: "A1", courseName: "Giải tích", credits: 3, isPass: false }] });
const TERM = "HK02 2025-2026";

test("the rules read from one term's grades are one line, each keeping its own figure", () => {
  const groups = reasonGroups([debt, ratio, gpa, absence]);
  assert.deepEqual(groups.map((group) => [group.title, group.reasons.length]), [["Nợ tín chỉ tích lũy", 1], ["Kết quả học kỳ", 3]]);
  assert.deepEqual(groups[1].figures.map((figure) => [figure.label, figure.figure.replace(/ · .*/, ""), figure.threshold]), [
    ["Tín chỉ không đạt", "100%", "> 50%"], ["GPA kỳ", "0,00", "< 1,00"], ["Vắng thi", "6 học phần", null]]);
});

test("two rules about the same debt show it once; a rule alone keeps its name", () => {
  const risk = reason("ACCUMULATED_DEBT_CREDIT_RISK", "Nguy cơ nợ tín chỉ", 29, 18, { sourceType: "EARLY_WARNING" });
  const [merged] = reasonGroups([debt, risk]);
  assert.equal(merged.title, "Nợ tín chỉ tích lũy");
  assert.equal(merged.figures.length, 1);
  const drop = reason("EARLY_TERM_GPA_DROP", "GPA học kỳ giảm mạnh", 1.2, 1);
  assert.deepEqual(reasonGroups([gpa, drop]).map((group) => group.title), [gpa.title, drop.title]);
  assert.equal(reasonGroups([gpa])[0].figures[0].label, undefined);
});

test("the grouped line opens onto one list, and every rule keeps its basis", () => {
  const html = renderToStaticMarkup(createElement(CaseReasons, { studentId: "s", termLabel: TERM, reasons: [ratio, gpa, absence] }));
  assert.equal((html.match(/Căn cứ và cách tính/g) ?? []).length, 1);
  assert.equal((html.match(/<summary/g) ?? []).length, 2);
  assert.match(html, /Kết quả học kỳ/);
  assert.match(html, /GPA kỳ/);
  assert.match(html, /Giải tích/);
});

test("a closed line is its name and figures; sentences wait until it is opened", () => {
  const sequence = reason("ACADEMIC_WARNING_SEQUENCE_REVIEW", "Cảnh báo học vụ liên tiếp — ưu tiên hỗ trợ", 3, 2);
  assert.equal(reasonGroups([sequence])[0].title, "Cảnh báo học vụ liên tiếp");
  assert.equal(reasonGroups([sequence])[0].figures[0].threshold, "từ 2 kỳ");
  const html = renderToStaticMarkup(createElement(CaseReasons, { studentId: "s", termLabel: TERM, reasons: [sequence, ratio, gpa] }));
  assert.doesNotMatch(html, /bấm vào dòng/);
  // The header names the term once, so the line does not repeat it.
  assert.match(html, />Kết quả học kỳ<\/span>/);
  assert.match(html, />Diện xét thôi học, chưa phải quyết định\.<\/span>/);
});

test("the cause read from the records is inside the line, not under its closed name", () => {
  const view = readFileSync("components/warnings/WarningCaseReasons.tsx", "utf8");
  assert.doesNotMatch(view, /cause=\{[^\n]*WarningReasonCause/);
  assert.match(view, /<WarningReasonCause/);
});
