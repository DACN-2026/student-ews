import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { finalCohortRuns, runForClass } from "../lib/graduation-run-view";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const run = (cohortCode: string, assessmentAcademicYear = "2026-2027", assessmentTermCode = "HK01") =>
  ({ id: cohortCode, cohortCode, assessmentAcademicYear, assessmentTermCode });

test("only the final cohort and overdue cohorts are listed", () => {
  assert.deepEqual(finalCohortRuns([run("K47"), run("K46"), run("K45")]).map(item => item.id), ["K46", "K45"]);
  assert.deepEqual(finalCohortRuns([run("K46", "2025-2026", "HK02")]), []);
});

test("choosing a class moves to the run that holds it, otherwise the run stays", () => {
  const [a, b] = [{ id: "a" }, { id: "b" }];
  const classes = [{ classId: "c2", evaluationId: "b" }];
  assert.equal(runForClass([a, b], classes, "c2", a), b);
  assert.equal(runForClass([a, b], classes, "all", a), a);
  assert.equal(runForClass([a], classes, "c2", a), a);
  assert.equal(runForClass([a, b], [{ classId: "c2", evaluationId: "a" }, ...classes], "c2", b), b);
});

test("the graduation screen is the final-cohort screen", () => {
  const page = read("app/(dashboard)/graduation-forecast/page.tsx");
  assert.match(page, /\{ id: "graduation", label: "Danh sách" \},\s*\{ id: "blocking", label: "Môn còn vướng" \},?\s*\]/);
  assert.doesNotMatch(page, /Làm đồ án|ThesisList/);
  assert.match(page, /finalCohortRuns\(runs\)/);
  assert.match(page, /Chưa có khóa năm cuối ở \$\{termTitle\(chosen\)\}/);
  assert.match(page, /Còn vướng gì/);
  assert.match(page, /blockerSummary\(student\)/);
  assert.doesNotMatch(page, /Sinh viên năm 2 - 4|HP đang học|Đang hoàn thiện|Tổng sinh viên|handleCategoryChange/);
});

test("a chosen class is named, never shown by its id", () => {
  assert.doesNotMatch(read("app/(dashboard)/graduation-forecast/page.tsx"), /Lớp:? \$?\{classFilter\}/);
});

test("the page controls stay reachable without a filter", () => {
  const page = read("app/(dashboard)/graduation-forecast/page.tsx");
  const bar = page.indexOf("Đang lọc:"), pager = page.indexOf("Trang trước");
  assert.ok(bar > 0 && pager > page.indexOf("</table>"), "the pager follows the table, outside the filter bar");
});
