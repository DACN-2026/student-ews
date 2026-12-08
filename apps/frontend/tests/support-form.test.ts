import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { followUpPrefill, hasSupportDraft } from "../lib/intervention-workflow";

const source = (path: string) => readFileSync(path, "utf8");
const workspace = source("components/warnings/StudentWarningWorkspace.tsx");

test("the follow-up form never starts from a date that has passed", () => {
  const now = new Date(2027, 0, 15, 9, 0);
  assert.equal(followUpPrefill(new Date(2027, 0, 20, 14, 30).toISOString(), now), "2027-01-20T14:30");
  assert.equal(followUpPrefill(new Date(2027, 0, 10, 14, 30).toISOString(), now), "");
  assert.equal(followUpPrefill(null, now), "");
});

test("only a written note or a changed date counts as unsaved support work", () => {
  const idle = { formOpen: false, note: "", followUpOpen: false, followUpDate: "", followUpStart: "" };
  assert.equal(hasSupportDraft(idle), false);
  assert.equal(hasSupportDraft({ ...idle, formOpen: true, note: "   " }), false);
  assert.equal(hasSupportDraft({ ...idle, formOpen: true, note: "Đã gọi" }), true);
  assert.equal(hasSupportDraft({ ...idle, followUpOpen: true, followUpDate: "2027-01-20T14:30", followUpStart: "2027-01-20T14:30" }), false);
  assert.equal(hasSupportDraft({ ...idle, followUpOpen: true, followUpDate: "2027-01-21T14:30" }), true);
});



