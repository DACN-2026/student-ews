import assert from "node:assert/strict";
import test from "node:test";
import { decisionKindLabel, decisionTermLabel } from "../lib/decision-label";

test("a decision that is not a warning is never presented as a reward", () => {
  assert.equal(decisionKindLabel(true), "⚠️ Cảnh báo học vụ");
  assert.equal(decisionKindLabel(false), "Quyết định khác");
  assert.equal(decisionKindLabel(undefined), "Quyết định khác");
});

test("a decision shows the term it applies to, as the server sends it", () => {
  assert.equal(decisionTermLabel("HK01", "2023-2024"), "HK01 2023-2024");
  assert.equal(decisionTermLabel("HK02", null), "HK02");
  assert.equal(decisionTermLabel("", ""), "—");
});
