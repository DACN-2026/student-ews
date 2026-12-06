import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { DISMISSAL_DECIDED_MARK, DISMISSAL_EXPECTED_MARK, dismissalStanding } from "../lib/services/warning-dismissal";

const sequence = (explanation: string, code = "ACADEMIC_WARNING_SEQUENCE_REVIEW") => ({ reasonCode: code, details: { ruleCode: code, explanation, isThresholdBreached: true } });

test("a chain the School's decisions reach is told apart from one that only counts the expected term", () => {
  assert.equal(dismissalStanding([sequence("Chuỗi cảnh báo: 2 lần theo quyết định. TB 1270. Thuộc diện buộc thôi học, cần xét.")]), "DECIDED");
  assert.equal(dismissalStanding([sequence("Chuỗi cảnh báo: 1 lần theo quyết định + 1 dự kiến (hệ thống tính, chưa phải quyết định). Dự kiến thuộc diện buộc thôi học nếu tính cả kỳ chưa có quyết định.")]), "EXPECTED");
});

test("a chain below the dismissal line, or another rule, is not in the group", () => {
  assert.equal(dismissalStanding([sequence("Chuỗi cảnh báo: 1 lần theo quyết định. Từ 2 kỳ cần ưu tiên hỗ trợ.")]), null);
  assert.equal(dismissalStanding([sequence("Thuộc diện buộc thôi học, cần xét.", "EARLY_NO_REGISTRATION")]), null);
  assert.equal(dismissalStanding([]), null);
});

test("the marks are the words the standing rules write", () => {
  const rules = fs.readFileSync(path.join(__dirname, "../lib/services/academic-standing-rules.ts"), "utf8");
  assert.ok(rules.includes(DISMISSAL_DECIDED_MARK));
  assert.ok(rules.includes(DISMISSAL_EXPECTED_MARK));
});
