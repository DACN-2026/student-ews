import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (file: string) => fs.readFileSync(file, "utf8");

test("the classes and the assignment of advisors have their own tab, shown to the Faculty board and administrators only", () => {
  const page = read("app/(dashboard)/reports/page.tsx");
  assert.match(page, /type ReportTab = "overview" \| "classes" \| "queue";/);
  assert.match(page, /id: "classes"/);
  assert.match(page, /isFacultyManager \|\| isSystemAdmin\) \? \[\{[^]*?id: "classes"/);
  assert.match(page, /requestedTab === "classes"/);
  // An advisor who opens the address of that tab lands on the student list.
  assert.match(page, /activeTab === "classes" && authReady && !isBoard \? "queue"/);
  assert.match(page, /<WarningClassesTab/);
});

test("the student list is for everyone who sees warnings and no longer holds the class table or the assignment", () => {
  const queue = read("components/warnings/WarningQueueTab.tsx");
  assert.doesNotMatch(queue, /AdvisorAssignmentDialog|advisorGapText|aria-label="Theo lớp"|Phân công cố vấn/);
  const classes = read("components/warnings/WarningClassesTab.tsx");
  assert.match(classes, /AdvisorAssignmentDialog/);
  assert.match(classes, /advisorGapText/);
  assert.match(classes, /aria-label="Theo lớp"/);
  assert.match(classes, /academic_warning\.case\.assign/);
});

test("choosing a class opens the student list for that class", () => {
  assert.match(read("components/warnings/WarningClassesTab.tsx"), /onOpenClass\(code\)/);
  assert.match(read("app/(dashboard)/reports/page.tsx"), /onOpenClass=\{code => openQueue\(\{ classId: code \}\)\}/);
});

test("the tabs are named for what they list: classes, and students", () => {
  const page = read("app/(dashboard)/reports/page.tsx");
  assert.match(page, /id: "classes",\s*label: "Danh sách lớp"/);
  assert.match(page, /id: "queue",\s*label: "Danh sách sinh viên"/);
  assert.doesNotMatch(page, /label: "Theo lớp"|label: "Danh sách cần chú ý"/);
});

test("a click anywhere on a class row opens that class's students; the class code stays a button for the keyboard", () => {
  const classes = read("components/warnings/WarningClassesTab.tsx");
  assert.match(classes, /<tr key=\{group\.classId\} onClick=\{\(\) => onOpenClass\(code\)\} className="[^"]*cursor-pointer/);
  assert.match(classes, /<button type="button" onClick=\{\(event\) => \{ event\.stopPropagation\(\); onOpenClass\(code\); \}\}/);
});
