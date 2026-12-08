import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { warningReasonRow } from "../lib/student-warning-view";
import { sequenceTermLines } from "../lib/warning-sequence";

const read = (file: string) => fs.readFileSync(file, "utf8");
const panel = () => read("components/warnings/WarningCaseReasons.tsx");
const queue = () => read("components/warnings/WarningQueueTab.tsx");
const reason = (code: string, title: string, details: Record<string, unknown>) =>
  ({ reasonCode: code, severity: "medium", title, details: { ruleCode: code, ...details } });

test("a reason line carries its figure and the line it crossed", () => {
  // The figure sits at the end of the line, so the saved title does not repeat it.
  assert.deepEqual(warningReasonRow(reason("QD600_ACCUMULATED_DEBT_CREDITS", "Nợ tín chỉ tích lũy 29 tín chỉ", { observedValue: 29, thresholdValue: 24 })),
    { title: "Nợ tín chỉ tích lũy", figure: "29 TC", threshold: "> 24 tín chỉ" });
  assert.deepEqual(warningReasonRow(reason("QD600_TERM_GPA", "GPA học kỳ thấp", { observedValue: 0.85, thresholdValue: 1.2 })),
    { title: "GPA học kỳ thấp", figure: "0,85", threshold: "< 1,20" });
  // Any missed exam is listed: there is no line to compare with.
  assert.deepEqual(warningReasonRow(reason("EARLY_EXAM_ABSENCE", "Vắng thi trong kỳ (VT)", { observedValue: 2, thresholdValue: 1, absenceCredits: 5 })),
    { title: "Vắng thi trong kỳ (VT)", figure: "2 học phần · 5 TC", threshold: null });
  // Enough credits overall, yet required courses are missing: "0 TC" would read as nothing wrong.
  assert.equal(warningReasonRow(reason("TRAINING_PROGRESS_CREDIT_DEFICIT", "Chậm tiến độ học tập", { observedValue: 0, thresholdValue: 4, missingRequiredCourses: [{}, {}] })).figure,
    "2 môn bắt buộc");
  assert.deepEqual(warningReasonRow(reason("EARLY_MISSING_TERM_DATA", "Thiếu dữ liệu học kỳ", {})),
    { title: "Thiếu dữ liệu học kỳ", figure: null, threshold: null });
});

test("a warning chain is proved term by term", () => {
  const term = (label: string, kind: "DECISION" | "PROVISIONAL" | "LEAVE", appealed = false) => ({ termId: label, label, kind, appealed });
  assert.deepEqual(sequenceTermLines([term("HK01 2025-2026", "DECISION", true), term("HK02 2025-2026", "PROVISIONAL")]), [
    "HK01 2025-2026: có quyết định cảnh báo (có quyết định cứu xét)",
    "HK02 2025-2026: dự kiến do hệ thống tính, chưa có quyết định",
  ]);
  assert.deepEqual(sequenceTermLines([term("HK02 2024-2025", "LEAVE")]), ["HK02 2024-2025: nghỉ học, không tính vào chuỗi"]);
  assert.deepEqual(sequenceTermLines(undefined), []);
});

test("the student panel opens each reason onto the data behind it", () => {
  assert.doesNotMatch(queue(), /Minh chứng/);
  assert.match(queue(), /<CaseReasons caseId=\{caseId\} studentId=\{current\.student\.id\} resultId=\{detail\.currentWarning\?\.resultId\}/);
  // The comparison already built for the profile, checked against the same saved result.
  assert.match(panel(), /<WarningVerificationProvider caseId=\{caseId\} resultId=\{resultId\}>/);
  assert.match(panel(), /<WarningReasonProof ruleCode=\{fetched\[0\]\} alsoCodes=\{fetched\.slice\(1\)\}/);
  assert.match(panel(), /<WarningVerificationOverview onlyProblems \/>/);
  assert.match(panel(), /absenceCourses/);
  assert.match(panel(), /affectedCourses/);
  assert.match(panel(), /\/api\/v1\/academic-warnings\/students\/\$\{encodeURIComponent\(studentId\)\}\/sequence/);
});

test("what is seen this term can be opened too, with every course still to retake", () => {
  assert.equal((queue().match(/<TermSection /g) ?? []).length, 2);
  assert.match(panel(), /signal\.courses\.map/);
  assert.match(panel(), /aria-label="Việc kỳ này"/);
});
