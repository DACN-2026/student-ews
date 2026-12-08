import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { accountOption, replaceAdvisor, type AdvisorAccount, type AdvisorClass } from "../lib/advisor-assignment";

const account = (id: string, fullName: string, classCodes: string[]): AdvisorAccount => ({ id, username: id, fullName, classCodes });

test("an account that already looks after another class is shown with that class and cannot be picked", () => {
  assert.deepEqual(accountOption(account("a", "Nguyễn A", []), "ITK49A"), { label: "Nguyễn A (a)", disabled: false });
  assert.deepEqual(accountOption(account("b", "Trần B", ["ITK48A"]), "ITK49A"), { label: "Trần B (b) · đang phụ trách ITK48A", disabled: true });
  assert.deepEqual(accountOption(account("c", "Lê C", ["ITK49A"]), "ITK49A"), { label: "Lê C (c)", disabled: false });
});

test("after a change the table shows the new advisor, and the old one is free to be picked for another class", () => {
  const classes: AdvisorClass[] = [
    { classId: "1", classCode: "ITK49A", studentCount: 40, advisorUserId: "b", advisorName: "Trần B" },
    { classId: "2", classCode: "ITK49B", studentCount: 42, advisorUserId: null, advisorName: null },
  ];
  const advisors = [account("a", "Nguyễn A", []), account("b", "Trần B", ["ITK49A"])];
  const next = replaceAdvisor({ classes, advisors }, "1", "a");
  assert.deepEqual(next.classes[0], { ...classes[0], advisorUserId: "a", advisorName: "Nguyễn A" });
  assert.deepEqual(next.advisors.map(item => item.classCodes), [["ITK49A"], []]);
  const cleared = replaceAdvisor(next, "1", null);
  assert.equal(cleared.classes[0].advisorName, null);
  assert.deepEqual(cleared.advisors.map(item => item.classCodes), [[], []]);
});

test("the button is on the classes tab, which only the board and administrators get, and needs the assign permission", () => {
  const tab = fs.readFileSync("components/warnings/WarningClassesTab.tsx", "utf8");
  assert.match(tab, /AdvisorAssignmentDialog/);
  assert.match(tab, /can\("academic_warning\.case\.assign"\)/);
  const dialog = fs.readFileSync("components/warnings/AdvisorAssignmentDialog.tsx", "utf8");
  assert.match(dialog, /\/api\/v1\/academic-warnings\/advisor-assignments/);
  assert.match(dialog, /method: "PUT"/);
});
