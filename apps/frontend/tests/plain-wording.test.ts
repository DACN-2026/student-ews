import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

// "Đến hạn" confused users: the screens say which semesters are meant.
const screens = [
  "components/training-progress/StuckCoursesTab.tsx",
  "components/training-progress/StudentProgressDetail.tsx",
  "components/warnings/WarningVerification.tsx",
  "components/settings/EarlyWarningSettingsPage.tsx",
  "app/(dashboard)/students/[id]/page.tsx",
  "lib/student-warning-view.ts",
  "lib/warning-rule-details.ts",
];

test("no screen asks the reader to know what a requirement falling due means", () => {
  for (const file of screens) assert.doesNotMatch(fs.readFileSync(file, "utf8"), /đến hạn/i, file);
});

test("progress screens name the past semesters instead", () => {
  for (const file of screens.slice(0, 3)) assert.match(fs.readFileSync(file, "utf8"), /các học kỳ đã qua/, file);
});
