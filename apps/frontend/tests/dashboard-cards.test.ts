import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { dashboardLatestTerm, progressCardTerm, warningCardView } from "../lib/dashboard-cards";

const anchor = { academicYear: "2024-2025", termCode: "HK02", label: "HK02 2024-2025", academicTermId: "t" };

test("unassessed and summer periods show a reason, not zero", () => {
  assert.deepEqual(warningCardView({ metrics: { warningStudents: { status: "unavailable", value: null, reason: "Chưa đánh giá" } } }),
    { value: "—", caption: "Chưa đánh giá" });
  const summer = warningCardView({ metrics: { warningStudents: { status: "unavailable", value: null, reason: "Xét theo kỳ chính HK02 2024-2025" } }, summerContext: { anchor } });
  assert.equal(summer.anchor?.termCode, "HK02");
  assert.equal(warningCardView(null).value, "—");
});

test("evaluated periods keep their numbers and say how many are missing", () => {
  assert.deepEqual(warningCardView({ metrics: { warningStudents: { status: "available", value: 5, unassessed: 22 } }, counts: { red: 2, yellow: 3 } }),
    { value: "5", caption: "2 nguy cơ cao · 3 cần chú ý · 22 chưa đánh giá" });
});

test("one measure has one name wherever it appears", () => {
  const dashboard = fs.readFileSync("app/(dashboard)/dashboard/page.tsx", "utf8");
  const profile = fs.readFileSync("app/(dashboard)/students/[id]/page.tsx", "utf8");
  for (const page of [dashboard, profile]) {
    assert.doesNotMatch(page, /["'>]Đúng hạn["'<]|đáp ứng yêu cầu đến mốc/i);
    assert.match(page, /"Đúng tiến độ"/);
  }
  for (const root of ["app", "components", "lib"]) {
    for (const file of fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter(name => /\.tsx?$/.test(name))) {
      assert.doesNotMatch(fs.readFileSync(`${root}/${file}`, "utf8"), /đáp ứng yêu cầu đến mốc/i, `${root}/${file}`);
    }
  }
});

test("the dashboard names a latest term only from figures loaded for it", () => {
  const summary = { currentTerm: { academicYear: "2025-2026", termCode: "HK02" } };
  assert.deepEqual(dashboardLatestTerm(summary, "", ""), summary.currentTerm);
  assert.equal(dashboardLatestTerm(summary, "2024-2025-HK01", ""), null);
  assert.equal(dashboardLatestTerm(summary, "", "2024-2025-HK01"), null);
  assert.equal(dashboardLatestTerm(summary, null, ""), null);
  assert.equal(dashboardLatestTerm({ currentTerm: { academicYear: null, termCode: "HK02" } }, "", ""), null);
  assert.equal(dashboardLatestTerm(null, "", ""), null);
});

test("the progress card opens the term it counted", () => {
  const latest = { academicYear: "2025-2026", termCode: "HK02" };
  assert.equal(progressCardTerm("", latest), "2025-2026-HK02");
  assert.equal(progressCardTerm("2024-2025-HK01", latest), "2024-2025-HK01");
  assert.equal(progressCardTerm("", null), "");
  const dashboard = fs.readFileSync("app/(dashboard)/dashboard/page.tsx", "utf8");
  // The card and every class bar.
  assert.equal(dashboard.match(/progressListLink\(progressTerm, /g)?.length, 2);
});
