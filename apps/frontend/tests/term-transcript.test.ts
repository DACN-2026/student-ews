import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TermTranscript from "../components/students/TermTranscript";
import { termTranscript, type TermAttempt, type TermSummary } from "../lib/term-transcript";

const attempt = (courseCode: string, academicYear: string, termCode: string, score10: number | null, extra: Partial<TermAttempt> = {}): TermAttempt => ({
  id: `${courseCode}:${academicYear}:${termCode}`, courseCode, courseName: `Môn ${courseCode}`, credits: 3, academicYear, termCode,
  score10, score4: score10 == null ? null : score10 >= 8.5 ? 4 : score10 >= 4 ? 1 : 0, letterGrade: score10 == null ? null : score10 >= 4 ? "D" : "F",
  specialCode: null, isPassed: score10 != null && score10 >= 4, notScore: score10 == null, scoreStatus: score10 == null ? "pending" : "graded", ...extra });

const summary = (academicYear: string, termCode: string, extra: Partial<TermSummary> = {}): TermSummary => ({
  academicYear, termCode, programCode: "CT", creditsEarned: 12, gpa10: 4.61, gpa4: 1.56, cumulativeGpa10: 5.95, cumulativeGpa4: 1.92,
  classificationName: "Yếu", conductScore: 66, ...extra });

test("every attempt sits in the term it was taken, oldest first, and a summer is a term like the others", () => {
  const terms = termTranscript(
    [attempt("B", "2023-2024", "HK03", 4), attempt("C", "2023-2024", "HK01", 5), attempt("A", "2023-2024", "HK01", 6), attempt("D", "2021-2022", "HK01", 7)],
    [summary("2023-2024", "HK02"), summary("2023-2024", "HK01")]);
  assert.deepEqual(terms.map(term => [term.name, term.courses.map(course => course.courseCode).join()]), [
    ["HK1 • 2021-2022", "D"], ["HK1 • 2023-2024", "A,C"], ["HK2 • 2023-2024", ""], ["HK3 • 2023-2024", "B"]]);
  assert.deepEqual(terms.map(term => [term.summaries.length, term.earnedCredits]), [[0, null], [1, 12], [1, 12], [0, null]]);
});

const notes = (...attempts: TermAttempt[]) => termTranscript(attempts, []).flatMap(term => term.courses.map(course => course.note));

test("a course studied once carries no note", () => {
  assert.deepEqual(notes(attempt("A", "2023-2024", "HK01", 1)), [null]);
});

test("a repeated course says which attempt counts: the highest result", () => {
  assert.deepEqual(notes(attempt("A", "2023-2024", "HK01", 1), attempt("A", "2023-2024", "HK03", 4)),
    ["Đã học lại ở HK03 2023-2024", "Học lại, điểm được tính"]);
  assert.deepEqual(notes(attempt("A", "2024-2025", "HK01", 4.6), attempt("A", "2024-2025", "HK03", 9.2)),
    ["Đã học cải thiện ở HK03 2024-2025", "Học cải thiện, điểm được tính"]);
  assert.deepEqual(notes(attempt("A", "2024-2025", "HK02", 6.3), attempt("A", "2025-2026", "HK03", 0.7)),
    ["Điểm được tính", "Không tính, giữ điểm HK02 2024-2025"]);
});

test("a course never passed claims no counted result", () => {
  assert.deepEqual(notes(attempt("A", "2024-2025", "HK01", 3), attempt("A", "2025-2026", "HK01", 1)),
    ["Đã học lại ở HK01 2025-2026", "Học lại, chưa đạt"]);
  const absent = { letterGrade: null, specialCode: "VT", scoreStatus: "absent" };
  assert.deepEqual(notes(attempt("A", "2023-2024", "HK01", null, absent), attempt("A", "2025-2026", "HK03", null, absent)),
    ["Đã học lại ở HK03 2025-2026", "Học lại, chưa đạt"]);
});

test("a repeat still waiting for its result is not counted yet", () => {
  assert.deepEqual(notes(attempt("A", "2025-2026", "HK01", 2), attempt("A", "2026-2027", "HK01", null)),
    ["Đang học lại ở HK01 2026-2027", "Đang học lại"]);
  assert.deepEqual(notes(attempt("A", "2025-2026", "HK01", 7), attempt("A", "2026-2027", "HK01", null)),
    ["Điểm được tính", "Đang học cải thiện"]);
});

test("a record frozen at a term shows nothing later, and counts only what it shows", () => {
  const terms = termTranscript(
    [attempt("A", "2024-2025", "HK02", 2), attempt("A", "2024-2025", "HK03", 8), attempt("B", "2025-2026", "HK01", 8)],
    [summary("2024-2025", "HK02"), summary("2025-2026", "HK01")], "HK02 2024-2025");
  assert.deepEqual(terms.map(term => [term.name, term.courses.map(course => course.note)]), [["HK2 • 2024-2025", [null]]]);
});

const data = {
  student: { id: "s", studentCode: "1", fullName: "A", classCode: "L", cohortCode: "K46", programCode: "CT" },
  semesters: [{ semesterNo: 3, courses: [{ courseCode: "20CT1201", requirementType: "mandatory" }] }],
} as unknown as Parameters<typeof TermTranscript>[0]["data"];

const text = (props: Partial<Parameters<typeof TermTranscript>[0]>) => renderToStaticMarkup(createElement(TermTranscript, { data, attempts: [], ...props }))
  .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("each term is a table of what was studied in it, closed by the School's figures", () => {
  const seen = text({ open: { "2023-2024|HK01": true }, attempts: [attempt("20CT1201", "2023-2024", "HK01", 1), attempt("20CT1201", "2023-2024", "HK03", 4)],
    termSummaries: [summary("2023-2024", "HK01"), summary("2023-2024", "HK03", { creditsEarned: 3, gpa10: 4, conductScore: null })] });
  assert.match(seen, /HK1 • 2023-2024 12 TC đạt/);
  assert.doesNotMatch(seen, /Năm \d|\d+ học phần/);
  assert.match(seen, /20CT1201 Môn 20CT1201 3 Bắt buộc Chưa đạt \(Rớt\) 1,0 0,0 F Đã học lại ở HK03 2023-2024 Tổng kết HK01 2023-2024/);
  assert.match(seen, /HK3 • 2023-2024 3 TC đạt[\s\S]*20CT1201 Môn 20CT1201 3 Bắt buộc Đã đạt 4,0 1,0 D Học lại, điểm được tính Tổng kết HK03 2023-2024 \(hè\)/);
  assert.match(seen, /Mã HP Tên học phần TC Loại HP Trạng thái Điểm 10 Điểm 4 Chữ Ghi chú/);
  assert.doesNotMatch(seen, /Kỳ hoàn thành|Chưa đăng ký/);
});

test("the newest term comes first and is the only one open; a closed one says how it went", () => {
  const seen = text({ attempts: [attempt("A1", "2023-2024", "HK01", 1), attempt("B1", "2023-2024", "HK02", 8)],
    termSummaries: [summary("2023-2024", "HK01"), summary("2023-2024", "HK02")] });
  assert.ok(seen.indexOf("HK2 • 2023-2024") < seen.indexOf("HK1 • 2023-2024"));
  assert.match(seen, /Môn B1/);
  assert.doesNotMatch(seen, /Môn A1/);
  assert.match(seen, /HK1 • 2023-2024 12 TC đạt GPA 1,56 1 môn chưa đạt/);
});

test("a term the School has not closed says so, and the classification is named as cumulative", () => {
  const seen = text({ attempts: [attempt("A1", "2026-2027", "HK01", null)],
    termSummaries: [summary("2026-2027", "HK01", { gpa4: null, gpa10: null, creditsEarned: 0 })] });
  assert.match(seen, /Trường chưa tổng kết điểm học kỳ này\./);
  assert.match(seen, /Xếp loại tích lũy/);
});

test("a conditional course and a missed exam are named briefly", () => {
  const conditional = { ...data, semesters: [{ semesterNo: 3, courses: [{ courseCode: "TC1", requirementType: "conditional" }] }] } as unknown as typeof data;
  const seen = text({ data: conditional, attempts: [attempt("TC1", "2023-2024", "HK01", null, { specialCode: "VT", scoreStatus: "absent", isPassed: false })] });
  assert.match(seen, /TC1 Môn TC1 3 GDTC\/GDQP Vắng thi — — VT/);
});

test("a student who took no summer course has no summer table", () => {
  assert.doesNotMatch(text({ attempts: [attempt("20CT1201", "2023-2024", "HK01", 6)] }), /HK3/);
});

test("credits recognized without a registration stay listed, and a frozen record says so", () => {
  const seen = text({ data: { ...data, student: { ...data.student, historicalOnly: true, historyCutoff: "HK02 2023-2024" },
    reconciliation: { issues: [], recognizedCourses: [{ courseCode: "NN1", credits: 4, academicYear: "", termCode: "", kind: "UNDATED_CERTIFICATE" }] } } as unknown as typeof data });
  assert.match(seen, /Chỉ hiển thị kết quả đến HK02 2023-2024/);
  assert.match(seen, /Học phần chuyển\/miễn đã được Trường công nhận \( ?1 ?\)[\s\S]*NN1/);
});
