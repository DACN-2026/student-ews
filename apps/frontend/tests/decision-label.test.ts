import assert from "node:assert/strict";
import test from "node:test";
import { decisionKindLabel } from "../lib/decision-label";

test("a decision that is not a warning is never presented as a reward", () => {
  assert.equal(decisionKindLabel(true), "⚠️ Cảnh báo học vụ");
  assert.equal(decisionKindLabel(false), "Quyết định khác");
  assert.equal(decisionKindLabel(undefined), "Quyết định khác");
});
