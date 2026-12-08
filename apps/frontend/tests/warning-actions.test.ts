import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { replaceConfirmText, type AdvisorAssignments } from "../lib/advisor-assignment";
import { EMPTY_QUEUE_FILTERS, queueApiQuery, queueFiltersFromSearch, queueFiltersToSearch, sortClasses } from "../lib/warning-queue";

const read = (file: string) => fs.readFileSync(file, "utf8");
const queue = read("components/warnings/WarningQueueTab.tsx");
const reports = read("app/(dashboard)/reports/page.tsx");

test("the way back from one class goes to the class list", () => {
  assert.match(queue, /onClick=\{onBackToClasses\}[^>]*>← Danh sách lớp<\/button>/);
  assert.match(reports, /onBackToClasses=\{\(\) => changeTab\("classes"\)\}/);
});

test("replacing or removing an advisor is asked first; filling an empty class is not", () => {
  const data: AdvisorAssignments = {
    classes: [{ classId: "a", classCode: "ITK46A", studentCount: 3, advisorUserId: "u1", advisorName: "Cô An" },
      { classId: "b", classCode: "ITK46B", studentCount: 2, advisorUserId: null, advisorName: null }],
    advisors: [{ id: "u2", username: "binh", fullName: "Thầy Bình", classCodes: [] }],
  };
  assert.equal(replaceConfirmText(data, "a", "u2"), "Thay Cô An bằng Thầy Bình cho lớp ITK46A?");
  assert.equal(replaceConfirmText(data, "a", null), "Bỏ Cô An khỏi lớp ITK46A?");
  assert.equal(replaceConfirmText(data, "b", "u2"), null);
});

test("the assignment dialog says that a choice was saved and has a button to finish", () => {
  const dialog = read("components/warnings/AdvisorAssignmentDialog.tsx");
  assert.match(dialog, /Đã lưu/);
  assert.match(dialog, />Xong<\/button>/);
  assert.match(dialog, /Chọn xong là lưu ngay/);
});

test("the class table can be put in order by any of its columns", () => {
  const row = (classCode: string, decided: number, highRisk: number, monitoring: number, contacted: number, total: number) =>
    ({ classId: classCode, classCode, decided, expected: 0, highRisk, verifyRequired: 0, monitoring, contacted, total });
  const rows = [row("B", 0, 5, 1, 0, 9), row("A", 2, 1, 7, 8, 8), row("C", 1, 3, 2, 1, 3)];
  const codes = (key: Parameters<typeof sortClasses>[1]) => sortClasses(rows, key).map(item => item.classCode).join("");
  assert.equal(codes(""), "BAC");
  assert.equal(codes("code"), "ABC");
  assert.equal(codes("dismissal"), "ACB");
  assert.equal(codes("high"), "BCA");
  assert.equal(codes("monitoring"), "ACB");
  assert.equal(codes("notContacted"), "BCA");
  assert.match(read("components/warnings/WarningClassesTab.tsx"), /aria-sort=/);
});

test("the student list can also be read by class and name, and the address keeps the choice", () => {
  const filters = queueFiltersFromSearch("tab=queue&sort=class");
  assert.equal(filters.sort, "class");
  assert.equal(queueFiltersToSearch(filters, "tab=queue").get("sort"), "class");
  assert.match(queueApiQuery(filters, "", 20), /(^|&)sort=class(&|$)/);
  assert.equal(queueFiltersFromSearch("sort=anything").sort, "");
  assert.doesNotMatch(queueApiQuery(EMPTY_QUEUE_FILTERS, "", 20), /sort=/);
  assert.match(queue, />Cần liên hệ trước<\/option>/);
});

test("a phone number is plain text: no call link, no copy or Zalo button", () => {
  // The row, the panel of a warned student and the panel of a student with this term's items only.
  assert.equal((queue.match(/<PhoneNumber /g) ?? []).length, 3);
  assert.match(queue, /function PhoneNumber\(\{ phone \}: \{ phone: string \}\) \{\s*return <span [^>]*>\{phone\}<\/span>;/);
  assert.doesNotMatch(queue, /tel:|zalo\.me|Mở Zalo|Sao chép/);
});

test("results computed under older rules are announced on the warning page itself", () => {
  assert.match(reports, /summary\?\.outdatedResults &&/);
  assert.match(reports, /outdatedNotice\(summary\.outdatedResults\.label, null\)\.message/);
  assert.match(reports, /can\("academic_warning\.policy\.manage"\)\s*\? <Link href=\{WARNING_TAB_HREF\}/);
});

test("every term of the warning trend keeps its name on a narrow screen", () => {
  assert.match(reports, /<XAxis dataKey="term" tick=\{TermTick\} interval=\{0\} height=\{40\}/);
});

test("the trend hover says once how many students the term assessed", () => {
  assert.match(reports, /<span>Được đánh giá<\/span>/);
  assert.doesNotMatch(reports, /Đủ dữ liệu phân loại|Có dữ liệu trong kỳ/);
});
