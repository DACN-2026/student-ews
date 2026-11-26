import assert from "node:assert/strict";
import test from "node:test";
import { assessCertificateRequirements } from "../lib/academic-course-rules";
import { evaluateGraduationOutput, requirementAvailableAt, resolveGraduationStatus } from "../lib/services/graduation-evaluations";

test("enabled language condition keeps pass/fail/pending/unverified distinct, never inferring a pass from150 credits", () => {
  const rule = { operator: "=", requiredValue: "PASSED" };
  for (const [value, result, status] of [["PASSED", "PASS", "EXPECTED_ELIGIBLE"], ["NOT_PASSED", "FAIL", "NOT_ELIGIBLE"], ["PENDING", "PENDING", "PENDING_REQUIREMENT"], ["NOT_AVAILABLE", "NOT_AVAILABLE", "MANUAL_REVIEW"]] as const) {
    assert.equal(evaluateGraduationOutput(rule, value), result);
    assert.equal(resolveGraduationStatus([{ ruleCode: "TOTAL_CREDITS", result: "PASS" }, { ruleCode: "FOREIGN_LANGUAGE", result }]), status);
  }
  assert.equal(evaluateGraduationOutput(rule, "CLEAR"), "NOT_AVAILABLE", "a different kind of success is not evidence for this condition");
  assert.equal(evaluateGraduationOutput({ operator: ">=", requiredValue: "PASSED" }, "PASSED"), "NOT_AVAILABLE");
  assert.equal(evaluateGraduationOutput(rule, undefined), "NOT_AVAILABLE");
});

test("unverified or future exit evidence cannot leak into a prior assessment", () => {
  const cutoff = new Date("2026-06-15T00:00:00Z");
  const evidence = { verifiedAt: new Date("2026-06-14"), sourcePayload: { effectiveAt: "2026-06-14" } };
  assert.equal(requirementAvailableAt(evidence, cutoff), true);
  assert.equal(requirementAvailableAt({ ...evidence, verifiedAt: cutoff }, cutoff), true);
  assert.equal(requirementAvailableAt({ ...evidence, verifiedAt: new Date(cutoff.getTime() + 1) }, cutoff), false);
  assert.equal(requirementAvailableAt({ ...evidence, sourcePayload: { effectiveAt: "2026-06-20" } }, cutoff), false);
  assert.equal(requirementAvailableAt({ ...evidence, sourcePayload: { effectiveAt: "not-a-date" } }, cutoff), false);
  assert.equal(requirementAvailableAt({ ...evidence, verifiedAt: null }, cutoff), false);
});

test("certificate VT unknown, explicit pending, settled failure and complete parts remain different", () => {
  const passed = ["TC1001", "TC1002"].map(courseCode => ({ courseCode, credits: 1, isPass: true, notScore: false }));
  const last = { courseCode: "TC2003", credits: 1, specialCode: "VT", notScore: false };
  assert.equal(assessCertificateRequirements([...passed, { ...last, isPass: null }]).physical.status, "NOT_AVAILABLE");
  assert.equal(assessCertificateRequirements([...passed, { ...last, isPass: false }]).physical.status, "NOT_PASSED");
  assert.equal(assessCertificateRequirements([...passed, { ...last, isPass: true }]).physical.status, "PASSED");
  assert.equal(assessCertificateRequirements([...passed, { courseCode: "TC2003", credits: 1, notScore: true }]).physical.status, "PENDING");
  assert.equal(assessCertificateRequirements([]).physical.status, "NOT_AVAILABLE");
  assert.equal(assessCertificateRequirements([...passed, passed[0], passed[1]]).physical.status, "NOT_PASSED", "duplicates never stand in for part3");
});
