import assert from "node:assert/strict";
import test from "node:test";
import { createAcademicWarningCapabilitySnapshot, createQd600StudentCapabilityData, type AssessmentTermCourseAttempt } from "../lib/services/academic-warning-capabilities";
import { createQd600PolicyDefinition } from "../lib/services/academic-warning-policy";
import { evaluateQd600Article18, QD600_RULE_ENGINE_VERSION } from "../lib/services/academic-warning-qd600-rules";
import recorded from "./fixtures/warning-rule-version.json";
import { ruleFingerprint } from "../scripts/warning-rule-fingerprint.cjs";

const course = (offeringId: string, credits: number, outcome: "failed" | "passed" | "pending"): AssessmentTermCourseAttempt => ({
  offeringId, academicTermId: "term", credits, scoreStatus: outcome === "pending" ? "pending" : "graded",
  hasFinalGrade: outcome !== "pending", isPass: outcome === "pending" ? null : outcome === "passed",
});

function ratioRule(attempts: AssessmentTermCourseAttempt[]) {
  const result = evaluateQd600Article18({
    policyDefinition: createQd600PolicyDefinition(), capabilities: createAcademicWarningCapabilitySnapshot(),
    capabilityData: createQd600StudentCapabilityData({ assessmentTermId: "term", cumulativeCredits: 70, isFirstMainSemester: false, attempts }),
    termGpa4: 2, cumulativeGpa4: 2, termKind: "MAIN",
    trainingProgress: { creditDeficit: 0, dataStatus: "COMPLETE", reasonCode: null, runId: "progress" },
  });
  return { result, rule: result.rules.find(rule => rule.ruleCode === "QD600_FAILED_CREDIT_RATIO")! };
}

test("failed credits already above half breach Article 18 while other courses still await results", () => {
  const { result, rule } = ratioRule([course("a", 6, "failed"), course("b", 4, "pending")]);
  assert.equal(rule.evaluationStatus, "EVALUATED");
  assert.equal(rule.isThresholdBreached, true);
  assert.equal(rule.dataStatus, "PARTIAL");
  assert.equal(rule.observedValue, 0.6);
  assert.match(rule.explanation, /Ít nhất 60%/);
  assert.equal(result.businessStatus, "HIGH_RISK");
});

test("exactly half failed with a course still awaiting results stays unresolved", () => {
  const { rule } = ratioRule([course("a", 5, "failed"), course("b", 5, "pending")]);
  assert.equal(rule.evaluationStatus, "NOT_EVALUATED");
  assert.equal(rule.observedValue, null);
});

test("an unreliable credit total never concludes the failed ratio", () => {
  const conflicting = ratioRule([course("a", 6, "failed"), course("b", 4, "failed"), course("b", 20, "passed")]);
  assert.equal(conflicting.rule.evaluationStatus, "NOT_EVALUATED");
  const invalid = ratioRule([course("a", 6, "failed"), course("b", -1, "passed")]);
  assert.equal(invalid.rule.evaluationStatus, "NOT_EVALUATED");
});

// A stored result is reused while its engine version matches. A rule edited under the old version stays invisible.
test("a change to the warning rules is recorded together with the engine version", () => {
  assert.deepEqual({ engineVersion: QD600_RULE_ENGINE_VERSION, fingerprint: ruleFingerprint() }, recorded,
    "Quy tắc cảnh báo đã đổi. Nếu kết quả có thể khác, tăng QD600_RULE_ENGINE_VERSION; rồi ghi lại dấu vân tay (node scripts/warning-rule-fingerprint.cjs) vào tests/fixtures/warning-rule-version.json.");
});
