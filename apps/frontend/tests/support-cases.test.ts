import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { ALLOWED_TRANSITIONS, interventionTransitions, isBackToNormal } from "../lib/intervention-workflow";

const read = (file: string) => fs.readFileSync(file, "utf8");

test("the buttons offer only changes the server accepts", () => {
  assert.deepEqual(ALLOWED_TRANSITIONS.ESCALATED, ["IN_PROGRESS"]);
  assert.deepEqual(interventionTransitions("ESCALATED", "HIGH_RISK"), ["IN_PROGRESS"]);
  assert.deepEqual(interventionTransitions("OPEN", "MONITORING"), ["IN_PROGRESS"]);
});

test("an open case whose student is back to normal can be closed straight away", () => {
  assert.deepEqual(interventionTransitions("OPEN", "NORMAL"), ["IN_PROGRESS", "RESOLVED"]);
  assert.deepEqual(interventionTransitions("IN_PROGRESS", "PARTIAL_NO_RISK"), ["RESOLVED"]);
  assert.deepEqual(interventionTransitions("RESOLVED", "NORMAL"), ["REOPENED"]);
  assert.equal(isBackToNormal("OPEN", "NORMAL"), true);
  assert.equal(isBackToNormal("OPEN", "INSUFFICIENT_DATA"), false);
  assert.equal(isBackToNormal("RESOLVED", "NORMAL"), false);
  assert.equal(isBackToNormal("OPEN", undefined), false);
});

test("waiting cases have their own list and the profile finds the case at any level", () => {
  const reports = read("app/(dashboard)/reports/page.tsx");
  assert.match(reports, /Chờ đóng/);
  assert.match(reports, /params\.set\("view", filters\.view\)/);
  assert.match(reports, /summary\.closable/);
  assert.match(read("app/(dashboard)/students/[id]/page.tsx"), /interventions\?view=all&search=/);
  assert.match(read("components/warnings/StudentWarningWorkspace.tsx"), /interventionTransitions\(/);
});

test("the activity form does not accept a time after now", () => {
  assert.match(read("components/warnings/StudentWarningWorkspace.tsx"), /id="profile-iv-date" type="datetime-local" required max=\{localDateTime\(\)\}/);
});
