import assert from "node:assert/strict";
import test from "node:test";
import { isFinalCohortTerm } from "../lib/final-cohort";

test("the final cohort starts at the ninth semester of the viewed term", () => {
  assert.equal(isFinalCohortTerm("K46", "2026-2027", "HK01"), true);
  assert.equal(isFinalCohortTerm("K46", "2025-2026", "HK02"), false);
  assert.equal(isFinalCohortTerm("K45", "2026-2027", "HK01"), true);
  assert.equal(isFinalCohortTerm("K47", "2026-2027", "HK02"), false);
  for (const code of [null, "", "KXX"]) assert.equal(isFinalCohortTerm(code, "2026-2027", "HK01"), false);
  assert.equal(isFinalCohortTerm("K46", null, "HK01"), false);
});
