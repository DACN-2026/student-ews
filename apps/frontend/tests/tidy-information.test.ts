import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { academicsTitle, classLabel, planStatusLabel } from "../lib/academic-labels";
import { decisionKindLabel, decisionSummary, decisionTermLabel } from "../lib/decision-label";
import { hasConductScore, profileTabs } from "../lib/student-profile";
import { shortTerm } from "../lib/term-choice";
import { formatHistoryDate } from "../lib/warning-history";

const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("a term is written one way, whether the source gives a code or a number", () => {
  assert.equal(shortTerm("HK02", "2025-2026"), "HK02 2025-2026");
  assert.equal(shortTerm(2, "2025-2026"), "HK02 2025-2026");
  assert.equal(shortTerm("1", null), "HK01");
  assert.equal(shortTerm(null, "2025-2026"), "2025-2026");
  assert.equal(shortTerm(null, null), "—");
  assert.equal(shortTerm("", "", "Chưa rõ kỳ"), "Chưa rõ kỳ");
  assert.equal(decisionTermLabel("3", "2024-2025"), "HK03 2024-2025");
});

test("a decision that is not a warning is simply 'Khác'", () => {
  assert.equal(decisionKindLabel(false), "Khác");
  assert.equal(decisionSummary("Cảnh báo học vụ (HK1, 2025-2026)", "Cảnh báo học vụ(HK1, 2025-2026)"), "");
  assert.equal(decisionSummary("Trúng tuyển", null), "");
  assert.equal(decisionSummary("Buộc thôi học", "Do quá thời gian đào tạo "), "Do quá thời gian đào tạo");
});

test("a conduct term shows only when it carries a score", () => {
  const empty = { self: null, class: null, department: null, recognized: null, sourceTemporary: null };
  assert.equal(hasConductScore({ scores: empty }), false);
  assert.equal(hasConductScore({ scores: { ...empty, recognized: 0 } }), true);
  assert.equal(hasConductScore({ scores: { ...empty, sourceTemporary: 80 } }), true);
});

test("profile tabs carry no numbers and the fee tab appears only when there is something to show", () => {
  const can = () => true;
  const labels = (input: Partial<Parameters<typeof profileTabs>[0]>) =>
    profileTabs({ can, feeCount: 0, feeFailed: false, activeTab: "overview", warningFlag: false, ...input }).map(tab => tab.label);
  assert.deepEqual(labels({}), ["Tổng quan", "Rèn luyện", "Bảng điểm", "Quyết định", "Cảnh báo học vụ"]);
  assert.ok(labels({ feeCount: 1 }).includes("Chính sách học phí"));
  assert.ok(labels({ feeFailed: true }).includes("Chính sách học phí"));
  assert.ok(labels({ activeTab: "fee_policies" }).includes("Chính sách học phí"));
  assert.deepEqual(labels({ can: (permission: string) => permission === "student.read" }), ["Tổng quan", "Rèn luyện"]);
  assert.equal(profileTabs({ can, feeCount: 0, feeFailed: false, activeTab: "overview", warningFlag: true }).at(-1)?.badge, "!");
});

test("a date without a time of day is shown without one", () => {
  assert.equal(formatHistoryDate("2025-10-01"), "01/10/2025");
  assert.equal(formatHistoryDate("2025-10-01T00:00:00.000Z"), "01/10/2025");
  assert.match(formatHistoryDate("2025-10-01T08:30:00.000Z"), /\d{2}:\d{2}/);
});

test("classes, plan states and the academics heading read plainly", () => {
  assert.equal(classLabel("CTK46A", "CTK46A"), "CTK46A");
  assert.equal(classLabel("A1", "Lớp A"), "A1 - Lớp A");
  assert.equal(classLabel("A1", null), "A1");
  assert.deepEqual(["draft", "locked", "archived", "other"].map(planStatusLabel), ["Bản nháp", "Đã khóa", "Lưu trữ", "Chưa xác định"]);
  assert.equal(academicsTitle(true), "Quản trị Đào tạo & Khung Chương trình");
  assert.equal(academicsTitle(false), "Đào tạo & Khung Chương trình");
});

test("the academics pages invent nothing and drop what the School does not give", () => {
  const page = source("app/(dashboard)/academics/page.tsx");
  const program = source("app/(dashboard)/academics/training-programs/[id]/page.tsx");
  for (const text of [page, program]) assert.doesNotMatch(text, /\|\| 42|"Công nghệ Thông tin"|\|\| "Đại học|"Chính quy"|\|\| "HK01"/);
  assert.doesNotMatch(page, /Thời gian tạo|t\.status|y\.status/);
  assert.match(page, /advisorName/);
  assert.match(page, /classLabel\(/);
});

test("screens use plain words for saved results and rules", () => {
  const verification = source("components/warnings/WarningVerification.tsx");
  assert.match(verification, /Đúng với số liệu kỳ xét/);
  assert.match(verification, /Số liệu đã thay đổi sau khi đánh giá/);
  assert.match(verification, /Chưa kiểm tra xong/);
  assert.doesNotMatch(verification, /kết quả đã lưu|kết quả cảnh báo đã lưu/i);
  assert.doesNotMatch(source("components/warnings/WarningTermGpaCard.tsx"), /kết quả (học kỳ )?đã lưu/i);
  assert.doesNotMatch(source("app/(dashboard)/reports/page.tsx"), /Legacy|Đánh giá một phần/);
});

test("the profile drops counters and numbering; other pages drop what a role cannot open", () => {
  const profile = source("app/(dashboard)/students/[id]/page.tsx");
  assert.doesNotMatch(profile, /Số lượt học phần đã tải|"\d\. |Đợt tiến độ chuẩn/);
  assert.match(profile, /Theo đợt đánh giá/);
  assert.doesNotMatch(source("app/(dashboard)/rbac/page.tsx"), /Chưa có email|chế độ chính sách"/);
  assert.match(source("app/(dashboard)/dashboard/page.tsx"), /can\("graduation\.read"\)/);
});
