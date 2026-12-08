import assert from "node:assert/strict";
import test from "node:test";
import { shownReasonCount, withoutRepeatedSignals } from "../lib/services/warning-reason-display";

const regulation = (ruleCode: string, observedValue: number | null, extra: Record<string, unknown> = {}) => ({ reasonCode: `${ruleCode}_BREACHED`,
  details: { ruleCode, sourceType: "REGULATORY", evaluationStatus: "EVALUATED", isThresholdBreached: true, isNearThreshold: false, observedValue, ...extra } });
const early = (ruleCode: string, observedValue: number | null) => ({ reasonCode: ruleCode,
  details: { ruleCode, sourceType: "ADVISORY", evaluationStatus: "EVALUATED", isThresholdBreached: false, isNearThreshold: true, observedValue } });

test("a breached regulation threshold is not repeated by the early signal on the same measurement", () => {
  const kept = [regulation("QD600_TERM_GPA", 0.5), regulation("QD600_CUMULATIVE_GPA_BY_YEAR", 1.1), regulation("QD600_FAILED_CREDIT_RATIO", 0.75),
    early("EARLY_TERM_GPA_DROP", 0.5), early("EARLY_EXAM_ABSENCE", 2)];
  const repeated = [early("EARLY_LOW_TERM_GPA", 0.5), early("EARLY_LOW_CUMULATIVE_GPA", 1.1), early("EARLY_FAILED_CREDIT_RATIO", 0.75)];
  assert.deepEqual(withoutRepeatedSignals([...repeated, ...kept]), kept);
});

test("the early signal stays when the regulation threshold does not say the same thing", () => {
  for (const other of [
    regulation("QD600_TERM_GPA", 1.5, { isThresholdBreached: false }),
    regulation("QD600_TERM_GPA", 1.5, { evaluationStatus: "NOT_EVALUATED" }),
    regulation("QD600_TERM_GPA", 0.5),
    regulation("QD600_CUMULATIVE_GPA_BY_YEAR", 1.5),
  ]) {
    const reasons = [other, early("EARLY_LOW_TERM_GPA", 1.5)];
    assert.deepEqual(withoutRepeatedSignals(reasons), reasons);
  }
  const unmeasured = [regulation("QD600_TERM_GPA", null), early("EARLY_LOW_TERM_GPA", null)];
  assert.deepEqual(withoutRepeatedSignals(unmeasured), unmeasured);
});

test("a saved reason count leaves out the repeated signals of its own rules", () => {
  const rules = [regulation("QD600_TERM_GPA", 0.5).details, early("EARLY_LOW_TERM_GPA", 0.5).details, early("EARLY_EXAM_ABSENCE", 2).details,
    { ...early("EARLY_LOW_CUMULATIVE_GPA", 3).details, isNearThreshold: false }];
  assert.equal(shownReasonCount(3, rules), 2);
  assert.equal(shownReasonCount(3, null), 3);
});
