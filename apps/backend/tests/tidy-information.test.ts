import assert from "node:assert/strict";
import test from "node:test";
import { decisionTitle } from "../lib/services/decision-title";
import { supportLog, supportStatusName, supportTypeName } from "../lib/services/support-log";

test("a decision the source only calls 'Quyết định khác' is named by its own short text", () => {
  assert.equal(decisionTitle("Quyết định khác", "Cảnh báo học vụ(HK1, 2025-2026)"), "Cảnh báo học vụ (HK1, 2025-2026)");
  assert.equal(decisionTitle("Quyết định khác", "  Trúng tuyển "), "Trúng tuyển");
});

test("a decision keeps its own name when the text cannot stand in for it", () => {
  assert.equal(decisionTitle("Quyết định khác", null), "Quyết định khác");
  assert.equal(decisionTitle("Quyết định khác", "Dòng một\nDòng hai"), "Quyết định khác");
  assert.equal(decisionTitle("Quyết định khác", "Nội dung rất dài ".repeat(8)), "Quyết định khác");
  assert.equal(decisionTitle("Buộc thôi học", "Trúng tuyển"), "Buộc thôi học");
  assert.equal(decisionTitle("", null), "Quyết định");
});

test("support types and statuses are written in Vietnamese", () => {
  assert.equal(supportTypeName("EARLY_WARNING_INTERVENTION"), "Hồ sơ cảnh báo sớm");
  assert.equal(supportTypeName("DIRECT_COUNSELING"), "Tư vấn trực tiếp");
  assert.equal(supportTypeName("SOMETHING_ELSE"), "Ghi chú hỗ trợ");
  assert.equal(supportStatusName("OPEN"), "Chưa xử lý");
  assert.equal(supportStatusName("ESCALATED"), "Đang xử lý");
  assert.equal(supportStatusName("RESOLVED"), "Hoàn tất");
});

const at = (value: string) => new Date(value);
const actions = [
  { id: "case", caseType: "EARLY_WARNING_CASE", actionType: "EARLY_WARNING_INTERVENTION", status: "IN_PROGRESS", note: "", actorName: null, createdAt: at("2026-03-01T01:00:00Z") },
  { id: "old", caseType: "SUPERSEDED_EARLY_WARNING_CASE", actionType: "EARLY_WARNING_INTERVENTION", status: "OPEN", note: "bỏ", actorName: null, createdAt: at("2026-02-01T01:00:00Z") },
  { id: "note", caseType: null, actionType: "REMINDER", status: "OPEN", note: "Đã nhắc nộp bài", actorName: "Cố vấn A", createdAt: at("2026-01-05T02:30:00Z") },
];
const event = (id: string, eventType: string, details: unknown, systemGenerated = false, createdAt = "2026-03-02T03:00:00Z") =>
  ({ id, warningActionId: "case", eventType, details, systemGenerated, actorUserId: systemGenerated ? null : "u1", createdAt: at(createdAt) });

test("the printed support log tells what people did, newest first, without system lines or codes", () => {
  const lines = supportLog(actions, [
    event("1", "CASE_CREATED", {}, true),
    event("2", "WARNING_DETECTED", { businessStatus: "HIGH_RISK" }, true),
    event("3", "STATUS_CHANGED", { from: "OPEN", to: "IN_PROGRESS" }),
    event("4", "INTERVENTION_RECORDED", { interventionType: "CONTACT", occurredAt: "2026-03-02T02:00:00Z", content: "Gọi điện", note: "Gọi điện", result: null, nextFollowUpAt: null }, false, "2026-03-02T04:00:00Z"),
  ], new Map([["u1", "Cố vấn A"]]));
  const text = lines.map(line => `${line.title}|${line.detail}`);
  assert.deepEqual(text, [
    "Hồ sơ cảnh báo sớm · Đang xử lý|",
    "02/03/2026 11:00 · Ghi nhận hỗ trợ · Cố vấn A|Liên hệ sinh viên · Thực hiện 02/03/2026 09:00 · Gọi điện",
    "02/03/2026 10:00 · Đổi trạng thái · Cố vấn A|Chưa xử lý → Đang xử lý",
    "05/01/2026 09:30 · Nhắc nhở · Chưa xử lý · Cố vấn A|Đã nhắc nộp bài",
  ]);
  assert.ok(!text.some(line => /[A-Z]{3,}_|OPEN|IN_PROGRESS/.test(line)), text.join("\n"));
});

test("a case nobody has acted on says so", () => {
  const lines = supportLog([actions[0]], [event("1", "CASE_CREATED", {}, true)], new Map());
  assert.deepEqual(lines.map(line => [line.title, line.detail]), [["Hồ sơ cảnh báo sớm · Đang xử lý", "Chưa ghi nhận hoạt động hỗ trợ."]]);
});

test("a student without support history has no lines", () => {
  assert.deepEqual(supportLog([actions[1]], [], new Map()), []);
});
