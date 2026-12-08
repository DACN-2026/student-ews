import assert from "node:assert/strict";
import test from "node:test";
import { warningSequenceText, type StudentWarningSequenceView } from "../lib/warning-sequence";

const view = (sequence: object | null, over: Partial<StudentWarningSequenceView> = {}): StudentWarningSequenceView => ({
  sequence: sequence && { official: 0, provisional: 0, level: 0, status: "NONE", endTermOutcome: null, threshold: 2, ...sequence } as StudentWarningSequenceView["sequence"],
  lastIssuedTermLabel: "HK01 2025-2026", evaluatedTermLabel: "HK02 2025-2026", insufficientTermLabels: [], appealedTermLabels: [], ...over });

test("decided and provisional warnings stay distinguishable", () => {
  const text = warningSequenceText(view({ official: 2, provisional: 1, level: 3, status: "DISMISSAL_RISK", endTermOutcome: "BREACHED" }));
  assert.equal(text.headline, "2 lần theo quyết định + 1 dự kiến");
  assert.equal(text.badge, "Cần xét thôi học (chưa phải quyết định thôi học)");
  assert.ok(text.notes.includes("HK02 2025-2026: hệ thống tính chạm tiêu chí Điều 18. Dự kiến, chưa phải quyết định."));
});

test("a term without breach keeps history and says the current streak is zero", () => {
  const text = warningSequenceText(view({ official: 2, endTermOutcome: "NOT_BREACHED" }));
  assert.equal(text.headline, "2 lần theo quyết định");
  assert.equal(text.badge, null);
  assert.ok(text.notes.includes("HK02 2025-2026: hệ thống tính không chạm tiêu chí Điều 18, chưa có quyết định. Chuỗi hiện tại: 0."));
});

test("missing evidence is never shown as zero", () => {
  assert.equal(warningSequenceText(view(null)).headline, "Chưa đủ căn cứ");
  const unknown = warningSequenceText(view({ endTermOutcome: "UNRESOLVED" }, { insufficientTermLabels: ["HK02 2025-2026"] }));
  assert.equal(unknown.headline, "Chưa đủ căn cứ");
  assert.ok(unknown.notes.includes("HK02 2025-2026: chưa đủ căn cứ."));
  assert.equal(warningSequenceText(view({ endTermOutcome: "NOT_BREACHED" })).headline, "Không có cảnh báo liên tiếp");
  assert.ok(warningSequenceText(view({ official: 1, level: 1 }, { appealedTermLabels: ["HK01 2025-2026"] })).notes.includes("Có quyết định cứu xét ở HK01 2025-2026; số lần cảnh báo không đổi."));
});

test("a provisional term after a gap is not added to the decided count", () => {
  const text = warningSequenceText(view({ official: 2, provisional: 1, level: 1, endTermOutcome: "BREACHED" }, { insufficientTermLabels: ["HK01 2025-2026"] }));
  assert.equal(text.headline, "2 lần theo quyết định; 1 dự kiến chưa cộng dồn");
  assert.ok(text.notes.includes("Còn kỳ chưa đủ căn cứ ở giữa nên dự kiến không cộng vào chuỗi."));
});

test("the badge says whether the School's decisions alone reach the line", () => {
  const read = (sequence: object) => warningSequenceText(view({ status: "DISMISSAL_RISK", endTermOutcome: "BREACHED", ...sequence }));
  const decided = read({ official: 2, level: 2, threshold: 2 });
  assert.equal(decided.badge, "Cần xét thôi học (chưa phải quyết định thôi học)");
  assert.ok(decided.notes.includes("Mốc đang áp dụng: từ 2 học kỳ liên tiếp (Thông báo 1270)."));
  assert.equal(read({ official: 1, provisional: 1, level: 2, threshold: 2 }).badge, "Có thể bị xét thôi học (chưa phải quyết định thôi học)");
  assert.ok(read({ official: 3, level: 3, threshold: 3 }).notes.includes("Mốc đang áp dụng: từ 3 học kỳ liên tiếp (Quyết định 600)."));
  const none = warningSequenceText(view({ endTermOutcome: "NOT_BREACHED", threshold: 2 }));
  assert.ok(!none.notes.some(note => note.startsWith("Mốc đang áp dụng")));
});
