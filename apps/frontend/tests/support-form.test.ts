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

test("leaving with unsaved support work asks first, on the profile and in the drawer", () => {
  assert.match(workspace, /useUnsavedChanges\(draft && layout === "profile"\)/);
  assert.match(workspace, /window\.confirm\(DISCARD_FORM_MESSAGE\)/);
  assert.match(source("app/(dashboard)/students/[id]/page.tsx"), /window\.confirm\(DISCARD_CHANGES_MESSAGE\)/);
  assert.match(source("app/(dashboard)/reports/page.tsx"), /hasUnsavedChanges=\{drawerDraft\}/);
});

test("saving a status or a date keeps the note being written", () => {
  assert.match(workspace, /if \(path === "activities"\)/);
});

test("the history names the latest evaluated term and a clean student gets no empty blocks", () => {
  assert.match(workspace, /Kỳ xét gần nhất/);
  assert.doesNotMatch(workspace, />Hiện tại</);
  assert.doesNotMatch(workspace, /Xem lý do cụ thể bên dưới/);
  assert.match(workspace, /hasSupportRecord && <section/);
});
