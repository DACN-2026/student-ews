import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

// The plans tab only shows the plans in use. Old versions, drafts and states are SEWS' own bookkeeping.
const page = fs.readFileSync("app/(dashboard)/academics/page.tsx", "utf8");
const plansTab = page.slice(page.indexOf("TAB 7"));

test("only the plans in use are asked for", () => {
  assert.match(page, /training-progress\/plans\?activeOnly=true/);
  assert.doesNotMatch(page, /includeArchived/);
});

test("the list and the detail carry no state or version", () => {
  assert.ok(plansTab.length > 0, "the plans tab is still marked in the page");
  assert.doesNotMatch(plansTab, /Trạng thái|Phiên bản|Đã khóa|Bản nháp|Lưu trữ|Hiện hành|\.version\b|\.status\b/);
});

test("a programme lists its plans in use the same way", () => {
  const program = fs.readFileSync("app/(dashboard)/academics/training-programs/[id]/page.tsx", "utf8");
  assert.match(program, /training-progress\/plans\?trainingProgramId=\$\{programId\}&activeOnly=true/);
  assert.doesNotMatch(program.slice(program.indexOf("TAB 2: PLANS")), /Trạng thái|Phiên bản|\.version\b|\.status\b/);
});
