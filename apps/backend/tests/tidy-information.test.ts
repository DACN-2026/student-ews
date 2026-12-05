import assert from "node:assert/strict";
import test from "node:test";
import { decisionTitle } from "../lib/services/decision-title";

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

