import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { advisorGapText, advisorText } from "../lib/intervention-queue";

test("a class without an advisor is said to be unassigned", () => {
  assert.equal(advisorText(null), "Chưa phân công");
  assert.equal(advisorText("Cố vấn Thử"), "Cố vấn Thử");
});

test("classes without an advisor are counted and named", () => {
  assert.equal(advisorGapText([]), null);
  assert.equal(advisorGapText([{ classCode: "A", studentCount: 10 }, { classCode: "B", studentCount: 5 }]),
    "2 lớp chưa có cố vấn (15 sinh viên): A, B.");
});

test("the queue shows reasons and advisors, and the advisors tab opens from the access page", () => {
  const tab = fs.readFileSync("components/warnings/WarningQueueTab.tsx", "utf8");
  for (const title of ["Lý do chính", "Cố vấn"]) assert.match(tab, new RegExp(`>${title}<|title: "${title}"`));
  assert.match(tab, /href=\{`tel:\$\{item\.phone\}`\}/);
  assert.match(fs.readFileSync("app/(dashboard)/rbac/page.tsx", "utf8"), /URLSearchParams\(window\.location\.search\)\.get\("tab"\)/);
});


test("a summer term still loads the counts that do not belong to a term", () => {
  const reports = fs.readFileSync("app/(dashboard)/reports/page.tsx", "utf8");
  assert.doesNotMatch(reports, /if \(!termId\) return;/);
});
