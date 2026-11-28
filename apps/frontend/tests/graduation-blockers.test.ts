import assert from "node:assert/strict";
import test from "node:test";
import { blockerSummary } from "../lib/graduation-blockers";

const course = (code: string, courseCode: string, semesterNo: number, extra: object = {}) =>
  ({ code, courseCode, courseName: `Học phần ${courseCode}`, semesterNo, ...extra });
const elective = { code: "MISSING_ELECTIVE_CREDITS" };
const text = (reasons: object[], missingElectiveCredits = 0, pendingResultCourses = 0) =>
  blockerSummary({ reasons: reasons as never, missingElectiveCredits, pendingResultCourses });

test("the column names what blocks first, two items at most", () => {
  assert.equal(text([{ ...course("MISSING_REQUIRED_COURSE", "D", 9), courseName: "Đồ án tốt nghiệp" }, elective], 4),
    "Đồ án tốt nghiệp; thiếu 4 tín chỉ tự chọn");
  assert.equal(text([course("MISSING_REQUIRED_COURSE", "A", 9), course("FAILED_COURSE", "B", 7, { isMandatory: true }), elective], 4, 1),
    "Học phần B; Học phần A và 2 mục khác");
});

test("a student only waiting for grades is not told credits are missing", () => {
  assert.equal(text([course("PENDING_REQUIRED_COURSE", "A", 9), { code: "PENDING_ELECTIVE_CREDITS" }], 3, 2), "Chờ điểm 2 học phần");
});

test("a retaken course and a failed elective do not block by name", () => {
  assert.equal(text([course("FAILED_COURSE", "A", 7, { isMandatory: true }), course("PENDING_REQUIRED_COURSE", "A", 7)], 0, 1), "Chờ điểm 1 học phần");
  assert.equal(text([course("FAILED_COURSE", "E", 7, { isMandatory: false })]), "—");
});

test("a saved elective total that may include awaited results is not all called missing", () => {
  assert.equal(text([course("MISSING_REQUIRED_COURSE", "A", 9), elective], 6, 2), "Học phần A; chưa tích lũy 6 tín chỉ tự chọn và 1 mục khác");
  assert.equal(text([elective], 6, 1), "Chưa tích lũy 6 tín chỉ tự chọn; chờ điểm 1 học phần");
  assert.equal(text([elective], 0, 1), "Thiếu tín chỉ tự chọn; chờ điểm 1 học phần");
});

test("the elective lines of an older result count once", () => {
  assert.equal(text([elective, elective, { code: "ELECTIVE_CREDITS", result: "FAIL" }], 4), "Thiếu 4 tín chỉ tự chọn");
  assert.equal(text([{ code: "ELECTIVE_CREDITS", result: "FAIL" }], 0), "Thiếu tín chỉ tự chọn");
});

test("other conditions are named, credit totals only when nothing else explains them", () => {
  assert.equal(text([{ code: "NATIONAL_DEFENSE", result: "FAIL" }, { code: "TOTAL_CREDITS", result: "FAIL" }]), "Chưa đạt GDQP-AN");
  assert.equal(text([{ code: "TOTAL_CREDITS", result: "FAIL" }]), "Chưa đủ tín chỉ tích lũy");
  assert.equal(text([{ code: "PHYSICAL_EDUCATION", result: "PENDING" }]), "Chờ xác nhận Giáo dục thể chất");
  assert.equal(text([{ code: "UNKNOWN_REQUIREMENT", result: "NOT_AVAILABLE" }]), "Cần kiểm tra điều kiện");
  assert.equal(blockerSummary({ reasons: null }), "—");
});
