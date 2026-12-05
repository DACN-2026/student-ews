import assert from "node:assert/strict";
import test from "node:test";
import { beforeLeave, frozenProfile, headerResources, profileResources, resourcesToLoad } from "../lib/student-profile";

test("a paused or departed student is not shown as attending", () => {
  assert.equal(frozenProfile({ isInClass: true, isSuspended: true }), "SUSPENDED");
  assert.equal(frozenProfile({ isInClass: false }), "LEFT");
  assert.equal(frozenProfile({ isInClass: true }), null);
});

test("terms from the start of a leave on are not part of the frozen record", () => {
  const leave = { fromYear: "2025-2026", fromTerm: 2 };
  const term = (academicYear: string, termCode: string) => ({ academicYear, termCode });
  assert.equal(beforeLeave(term("2025-2026", "HK01"), leave), true);
  assert.equal(beforeLeave(term("2025-2026", "HK02"), leave), false);
  assert.equal(beforeLeave(term("2026-2027", "HK01"), leave), false);
  assert.equal(beforeLeave(term("2026-2027", "HK01"), null), true);
});

test("retrying fetches what failed, even from a tab that does not need it", () => {
  const loaded = new Set(["decisions", "dashboard"]);
  const load = (retry: string[]) => resourcesToLoad({ needed: profileResources("decisions", true), retry, loaded, allowed: () => true });
  assert.deepEqual(load([]), []);
  assert.deepEqual(load(["conduct", "decisions"]), ["conduct"]);
});

test("a tab opened from its address still fills the header and the tab strip", () => {
  assert.deepEqual(headerResources(true), ["dashboard", "conduct", "fee-policies", "warnings", "interventions"]);
  assert.deepEqual(headerResources(false), ["dashboard", "conduct", "fee-policies"]);
});

test("the support case is fetched on its own, so its failure is not read as no case", () => {
  assert.ok(profileResources("warnings", true).includes("interventions"));
  assert.ok(profileResources("overview", true).includes("interventions"));
  assert.ok(!profileResources("overview", false).includes("interventions"));
  assert.deepEqual(resourcesToLoad({ needed: ["warnings", "decisions"], retry: [], loaded: new Set(), allowed: resource => resource !== "decisions" }), ["warnings"]);
});
