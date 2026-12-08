import assert from "node:assert/strict";
import test from "node:test";
import { warningOutdatedThresholdNote, warningReasonSummary, warningSequenceMetric, warningThresholdLabel, type ProfileWarningReason } from "../lib/student-warning-view";

const reason = (ruleCode: string, details: Record<string, unknown>): ProfileWarningReason =>
  ({ reasonCode: ruleCode, severity: "medium", title: null, details: { ruleCode, ...details } });

test("a near-threshold cumulative GPA is shown as the band above the regulation threshold", () => {
  assert.equal(warningThresholdLabel(reason("QD600_CUMULATIVE_GPA_NEAR_THRESHOLD", { observedValue: 1.43, thresholdValue: 1.4, margin: 0.2 })), "từ 1,40 đến dưới 1,60");
  assert.equal(warningThresholdLabel(reason("QD600_CUMULATIVE_GPA_NEAR_THRESHOLD", { thresholdValue: "1.8", margin: "0.2" })), "từ 1,80 đến dưới 2,00");
  assert.equal(warningThresholdLabel(reason("QD600_CUMULATIVE_GPA_BY_YEAR", { thresholdValue: 1.4, margin: null })), "< 1,40");
});

const explanation = (counted: string) => `Chuỗi cảnh báo: ${counted}. QĐ600 Điều 18 khoản 2(a) nêu quá 2 lần liên tiếp (từ 3). Từ 2 kỳ cần ưu tiên hỗ trợ.`;
const sequence = (counted: string, extra: Record<string, unknown> = {}) =>
  reason("ACADEMIC_WARNING_SEQUENCE_REVIEW", { observedValue: 3, thresholdValue: 3, explanation: explanation(counted), ...extra });

test("a warning sequence keeps decided and expected warnings apart", () => {
  assert.equal(warningSequenceMetric(sequence("2 lần theo quyết định + 1 dự kiến (hệ thống tính, chưa phải quyết định)")), "2 theo quyết định + 1 dự kiến");
  assert.equal(warningSequenceMetric(sequence("0 lần theo quyết định + 1 dự kiến (hệ thống tính, chưa phải quyết định)")), "1 dự kiến");
  assert.equal(warningSequenceMetric(sequence("2 lần theo quyết định")), "2 theo quyết định");
  assert.equal(warningSequenceMetric(sequence("2 lần theo quyết định; 1 dự kiến (hệ thống tính, chưa phải quyết định) chưa cộng dồn vì còn kỳ chưa đủ căn cứ ở giữa")), "2 theo quyết định; 1 dự kiến chưa cộng dồn");
  assert.equal(warningSequenceMetric(sequence("chưa đủ căn cứ")), null);
  assert.equal(warningSequenceMetric(reason("QD600_TERM_GPA", { explanation: explanation("2 lần theo quyết định") })), null);
});

test("a reason saved under an older threshold shows the current one and asks for a new evaluation", () => {
  const outdated = sequence("2 lần theo quyết định + 1 dự kiến (hệ thống tính, chưa phải quyết định)", { currentThresholdValue: 2 });
  assert.equal(warningThresholdLabel(outdated), "từ 2 kỳ liên tiếp");
  assert.equal(warningOutdatedThresholdNote(outdated), "Kết quả này được lưu theo mốc cũ (từ 3 kỳ liên tiếp). Cần chạy lại đánh giá cảnh báo để cập nhật.");
  assert.equal(warningReasonSummary(outdated), "Chuỗi cảnh báo: 2 lần theo quyết định + 1 dự kiến (hệ thống tính, chưa phải quyết định).");
  const current = sequence("2 lần theo quyết định", { thresholdValue: 2 });
  assert.equal(warningOutdatedThresholdNote(current), null);
  assert.match(warningReasonSummary(current), /Từ 2 kỳ cần ưu tiên hỗ trợ/);
});

test("the reason card uses the sequence count and the outdated note", async () => {
  const source = (await import("node:fs")).readFileSync("components/warnings/WarningCaseReasons.tsx", "utf8");
  // The row's figure is warningMetric, which counts a sequence the same way.
  assert.ok(source.includes("reasonGroups(reasons, termLabel)"));
  assert.ok((await import("node:fs")).readFileSync("lib/warning-reason-groups.ts", "utf8").includes("warningReasonRow(reason)"));
  assert.ok(source.includes("warningOutdatedThresholdNote(reason)"));
});

test("the sequence rule text states when two consecutive warnings apply", async () => {
  const { getLegalInfo } = await import("../lib/warning-rule-details");
  const { summary } = getLegalInfo(sequence("2 lần theo quyết định"));
  assert.match(summary, /từ 2 học kỳ liên tiếp.*từ HKII 2024–2025/);
  assert.doesNotMatch(summary, /riêng K45–K48/);
});
