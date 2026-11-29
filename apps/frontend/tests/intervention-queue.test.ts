import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { advisorGapText, advisorText, closeResultText, followUpText, interventionPeriodText } from "../lib/intervention-queue";

test("a class without an advisor is said to be unassigned", () => {
  assert.equal(advisorText(null), "Chưa phân công");
  assert.equal(advisorText("Cố vấn Thử"), "Cố vấn Thử");
});

test("a bulk close reports what was closed and why the rest were kept", () => {
  assert.equal(closeResultText({ closed: ["a", "b"], skipped: [] }), "Đã đóng 2 hồ sơ.");
  assert.equal(closeResultText({ closed: ["a", "b"], skipped: [{ reason: "Sinh viên còn cảnh báo." }] }),
    "Đã đóng 2 hồ sơ. Bỏ qua 1: Sinh viên còn cảnh báo.");
  assert.equal(closeResultText({ closed: [], skipped: [{ reason: "Không có quyền." }, { reason: "Không có quyền." }] }),
    "Đã đóng 0 hồ sơ. Bỏ qua 2: Không có quyền.");
});

test("classes without an advisor are counted and named", () => {
  assert.equal(advisorGapText([]), null);
  assert.equal(advisorGapText([{ classCode: "A", studentCount: 10 }, { classCode: "B", studentCount: 5 }]),
    "2 lớp chưa có cố vấn (15 sinh viên): A, B.");
});

test("the queue shows reasons and advisors, and the assignment link opens its tab", () => {
  const reports = fs.readFileSync("app/(dashboard)/reports/page.tsx", "utf8");
  for (const title of ["Lý do", "Cố vấn"]) assert.match(reports, new RegExp(`title: "${title}"`));
  assert.match(reports, /href=\{`tel:\$\{record\.phone\}`\}/);
  assert.doesNotMatch(reports, /Phạm vi phụ trách/);
  assert.match(reports, /href="\/rbac\?tab=advisors"/);
  assert.match(fs.readFileSync("app/(dashboard)/rbac/page.tsx", "utf8"), /URLSearchParams\(window\.location\.search\)\.get\("tab"\)/);
});

test("the queue shows a follow-up date only on a case that has one", () => {
  assert.equal(followUpText(null), null);
  assert.equal(followUpText("2026-10-12T05:00:00Z"), "Theo dõi tiếp: 12/10/2026");
  const reports = fs.readFileSync("app/(dashboard)/reports/page.tsx", "utf8");
  assert.doesNotMatch(reports, /title: "Cập nhật"|title: "Theo dõi tiếp"|Học kỳ hoàn tất/);
  assert.match(reports, /followUpText\(/);
});

test("an unreadable follow-up date prints nothing, and the day is the Vietnamese one", () => {
  assert.equal(followUpText("not-a-date"), null);
  assert.equal(followUpText("2026-01-04T18:00:00.000Z"), "Theo dõi tiếp: 05/01/2026");
});

test("a past term whose cases moved on says so instead of counting zero students at risk", () => {
  assert.deepEqual(interventionPeriodText("HK01 (2024-2025)", 0, 324), {
    empty: true,
    text: "Không còn hồ sơ hiện hành nào tính theo HK01 (2024-2025): các sinh viên đã được đánh giá lại ở học kỳ sau. Đang có 324 hồ sơ hiện hành ở học kỳ khác.",
  });
  assert.deepEqual(interventionPeriodText("HK02 (2025-2026)", 12, 0), {
    empty: false,
    text: "12 hồ sơ hiện hành (mỗi sinh viên một hồ sơ) có lần đánh giá mới nhất ở HK02 (2025-2026).",
  });
  assert.equal(interventionPeriodText("HK02 (2025-2026)", 0, 0).text, "Chưa có hồ sơ hỗ trợ nào đang mở.");
  const reports = fs.readFileSync("app/(dashboard)/reports/page.tsx", "utf8");
  assert.doesNotMatch(reports, /\{summary\.studentCount\} sinh viên có nguy cơ/);
});

test("a summer term still loads the counts that do not belong to a term", () => {
  const reports = fs.readFileSync("app/(dashboard)/reports/page.tsx", "utf8");
  assert.doesNotMatch(reports, /if \(!termId\) return;/);
});
