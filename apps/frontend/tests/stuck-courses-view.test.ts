import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { electiveBlocks, retakeStateText, splitStuckRows, stuckScopeLabel, stuckStateText, stuckUrl, stuckViews, type StuckRow } from "../lib/stuck-courses-view";

test("the stuck-courses address carries the term and each chosen filter, and nothing else", () => {
  assert.equal(stuckUrl(null, { cohortId: "", classId: "", programId: "" }), "/api/v1/training-progress/stuck-courses");
  const url = new URL(stuckUrl("t1", { cohortId: "k47", classId: "c1", programId: "pm" }), "http://x");
  assert.equal(url.pathname, "/api/v1/training-progress/stuck-courses");
  assert.deepEqual(Object.fromEntries(url.searchParams), { academicTermId: "t1", cohortId: "k47", classStudentId: "c1", studyProgramId: "pm" });
});

test("the Excel address is the export path and names the chosen scope", () => {
  const url = new URL(stuckUrl("t1", { cohortId: "k47", classId: "", programId: "" }, "Khóa K47"), "http://x");
  assert.equal(url.pathname, "/api/v1/training-progress/stuck-courses/export");
  assert.equal(url.searchParams.get("scopeLabel"), "Khóa K47");
});

test("the scope label names the cohort, the class and the program that were chosen", () => {
  assert.equal(stuckScopeLabel({ cohort: "K47", className: "", program: "" }), "Khóa K47");
  assert.equal(stuckScopeLabel({ cohort: "K47", className: "Lớp A", program: "CQ22CT-PM" }), "Khóa K47 · Lớp A · CQ22CT-PM");
  assert.equal(stuckScopeLabel({ cohort: "", className: "", program: "" }), "Mọi khóa trong phạm vi được xem");
});

test("a student's state says whether they failed, missed the exam, never registered or are short of credits", () => {
  const base = { id: "i", studentCode: "S1", fullName: "SV", className: "A", cohortCode: "K47" };
  assert.equal(stuckStateText(base), "Rớt môn");
  assert.equal(stuckStateText({ ...base, absent: true }), "Vắng thi (VT)");
  assert.equal(stuckStateText({ ...base, unregistered: true }), "Chưa đăng ký học");
  assert.equal(stuckStateText({ ...base, shortCredits: 3 }), "Thiếu 3 TC");
  assert.equal(stuckStateText({ ...base, shortCredits: 6, pendingCredits: 2 }), "Thiếu 6 TC, đang học hoặc chờ điểm 2 TC");
});

test("the progress page offers the stuck-courses tab beside the lookup, and the lookup stays the default", () => {
  const page = fs.readFileSync("app/(dashboard)/training-progress/page.tsx", "utf8");
  assert.match(page, /id: "stuck", label: "Môn đang kẹt"/);
  assert.match(page, /StuckCoursesTab/);
  assert.match(page, /tabParam === "stuck"/);
});

test("compulsory courses and short elective blocks go to separate tables, each keeping its order", () => {
  const row = (key: string, kind: "course" | "elective") => ({ key, kind, code: null, name: key, semesterNo: null, students: [] });
  const split = splitStuckRows([row("a", "course"), row("b", "elective"), row("c", "course"), row("d", "elective")]);
  assert.deepEqual([split.courses.map(item => item.key), split.electives.map(item => item.key)], [["a", "c"], ["b", "d"]]);
});

const who = (id: string, cohortCode: string, failed: { code: string; absent?: boolean }[] = []) =>
  ({ id, studentCode: id, fullName: id, className: `Lớp ${cohortCode}`, cohortCode, shortCredits: 3, ...(failed.length ? { failed } : {}) });
const option = (code: string, name: string) => ({ code, name, credits: 3 });
const electiveRow = (key: string, blockKey: string, groupLabel: string, students: ReturnType<typeof who>[], options: ReturnType<typeof option>[], extra: Partial<StuckRow> = {}): StuckRow =>
  ({ kind: "elective", key, blockKey, groupLabel, code: null, name: blockKey.startsWith("B2") ? "Kiến thức chuyên ngành" : `Khối ${blockKey}`, semesterNo: null, students, options, ...extra });

test("a block shared by several cohorts is one line with all its students; the largest comes first", () => {
  const blocks = electiveBlocks([
    electiveRow("r1", "A7", "K48, chương trình chung", [who("a", "K48")], []),
    electiveRow("r2", "A6", "K48, chương trình chung", [who("b", "K48"), who("c", "K48")], []),
    electiveRow("r3", "A6", "K46, Mạng máy tính", [who("d", "K46")], []),
    electiveRow("r4", "B2:Mạng máy tính", "K46, Mạng máy tính", [who("e", "K46")], [], { specialization: "Mạng máy tính" }),
  ]);
  assert.deepEqual(blocks.map(item => [item.name, item.specialization, item.total]), [
    ["Khối A6", undefined, 3], ["Khối A7", undefined, 1], ["Kiến thức chuyên ngành", "Mạng máy tính", 1]]);
});

test("each course of a block holds the students who have to retake it; who failed none is listed apart", () => {
  const options = [option("X1", "Môn A"), option("X2", "Môn B"), option("X3", "Môn C")];
  const [block] = electiveBlocks([
    electiveRow("r1", "A6", "K48, chương trình chung", [who("b", "K48", [{ code: "X2" }]), who("c", "K48")], options),
    electiveRow("r2", "A6", "K46, Mạng máy tính", [who("d", "K46", [{ code: "X2", absent: true }, { code: "X1" }])], options),
  ]);
  assert.deepEqual(block.courses.map(item => [item.code, item.students.map(student => student.id)]), [["X2", ["d", "b"]], ["X1", ["d"]], ["X3", []]]);
  assert.deepEqual(block.others.map(student => student.id), ["c"]);
  assert.equal(block.total, 3);
});

test("the state of a student under a course says how it was lost and what the block still lacks", () => {
  const student = who("d", "K46", [{ code: "X2", absent: true }, { code: "X1" }]);
  assert.equal(retakeStateText(student, "X2"), "Vắng thi (VT), khối còn thiếu 3 TC");
  assert.equal(retakeStateText(student, "X1"), "Rớt môn, khối còn thiếu 3 TC");
});

test("a block lists each of its courses once and says which group's programme lacks one", () => {
  const [block] = electiveBlocks([
    electiveRow("r1", "B3", "K47, Mạng máy tính", [who("a", "K47")], [option("X2", "Môn B"), option("X1", "Môn A")]),
    electiveRow("r2", "B3", "K47, chương trình chung", [who("b", "K47")], [option("X1", "Môn A")]),
  ]);
  assert.deepEqual(block.courses.map(item => [item.code, item.missingFor]), [["X1", []], ["X2", ["K47, chương trình chung"]]]);
});

test("an opened block is a table of its courses, with no counts by cohort", () => {
  const tab = fs.readFileSync("components/training-progress/StuckCoursesTab.tsx", "utf8");
  for (const header of ["Khối kiến thức", "Sinh viên thiếu", "Môn trong khối", "Sinh viên cần học lại"]) assert.ok(tab.includes(`>${header}</th>`), header);
  assert.ok(tab.includes("Chưa rớt môn nào trong khối"));
  assert.ok(tab.includes("retakeStateText"));
  assert.ok(tab.includes("max-h-96 overflow-auto"));
  assert.doesNotMatch(tab, /cohorts\.map\(cohort => <th|block\.byCohort|block\.groups/);
});

test("the compulsory table counts who still has to study, with no column or line per reason", () => {
  const tab = fs.readFileSync("components/training-progress/StuckCoursesTab.tsx", "utf8");
  for (const header of ["Học phần bắt buộc", "Sinh viên cần học"]) assert.ok(tab.includes(`>${header}</th>`), header);
  assert.doesNotMatch(tab, />Rớt hoặc VT<|>Chưa đăng ký<|rớt\/VT|stuckCounts/);
  assert.ok(tab.includes("{row.students.length}"));
  assert.ok(!tab.includes("Đang học lại hoặc chờ điểm"));
});

test("the two tables are chosen by buttons that say how many lines each holds", () => {
  const row = (key: string, kind: "course" | "elective", blockKey?: string) => ({ key, kind, blockKey, code: null, name: key, semesterNo: null, students: [] });
  assert.deepEqual(stuckViews(splitStuckRows([row("a", "course"), row("b", "elective", "A6"), row("c", "course"), row("d", "elective", "A6")])),
    [{ id: "courses", label: "Học phần bắt buộc", count: 2 }, { id: "electives", label: "Thiếu tín chỉ tự chọn", count: 1 }]);
});

test("only the chosen table is on the page, so neither has to be scrolled past to reach the other", () => {
  const tab = fs.readFileSync("components/training-progress/StuckCoursesTab.tsx", "utf8");
  assert.ok(tab.includes("aria-pressed={view === item.id}"));
  assert.ok(tab.includes('{view === "electives" ? ('));
});
