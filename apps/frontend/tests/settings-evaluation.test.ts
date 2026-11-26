// Evaluations are run from Settings (design of 27/11/2026).
import assert from "node:assert/strict";
import test from "node:test";
import { activeSettingsTab, settingsTabs, SETTINGS_PERMISSIONS } from "../lib/settings-tabs";
import { latestFinalizedMainTermId } from "../lib/warning-run-terms";

const holder = (...permissions: string[]) => (permission: string) => permissions.includes(permission);
const ids = (...permissions: string[]) => settingsTabs(holder(...permissions)).map(tab => tab.id);

test("each settings tab needs its own right", () => {
  assert.deepEqual(ids("data.sync", "academic_warning.policy.manage", "academic_warning.calculate", "graduation.evaluate"), ["data", "warning", "evaluation"]);
  assert.deepEqual(ids("data.sync"), ["data"]);
  assert.deepEqual(ids("academic_warning.policy.manage"), ["warning"]);
  assert.deepEqual(ids("academic_warning.calculate"), ["evaluation"]);
  assert.deepEqual(ids("graduation.evaluate"), ["evaluation"]);
  assert.deepEqual(ids("student.read", "graduation.read"), []);
});

test("the menu shows Settings to anyone who has one of its tabs", () => {
  for (const permission of SETTINGS_PERMISSIONS) assert.equal(settingsTabs(holder(permission)).length, 1, permission);
});

test("the requested tab opens when it is allowed, otherwise the first one", () => {
  const tabs = settingsTabs(holder("data.sync", "graduation.evaluate"));
  assert.equal(activeSettingsTab(tabs, "evaluation"), "evaluation");
  assert.equal(activeSettingsTab(tabs, "warning"), "data");
  assert.equal(activeSettingsTab(tabs, ""), "data");
  assert.equal(activeSettingsTab([], "data"), "");
});

const term = (value: string, extra: { isSummer?: boolean; isCurrent?: boolean; gradesFinalizedAt?: string | null } = {}) =>
  ({ value, label: value, isSummer: false, isCurrent: false, gradesFinalizedAt: "2026-09-01T00:00:00Z", ...extra });

test("recalculation starts from the newest finalized main term that is not the current one", () => {
  const newestFirst = [
    term("current", { isCurrent: true }), term("summer", { isSummer: true }), term("open", { gradesFinalizedAt: null }),
    term("hk2"), term("hk1"),
  ];
  assert.equal(latestFinalizedMainTermId(newestFirst), "hk2");
  assert.equal(latestFinalizedMainTermId([term("current", { isCurrent: true })]), "");
  assert.equal(latestFinalizedMainTermId([]), "");
});
