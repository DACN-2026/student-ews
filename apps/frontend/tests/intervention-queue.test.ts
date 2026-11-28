import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { advisorGapText, advisorText, closeResultText } from "../lib/intervention-queue";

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
  for (const title of ["Lý do", "Cố vấn", "Số điện thoại"]) assert.match(reports, new RegExp(`title: "${title}"`));
  assert.doesNotMatch(reports, /Phạm vi phụ trách/);
  assert.match(reports, /href="\/rbac\?tab=advisors"/);
  assert.match(fs.readFileSync("app/(dashboard)/rbac/page.tsx", "utf8"), /URLSearchParams\(window\.location\.search\)\.get\("tab"\)/);
});
