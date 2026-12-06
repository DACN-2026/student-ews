import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { termWarningAction } from "../lib/term-warning-action";

test("a finalized term offers a recalculation by name", () => {
  const action = termWarningAction("HK02 2025-2026", true);
  assert.equal(action.button, "Tính lại cảnh báo");
  assert.match(action.confirm, /^Tính lại cảnh báo HK02 2025-2026 /);
  assert.equal(action.done({ scopeCount: 7, failed: 0 }), "Đã tính lại cảnh báo HK02 2025-2026 cho 7 nhóm.");
  assert.equal(action.done({ scopeCount: 7, failed: 2 }), "Còn 2/7 nhóm chưa tính được cảnh báo HK02 2025-2026; bấm “Tính lại cảnh báo” ở học kỳ này.");
});

test("an open term asks to finalize its grades first", () => {
  const action = termWarningAction("HK01 2026-2027", false);
  assert.equal(action.button, "Chốt điểm");
  assert.match(action.confirm, /^Xác nhận đã chốt điểm HK01 2026-2027\?/);
  assert.equal(action.done({ scopeCount: 7, failed: 0 }), "Đã chốt điểm HK01 2026-2027 và đánh giá cảnh báo cho 7 nhóm.");
  assert.equal(action.done({ scopeCount: 7, failed: 1 }), "Đã chốt điểm. Còn 1/7 nhóm chưa tính được cảnh báo HK01 2026-2027; bấm “Tính lại cảnh báo” ở học kỳ này.");
});

test("the term table shows the action as words, not as an icon alone", () => {
  const page = fs.readFileSync("app/(dashboard)/academics/page.tsx", "utf8");
  assert.doesNotMatch(page, /CheckCheck/);
  assert.match(page, /termWarningAction\(/);
});
