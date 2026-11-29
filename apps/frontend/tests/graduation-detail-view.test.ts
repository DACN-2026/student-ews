import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { creditsText, electiveGroupName, electiveGroupStatus, electiveShortfall, missingCourseRows, openConditions } from "../lib/graduation-detail-view";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const course = (courseCode: string, semesterNo: number | null, state: string) =>
  ({ courseId: courseCode, courseCode, courseName: courseCode, credits: 3, requirementType: "Bắt buộc", state, semesterNo, schedule: null }) as never;

test("missing courses are ordered by semester, unknown ones last", () => {
  const rows = missingCourseRows([course("B", null, "not_completed"), course("A", 9, "failed"), course("C", 7, "no_score")]);
  assert.deepEqual(rows.map(row => [row.courseCode, row.state]),
    [["C", "Đang học hoặc chờ điểm"], ["A", "Chưa đạt"], ["B", "Chưa học"]]);
});

test("the scheduled semester wins over the curriculum one", () => {
  const planned = { ...(course("A", 3, "failed") as object), schedule: { academicYear: "2026-2027", termCode: "HK01", semesterNo: 9 } } as never;
  assert.equal(missingCourseRows([planned])[0].semesterNo, 9);
});

test("only conditions still open are listed", () => {
  const rule = (ruleCode: string, result: string) => ({ ruleCode, ruleName: ruleCode, category: "OUTPUT", result });
  assert.deepEqual(openConditions([rule("TOTAL_CREDITS", "PENDING"), rule("CUMULATIVE_GPA", "PASS"), rule("PROGRAM_COMPLETION", "FAIL"),
    rule("WHOLE_COURSE_TRAINING", "FAIL"), rule("LEGAL", "NOT_AVAILABLE")]).map(item => [item.ruleCode, item.state]),
    [["TOTAL_CREDITS", "Đang chờ"], ["LEGAL", "Chưa thể đánh giá"]]);
});

test("unknown credits are not zero", () => {
  assert.equal(creditsText(null, 150), "Chưa xác định");
  assert.equal(creditsText(130, 150), "130 / 150 TC");
  assert.equal(creditsText(130, null), "130 TC");
});

test("an elective group is called by the curriculum's name when it has one", () => {
  const group = { code: "B2:6", groupCode: "B2:6" };
  assert.equal(electiveGroupName(group, [{ block: "B2", blockName: "Khối riêng" }], "CQ24CT"), "Khối riêng");
  assert.equal(electiveGroupName(group, undefined, "CQ24CT-PM"), "Kiến thức chuyên ngành");
  assert.equal(electiveGroupName(group, undefined, "KHAC"), "Nhóm tự chọn B2");
});

test("two groups of one curriculum block are told apart", () => {
  const groups = [{ code: "B2:6" }, { code: "B2:25" }, { code: "B3:4" }];
  assert.deepEqual(groups.map(group => electiveGroupName(group, undefined, "CQ24CT", groups)),
    ["Kiến thức chuyên ngành · nhóm tối thiểu 6 TC", "Kiến thức chuyên ngành · nhóm tối thiểu 25 TC", "Kiến thức bổ trợ"]);
});

const short = (code: string, remainingCredits: number | null, pendingCredits = 0) => ({ code, remainingCredits, pendingCredits });
const shortfall = (remainingCredits: number | null, pendingCredits: number, groups: ReturnType<typeof short>[]) => {
  const result = electiveShortfall({ remainingCredits, pendingCredits }, groups);
  return { heading: result.heading, groups: result.groups.map(item => [item.group.code, item.text]) };
};

test("a student only waiting for elective results is not told credits are missing", () => {
  assert.deepEqual(shortfall(3, 3, [short("B2:25", 3, 3)]),
    { heading: "Đang chờ kết quả 3 tín chỉ tự chọn", groups: [["B2:25", "đang chờ kết quả 3 tín chỉ"]] });
  // More credits registered than the group still needs.
  assert.deepEqual(shortfall(3, 6, [short("B2:25", 3, 6)]),
    { heading: "Đang chờ kết quả 3 tín chỉ tự chọn", groups: [["B2:25", "đang chờ kết quả 3 tín chỉ"]] });
});

test("missing and awaited elective credits are told apart", () => {
  assert.deepEqual(shortfall(6, 3, [short("A6:6", 3), short("B2:25", 3, 3)]), {
    heading: "Còn thiếu 3 tín chỉ tự chọn · đang chờ kết quả 3 tín chỉ",
    groups: [["A6:6", "thiếu 3 tín chỉ"], ["B2:25", "đang chờ kết quả 3 tín chỉ"]],
  });
  assert.deepEqual(shortfall(5, 2, [short("B2:25", 5, 2)]).groups, [["B2:25", "thiếu 3 tín chỉ, đang chờ kết quả 2 tín chỉ"]]);
  assert.equal(shortfall(4, 1, []).heading, "Còn thiếu 3 tín chỉ tự chọn · đang chờ kết quả 1 tín chỉ");
});

test("a result awaited in a finished group does not hide a missing one", () => {
  assert.equal(shortfall(3, 3, [short("A6:6", 3), short("B2:25", 0, 3)]).heading, "Còn thiếu 3 tín chỉ tự chọn");
});

test("the elective section is dropped only when nothing is open", () => {
  assert.equal(shortfall(0, 3, [short("B2:25", 0, 3)]).heading, null);
  // A programme without a stated elective minimum is unknown, not complete.
  assert.equal(shortfall(null, 0, []).heading, "Chưa xác định được số tín chỉ tự chọn còn thiếu");
  assert.equal(shortfall(null, 0, [short("A6:6", 3)]).heading, "Còn thiếu 3 tín chỉ tự chọn");
  assert.equal(shortfall(0, 0, [short("A6:6", 3)]).heading, "Còn thiếu 3 tín chỉ tự chọn");
});

test("the compulsory list does not call awaited courses missing", () => {
  const summary = read("components/graduation/GraduationStudentSummary.tsx");
  assert.match(summary, /Học phần bắt buộc chưa hoàn thành/);
  assert.doesNotMatch(summary, /bắt buộc còn thiếu/);
  assert.match(summary, /electiveShortfall\(/);
});

test("the detail is short and leads to the progress screen", () => {
  const summary = read("components/graduation/GraduationStudentSummary.tsx");
  for (const used of ["forecastHeadline(", "missingCourseRows(", "openConditions(", "PendingRegistrations", "Hạng dự kiến", "Xem tiến độ"]) assert.ok(summary.includes(used), used);
  assert.doesNotMatch(summary, /requiredCoursesBreakdown|electiveOptions/);
  const page = read("app/(dashboard)/graduation-forecast/page.tsx");
  assert.match(page, /<GraduationStudentSummary/);
  assert.match(page, /<GraduationTranscript/);
  assert.doesNotMatch(page, /<ForecastDetail/);
  assert.match(page, /can\("progress\.read"\) \? progressHref\(/);
  assert.match(read("components/graduation/ForecastDetail.tsx"), /<GraduationTranscript grades=\{grades\}/);
});

test("an elective group waiting for results is not called short of credits", () => {
  const group = (remainingCredits: number | null, pendingCredits: number, status = "FAIL", requiredCredits: number | null = 12) =>
    electiveGroupStatus({ status, requiredCredits, remainingCredits, pendingCredits });
  assert.deepEqual(group(null, 0, "UNKNOWN", null), { label: "Chưa xác định", tone: "unknown" });
  assert.deepEqual(group(0, 0, "PASS"), { label: "Đủ tín chỉ", tone: "pass" });
  assert.deepEqual(group(6, 0), { label: "Thiếu 6 tín chỉ", tone: "missing" });
  assert.deepEqual(group(6, 6), { label: "Đang chờ kết quả 6 tín chỉ", tone: "waiting" });
  assert.deepEqual(group(3, 9), { label: "Đang chờ kết quả 3 tín chỉ", tone: "waiting" });
  assert.deepEqual(group(6, 3), { label: "Thiếu 3 tín chỉ, đang chờ kết quả 3 tín chỉ", tone: "missing" });
  const detail = readFileSync("components/graduation/ForecastDetail.tsx", "utf8");
  assert.match(detail, /electiveGroupStatus\(group\)/);
  assert.doesNotMatch(detail, /`Thiếu \$\{group\.remainingCredits\} tín chỉ`/);
});
