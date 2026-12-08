import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { WARNING_STATE_LABELS } from "../lib/student-warning-view";
import { facultyLabel, roleLabel } from "../lib/user-role";

const read = (file: string) => fs.readFileSync(file, "utf8");

test("the most serious level has one name on the warning list and in the profile", () => {
  assert.equal(WARNING_STATE_LABELS.HIGH_RISK, "Nguy cơ cao");
  assert.match(read("components/warnings/WarningQueueTab.tsx"), /HIGH_RISK: "Nguy cơ cao"/);
  for (const file of ["components/warnings/WarningQueueTab.tsx", "components/dashboard/ContactToday.tsx"]) {
    assert.doesNotMatch(read(file), /[Kk]hẩn/, file);
  }
});

test("the class advisor is called \"cố vấn học tập\" everywhere", () => {
  assert.equal(roleLabel("CLASS_ADVISOR"), "Cố vấn học tập");
  for (const file of ["lib/user-role.ts", "lib/student-warning-view.ts", "components/warnings/StudentWarningWorkspace.tsx",
    "app/(dashboard)/academics/page.tsx", "app/(dashboard)/rbac/page.tsx"]) {
    assert.doesNotMatch(read(file), /GVCN|CVHT/, file);
  }
});

test("the warning screens write the words out instead of abbreviating them", () => {
  const reports = read("app/(dashboard)/reports/page.tsx");
  assert.doesNotMatch(reports, /Xem DS|QĐ600/);
  assert.match(reports, /Xem danh sách/);
  for (const file of ["components/warnings/WarningVerification.tsx", "components/warnings/StudentWarningWorkspace.tsx",
    "components/warnings/WarningStudentDetailModal.tsx", "lib/warning-rule-details.ts"]) {
    assert.doesNotMatch(read(file), /CTĐT/, file);
  }
  for (const file of ["lib/warning-sequence.ts", "components/students/NeedsActionPanel.tsx",
    "components/warnings/WarningCaseReasons.tsx", "lib/warning-rule-details.ts"]) {
    assert.doesNotMatch(read(file), /TB ?1270(?!\/)/, file);
  }
});

test("the scope is the faculty's name, not its code", () => {
  assert.equal(facultyLabel("CT"), "Khoa Công nghệ Thông tin");
  assert.equal(facultyLabel("XY"), "Khoa XY");
  assert.equal(facultyLabel(null), "Phạm vi Khoa");
  for (const file of ["components/Header.tsx", "components/ui/ForbiddenState.tsx", "app/(dashboard)/reports/page.tsx"]) {
    assert.doesNotMatch(read(file), /Khoa \$?\{user[?]?\.facultyCode\}/, file);
  }
});
