import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { profileLinkFromWarnings, profileTabAddress, warningReturnHref } from "../lib/profile-return";
import { chipLabel, queueCountLine } from "../lib/warning-queue";

const read = (file: string) => fs.readFileSync(file, "utf8");
const page = () => read("app/(dashboard)/reports/page.tsx");

test("the list says in its heading which term it is about", () => {
  assert.doesNotMatch(page(), /Kỳ đánh giá: |"Hệ thống cảnh báo sớm"/);
  assert.match(read("components/warnings/WarningQueueTab.tsx"), /<h2[^>]*>\s*\{shownClass \? `Lớp \$\{shownClass\} · ` : ""\}Sau khi có điểm \{termLabel\}/);
  // The term in progress is named where its items are shown.
  assert.match(read("components/warnings/WarningCaseReasons.tsx"), /Kỳ này\$\{label \? ` \(\$\{label\}\)` : ""\}/);
});

test("an advisor lands on the student list; the Faculty board and administrators on the overview", () => {
  assert.match(page(), /const activeTab: ReportTab = requested \|\| \(isClassAdvisor \? "queue" : "overview"\);/);
  // No tab is drawn before the address has been read, so its filters are not lost.
  assert.match(page(), /const tabReady = requested !== null && authReady;/);
  assert.match(page(), /else setActiveTab\(""\);/);
});

test("with a level chosen, the counts are those of the filtered list", () => {
  assert.equal(queueCountLine({ level: "", matched: 324, total: 324, contacted: 12 }), "324 sinh viên cần liên hệ · Đã liên hệ 12/324");
  assert.equal(queueCountLine({ level: "MONITORING", matched: 146, total: 324, contacted: 12 }), "Đang lọc mức Cần chú ý: 146 sinh viên khớp bộ lọc");
  assert.equal(queueCountLine({ level: "HIGH_RISK_OR_VERIFY", matched: null, total: 324, contacted: 12 }), "Đang lọc mức Nguy cơ cao");
  assert.equal(chipLabel("Tất cả", 324, ""), "Tất cả (324)");
  assert.equal(chipLabel("Tất cả", 324, "MONITORING"), "Tất cả");
  assert.match(read("components/warnings/WarningQueueTab.tsx"), /Bỏ lọc mức/);
});

test("a profile opened from the warnings leads back to the same list", () => {
  const link = profileLinkFromWarnings("s 1", "?tab=queue&level=MONITORING&caseId=abc", true);
  const url = new URL(link, "http://x");
  assert.equal(url.pathname, "/students/s%201");
  assert.equal(url.searchParams.get("tab"), "warnings");
  assert.equal(url.searchParams.get("from"), "/reports?tab=queue&level=MONITORING&caseId=abc");

  assert.equal(warningReturnHref(url.search), "/reports?tab=queue&level=MONITORING&caseId=abc");
  assert.equal(warningReturnHref(""), null);
  for (const elsewhere of ["https://example.com", "//example.com/reports", "/reports-other", "/settings"]) {
    assert.equal(warningReturnHref(`?from=${encodeURIComponent(elsewhere)}`), null, elsewhere);
  }
  // Changing the profile tab keeps the way back.
  assert.equal(profileTabAddress("/students/s1", "overview", null), "/students/s1");
  assert.equal(profileTabAddress("/students/s1", "grades", "/reports?tab=queue"), "/students/s1?tab=grades&from=%2Freports%3Ftab%3Dqueue");
  const profile = read("app/(dashboard)/students/[id]/page.tsx");
  assert.match(profile, /Quay lại Cảnh báo học tập/);
  assert.match(profile, /profileTabAddress\(window\.location\.pathname, tab, warningReturn\)/);
});

test("changing a filter does not write the address while React is updating the list", () => {
  assert.doesNotMatch(read("components/warnings/WarningQueueTab.tsx"), /setFilters\(previous => \{[^]*?replaceState/);
});
