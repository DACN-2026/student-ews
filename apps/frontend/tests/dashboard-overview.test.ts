import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { bandRows, chartLegend, gpaDomain, progressRows, segmentText, warningRows } from "../lib/dashboard-charts";
import { dashboardFilterQuery, progressListLink, studentListLink } from "../lib/dashboard-cards";
import { lockedClassName } from "../lib/class-filter-options";
import { overdueText } from "../lib/intervention-queue";
import { shortTerm, termDot } from "../lib/term-choice";

const point = (code: string, pass: number, fail: number, pending = 0, error = 0) => ({ code, name: code, total: pass + fail + pending + error, pass, fail, pending, error });

test("class progress puts the class with the largest delayed share first", () => {
  const rows = progressRows([point("all", 50, 50), point("46A", 36, 21), point("48A", 14, 44), point("trống", 0, 0)], true);
  assert.deepEqual(rows.map(row => row.key), ["48A", "46A"]);
  assert.equal(rows[1].summary, "Chậm 21/57 (36,8%)");
  assert.deepEqual(progressRows([point("K46", 9, 1), point("K47", 1, 9)], false).map(row => row.key), ["K46", "K47"]);
});

test("a progress segment is read as a named count, never a long fraction", () => {
  const [row] = progressRows([point("46A", 36, 21)], true);
  assert.deepEqual(row.segments.map(segment => segmentText(row, segment)), ["Đúng tiến độ: 36 SV (63,2%)", "Chậm tiến độ: 21 SV (36,8%)"]);
  // A group nobody is in gets neither a segment nor a legend entry.
  assert.deepEqual(chartLegend([row]).map(item => item.name), ["Đúng tiến độ", "Chậm tiến độ"]);
});

test("warning classes are ordered by high risk, then by those to watch", () => {
  const rows = warningRows([{ classId: "46A", red: 2, yellow: 9 }, { classId: "47A", red: 7, yellow: 1 }, { classId: "48A", red: 2, yellow: 12 }]);
  assert.deepEqual(rows.map(row => row.key), ["47A", "48A", "46A"]);
  assert.equal(rows[0].summary, "7 nguy cơ cao · 1 cần chú ý");
});

test("a distribution keeps every band, empty ones included, in the order given", () => {
  const rows = bandRows([{ name: "Giỏi", count: 1 }, { name: "Kém", count: 0 }, { name: "Khá", count: 3 }], () => "#000");
  assert.deepEqual(rows.map(row => [row.label, row.summary]), [["Giỏi", "1 SV (25,0%)"], ["Kém", "0 SV (0,0%)"], ["Khá", "3 SV (75,0%)"]]);
});

test("the GPA axis closes in on the values without leaving the 4-point scale", () => {
  assert.deepEqual(gpaDomain([2.13, 2.68]), [1.5, 3]);
  assert.deepEqual(gpaDomain([0.1, 3.9]), [0, 4]);
  assert.deepEqual(gpaDomain([]), [0, 4]);
});

test("a chosen class travels in the address and on to the lists it opens", () => {
  assert.equal(dashboardFilterQuery("term=2025-2026-HK02", { class: "ITK46A" }), "term=2025-2026-HK02&class=ITK46A");
  assert.equal(dashboardFilterQuery("term=2025-2026-HK02&class=ITK46A&program=P", { class: "", program: "", term: "" }), "");
  assert.equal(studentListLink(""), "/students");
  assert.equal(studentListLink("ITK46A"), "/students?class=ITK46A");
  assert.equal(progressListLink("2025-2026-HK02", "ITK46A"), "/training-progress?class=ITK46A&term=2025-2026-HK02");
});

test("picking a class never turns the dashboard filter into a fixed label", () => {
  const page = fs.readFileSync("app/(dashboard)/dashboard/page.tsx", "utf8");
  assert.match(page, /isClassAdvisor \? lockedClassName\(/);
  assert.equal(lockedClassName(true, [{ classId: "ITK46A" }], null), "ITK46A");
  assert.match(fs.readFileSync("components/training-progress/StudentProgressLookupTab.tsx", "utf8"), /get\("class"\)/);
});

test("the figures come before the work list", () => {
  const page = fs.readFileSync("app/(dashboard)/dashboard/page.tsx", "utf8");
  assert.ok(page.indexOf("<FilterBar") < page.indexOf("<ContactToday />"));
  assert.ok(page.indexOf('aria-label="Chỉ số chính"') < page.indexOf("<ContactToday />"));
});

test("terms on the dashboard read like the student transcript", () => {
  assert.equal(termDot("HK02", "2025-2026"), "HK2 • 2025-2026");
  assert.equal(shortTerm("HK02", "2025-2026"), "HK02 2025-2026");
});

test("an overdue case says how long it has waited", () => {
  const now = new Date("2026-11-26T15:00:00Z");
  assert.equal(overdueText("2026-10-15T00:00:00Z", now), "Quá hạn 42 ngày");
  assert.equal(overdueText("2026-11-26T01:00:00Z", now), null);
  assert.equal(overdueText(null, now), null);
});
