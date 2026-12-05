import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { canSeeContactToday, CONTACT_OVERDUE_LINK, CONTACT_OVERDUE_PATH, CONTACT_URGENT_LINK, CONTACT_URGENT_PATH, readCaseLink } from "../lib/contact-today";
import { warningCardView } from "../lib/dashboard-cards";
import { canRecordSupport, caseActionLabel, SUPPORT_BY_OTHERS_TEXT } from "../lib/intervention-queue";
import { commonMilestone, earnedVersusPlanText, electiveShortText, owedRequiredText, rowNotes } from "../lib/progress-list";
import { progressStatusView } from "../lib/progress-status";
import { readStudentList, studentListParams, studentRowView, EMPTY_STUDENT_LIST } from "../lib/student-list-query";
import { WARNING_STATE_LABELS } from "../lib/student-warning-view";
import { readSignalLevel, signalColumnKeys, signalsExportPath } from "../lib/term-signals";

const read = (file: string) => fs.readFileSync(file, "utf8");
const may = (...granted: string[]) => (permission: string | string[]) => [permission].flat().some(item => granted.includes(item));
const recorder = may("academic_warning.read", "academic_warning.action.create", "academic_warning.action.update");

test("only an advisor or an administrator is told to record support", () => {
  assert.equal(canRecordSupport("CLASS_ADVISOR", recorder), true);
  assert.equal(canRecordSupport("SYSTEM_ADMIN", recorder), true);
  assert.equal(canRecordSupport("FACULTY_BOARD", recorder), false);
  assert.equal(canRecordSupport("STUDENT_AFFAIRS_ASSISTANT", may("academic_warning.read")), false);
  assert.equal(canRecordSupport("CLASS_ADVISOR", may("academic_warning.read")), false);
});

test("a case button promises only what the viewer can do", () => {
  assert.equal(caseActionLabel("OPEN", true), "Xử lý");
  assert.equal(caseActionLabel("IN_PROGRESS", true), "Tiếp tục");
  assert.equal(caseActionLabel("REOPENED", true), "Tiếp tục");
  assert.equal(caseActionLabel("RESOLVED", true), "Xem lịch sử");
  assert.equal(caseActionLabel("ESCALATED", true), "Xem");
  assert.equal(caseActionLabel("OPEN", false), "Xem");
  assert.equal(caseActionLabel("IN_PROGRESS", false), "Xem");
  assert.equal(caseActionLabel("RESOLVED", false), "Xem lịch sử");
  assert.match(SUPPORT_BY_OTHERS_TEXT, /Cố vấn của lớp hoặc Quản trị ghi hỗ trợ; Quản trị phân công cố vấn/);
});

test("the contact block is for people who act on it and have a class to act for", () => {
  assert.equal(canSeeContactToday({ role: "CLASS_ADVISOR", className: "K1" }, recorder), true);
  assert.equal(canSeeContactToday({ role: "SYSTEM_ADMIN", className: null }, recorder), true);
  assert.equal(canSeeContactToday({ role: "CLASS_ADVISOR", className: null }, recorder), false);
  assert.equal(canSeeContactToday({ role: "FACULTY_BOARD", className: null }, recorder), false);
  assert.equal(canSeeContactToday({ role: "CLASS_ADVISOR", className: "K1" }, may("student.read")), false);
  assert.equal(canSeeContactToday(null, recorder), false);
});

test("the contact block opens the same list it counted", () => {
  assert.equal(CONTACT_OVERDUE_PATH, "/api/v1/academic-warnings/interventions?overdue=true&pageSize=1");
  assert.equal(CONTACT_URGENT_PATH, "/api/v1/academic-warnings/signals?level=URGENT&pageSize=1");
  assert.equal(CONTACT_OVERDUE_LINK, "/reports?tab=queue&overdue=true");
  assert.equal(CONTACT_URGENT_LINK, "/reports?tab=signals&level=URGENT");
  assert.deepEqual(readCaseLink(CONTACT_OVERDUE_LINK.split("?")[1]), { overdue: true });
  assert.deepEqual(readCaseLink("tab=queue"), { overdue: false });
  assert.equal(readSignalLevel(`?${CONTACT_URGENT_LINK.split("?")[1]}`), "URGENT");
  assert.equal(readSignalLevel("?level=abc"), "");
  const dashboard = read("app/(dashboard)/dashboard/page.tsx");
  assert.match(dashboard, /<ContactToday \/>/);
  const block = read("components/dashboard/ContactToday.tsx");
  assert.match(block, /canSeeContactToday/);
  assert.match(block, /Thử lại/);
  assert.match(block, /href=\{CONTACT_URGENT_LINK\}/);
  const cases = read("app/(dashboard)/reports/page.tsx");
  assert.match(cases, /readCaseLink\(window\.location\.search\)/);
  assert.match(cases, /canRecordSupport\(/);
  assert.match(read("components/warnings/StudentWarningWorkspace.tsx"), /\? "Hồ sơ này chỉ để xem\." : SUPPORT_BY_OTHERS_TEXT/);
});

test("the signal table drops columns that repeat the viewer's own class", () => {
  assert.deepEqual(signalColumnKeys({ isAdvisor: false, classCount: 10, canViewPhone: true }),
    ["student", "class", "advisor", "level", "signals", "phone", "actions"]);
  assert.deepEqual(signalColumnKeys({ isAdvisor: true, classCount: 1, canViewPhone: true }),
    ["student", "level", "signals", "phone", "actions"]);
  assert.deepEqual(signalColumnKeys({ isAdvisor: true, classCount: 2, canViewPhone: false }),
    ["student", "class", "level", "signals", "actions"]);
});

test("the signal file follows the filters on screen, not the page", () => {
  assert.equal(signalsExportPath({ level: "URGENT", search: " an ", page: 3 }, "xlsx"),
    "/api/v1/academic-warnings/signals/export?level=URGENT&search=an&format=xlsx");
  assert.equal(signalsExportPath({}, "pdf"), "/api/v1/academic-warnings/signals/export?format=pdf");
  const screen = read("components/warnings/EarlySignals.tsx");
  assert.match(screen, /can\("report\.export"\)/);
  assert.match(screen, /signalsExportPath/);
  assert.match(screen, /\bcards\b/);
});

test("the student list can be narrowed to paused students, on screen and in the file", () => {
  const paused = studentListParams({ ...EMPTY_STUDENT_LIST, filterInClass: "suspended" }, true);
  assert.equal(paused.toString(), "status=suspended");
  assert.equal(studentListParams({ ...EMPTY_STUDENT_LIST, filterInClass: "false", search: " an ", filterClass: "K1", filterGender: "Nữ", filterWarning: "red" }, true).toString(),
    "search=an&classStudentId=K1&gender=N%E1%BB%AF&isInClass=false&warningLevel=red");
  assert.equal(studentListParams({ ...EMPTY_STUDENT_LIST, filterWarning: "red" }, false).toString(), "");
  assert.equal(readStudentList("?inClass=suspended").filterInClass, "suspended");
});

test("a student without a current result shows a dash, never zero", () => {
  const base = { isInClass: true, isSuspended: false, cumulativeGpa4: 0, debtCredits: 0 };
  assert.deepEqual(studentRowView(base), { status: "Trong lớp", gpa: "0,00", debt: "0", followed: null });
  assert.deepEqual(studentRowView({ ...base, cumulativeGpa4: null, debtCredits: null }), { status: "Trong lớp", gpa: "—", debt: "—", followed: null });
  assert.deepEqual(studentRowView({ ...base, cumulativeGpa4: 3.456, debtCredits: 12 }), { status: "Trong lớp", gpa: "3,46", debt: "12", followed: null });
  assert.deepEqual(studentRowView({ ...base, isInClass: false }), { status: "Đã rời lớp", gpa: "—", debt: "—", followed: "Đã ngừng theo dõi" });
  assert.deepEqual(studentRowView({ ...base, isSuspended: true }), { status: "Đang nghỉ tạm thời", gpa: "—", debt: "—", followed: "Tạm dừng đánh giá" });
  const list = read("app/(dashboard)/students/page.tsx");
  assert.match(list, /"Đang nghỉ tạm thời"|>Đang nghỉ tạm thời</);
  assert.match(list, /warningTermLabel/);
  assert.match(list, /advisorName/);
  assert.match(list, /\bcards\b/);
});

test("the progress list says who is behind; the figures beside it say by how much, and only an unknown status explains itself", () => {
  assert.deepEqual(progressStatusView("BEHIND", "Thiếu 4 TC"), { label: "Chậm tiến độ", tone: "bad", reason: "" });
  assert.deepEqual(progressStatusView("UNKNOWN", "Chưa đủ dữ liệu"), { label: "Chưa thể kết luận", tone: "unknown", reason: "Chưa đủ dữ liệu" });
  assert.deepEqual(progressStatusView("ON_TRACK", "Đáp ứng"), { label: "Đúng tiến độ", tone: "good", reason: "" });
  const lookup = read("components/training-progress/StudentProgressLookupTab.tsx");
  assert.match(lookup, />Trạng thái</);
  assert.match(lookup, /progressStatusView\(/);
  assert.doesNotMatch(lookup, />Tìm kiếm</);
  assert.match(lookup, /setTimeout\(/);
  assert.match(lookup, /md:hidden/);
});

test("the progress list gives each lecturer question its own column: what is owed, what is short, how far along", () => {
  const base = { progressStatus: "BEHIND" as const, earnedCredits: 118, expectedCredits: 115, missingRequiredCoursesCount: 0, missingRequiredCredits: 0, electiveCreditDeficit: 0,
    benchmarkLabel: "Hết HK7", cohortCode: "K47", studyCohortCode: "K47" };
  assert.equal(owedRequiredText({ ...base, missingRequiredCoursesCount: 3, missingRequiredCredits: 10 }), "3 môn · 10 TC");
  assert.equal(owedRequiredText(base), "0");
  assert.equal(electiveShortText({ ...base, electiveCreditDeficit: 6 }), "6 TC");
  assert.equal(electiveShortText(base), "0");
  assert.equal(electiveShortText({ ...base, electiveCreditDeficit: undefined }), "0");
  assert.equal(earnedVersusPlanText(base), "118 / 115 TC");
  // A student whose status cannot be concluded has no figures to compare, so nothing is shown that looks like zero.
  const unknown = { ...base, progressStatus: "UNKNOWN" as const };
  assert.deepEqual([owedRequiredText(unknown), electiveShortText(unknown), earnedVersusPlanText(unknown)], ["—", "—", "—"]);
  const common = commonMilestone([base, base, { ...base, benchmarkLabel: "Hết HK6" }]);
  assert.equal(common, "Hết HK7");
  assert.equal(commonMilestone([]), "");
  assert.deepEqual(rowNotes(base, common), []);
  assert.deepEqual(rowNotes({ ...base, benchmarkLabel: "Hết HK6" }, common), ["Mốc đánh giá: Hết HK6"]);
  assert.deepEqual(rowNotes({ ...base, cohortCode: "K46", studyCohortCode: "K47" }, common), ["Học theo lịch khóa K47"]);
  assert.deepEqual(rowNotes({ ...base, cohortCode: "K46", studyCohortCode: "K47", benchmarkLabel: "Hết HK6" }, common), ["Học theo lịch khóa K47", "Mốc đánh giá: Hết HK6"]);
  const lookup = read("components/training-progress/StudentProgressLookupTab.tsx");
  for (const heading of ["Nợ HP bắt buộc", "Thiếu TC tự chọn", "Đã đạt / kế hoạch"]) assert.match(lookup, new RegExp(`>${heading}<`));
  assert.match(lookup, /người nợ nhiều nhất xếp đầu/);
  for (const gone of ["Mốc đánh giá</th>", ">Chênh lệch</th>", ">Thao tác</th>"]) assert.doesNotMatch(lookup, new RegExp(gone));
});

test("a table can be read as cards on a phone", () => {
  const table = read("components/ui/DataTable.tsx");
  assert.match(table, /cards\?: boolean/);
  assert.match(table, /md:hidden/);
});

test("the two warning levels have one name each on every screen", () => {
  assert.equal(WARNING_STATE_LABELS.MONITORING, "Cần chú ý");
  assert.equal(warningCardView({ metrics: { warningStudents: { status: "available", value: 5 } }, counts: { red: 2, yellow: 3 } }).caption,
    "2 nguy cơ cao · 3 cần chú ý");
  for (const file of ["app/(dashboard)/dashboard/page.tsx", "app/(dashboard)/students/page.tsx", "app/(dashboard)/students/[id]/page.tsx",
    "components/WarningBadge.tsx", "lib/student-warning-view.ts", "lib/dashboard-cards.ts"]) {
    assert.doesNotMatch(read(file), /Cần lưu ý|Cần theo dõi"|\(Đỏ\)|\(Vàng\)|diện Đỏ| Đỏ · /, file);
  }
});
