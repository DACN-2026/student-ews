import assert from "node:assert/strict";
import test from "node:test";
import { decisionKindLabel, decisionTermLabel } from "../lib/decision-label";

test("a decision that is not a warning is never presented as a reward", () => {
  assert.equal(decisionKindLabel(true), "Cảnh báo học vụ");
  assert.equal(decisionKindLabel(false), "Khác");
  assert.equal(decisionKindLabel(undefined), "Khác");
});

test("an appeal, a withdrawal and a named type are read from what the School wrote", () => {
  assert.equal(decisionKindLabel(true, { fullText: "Cảnh báo học vụ(HK 2, 2024-2025 - Cứu xét HKI, 2025-2026)" }), "Cảnh báo học vụ, có cứu xét");
  assert.equal(decisionKindLabel(false, { fullText: "Cảnh báo học vụ(Cứu xét HK2, 2025-2026)" }), "Cứu xét");
  assert.equal(decisionKindLabel(false, { fullText: "[Xóa quyết định 1661/TB-ÐHÐL_26102023]" }), "Xóa quyết định");
  assert.equal(decisionKindLabel(false, { decisionTypeName: "Nghỉ học tạm thời" }), "Nghỉ học tạm thời");
  assert.equal(decisionKindLabel(false, { decisionTypeName: "Quyết định khác" }), "Khác");
});

test("a decision shows the term it applies to, as the server sends it", () => {
  assert.equal(decisionTermLabel("HK01", "2023-2024"), "HK01 2023-2024");
  assert.equal(decisionTermLabel("HK02", null), "HK02");
  assert.equal(decisionTermLabel("", ""), "—");
});
