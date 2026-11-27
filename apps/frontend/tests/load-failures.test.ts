import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { loadCatalogs } from "../lib/catalog-load";
import { lockedClassName } from "../lib/class-filter-options";

const read = (file: string) => fs.readFileSync(file, "utf8");

test("the class filter is locked only for an advisor or a single class, never because the list failed", () => {
  assert.equal(lockedClassName(false, [], undefined), null);
  assert.equal(lockedClassName(false, [{ classId: "A" }, { classId: "B" }], undefined), null);
  assert.equal(lockedClassName(false, [{ classId: "A", className: "Lớp A" }], undefined), "Lớp A");
  assert.equal(lockedClassName(true, [{ classId: "A" }, { classId: "B" }], "Lớp B"), "A");
  assert.equal(lockedClassName(true, [], "CTK46"), "CTK46");
  assert.equal(lockedClassName(true, [], undefined), "Chưa được phân lớp");
  for (const file of ["app/(dashboard)/dashboard/page.tsx", "app/(dashboard)/students/page.tsx", "components/training-progress/StudentProgressLookupTab.tsx"]) {
    const source = read(file);
    assert.match(source, /lockedClassName\(/, file);
    assert.doesNotMatch(source, /(classes|classList)\.length <= 1/, file);
  }
});

test("a filter list that fails to load is named, and the others still load", async context => {
  context.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => input.toString().includes("/classes")
    ? Response.json({ error: { message: "Hệ thống gặp lỗi." } }, { status: 500 })
    : Response.json({ items: [{ id: "1" }], total: 1 }));
  const result = await loadCatalogs({ cohorts: ["/api/v1/cohorts", "khóa"], classes: ["/api/v1/classes", "lớp"] });
  assert.deepEqual(result.data, { cohorts: [{ id: "1" }] });
  assert.equal(result.message, "Chưa tải được danh sách: lớp. Bộ lọc có thể thiếu lựa chọn.");
});

test("filter lists that all load leave no message", async context => {
  context.mock.method(globalThis, "fetch", async () => Response.json({ items: [], total: 0 }));
  assert.equal((await loadCatalogs({ classes: ["/api/v1/classes", "lớp"] })).message, "");
});

test("the progress and student pages report a failed filter list and offer a retry", () => {
  for (const file of ["app/(dashboard)/students/page.tsx", "components/training-progress/StudentProgressLookupTab.tsx"]) {
    const source = read(file);
    assert.match(source, /loadCatalogs\(/, file);
    assert.match(source, /\{catalogError && /, file);
  }
});

test("the dashboard shows no figures when the summary failed", () => {
  const page = read("app/(dashboard)/dashboard/page.tsx");
  assert.match(page, /readApiJson<ApiData>\(response\)/);
  assert.match(page, /setSummaryData\(null\);\s*setSummaryError\(/);
  assert.match(page, /\{summaryData && \(\s*<>/);
});

test("a failed progress load is not shown as zero students or as still loading", () => {
  const tab = read("components/training-progress/StudentProgressLookupTab.tsx");
  assert.match(tab, /!kpiReady && \(summaryError \|\| !overviewError\)/);
  assert.match(tab, /kpiReady \|\| kpi\.totalStudents > 0/);
  assert.match(tab, /fetchOverview\(\.\.\.lastRequest\.current\)/);
  assert.match(tab, /overviewError \? \(/);
  assert.match(tab, /Chưa tải được danh sách sinh viên/);
});

test("a failed graduation student list is not shown as empty or as still loading", () => {
  const page = read("app/(dashboard)/graduation-forecast/page.tsx");
  assert.match(page, /!statisticsReady && !studentsError && \(/);
  assert.match(page, /\) : studentsError \? \(/);
  assert.match(page, /studentsError \? "—" : studentTotal/);
  assert.match(page, /const uncounted = studentsError \? "—" : "…";/);
  assert.doesNotMatch(page, /statisticsReady \? statusCounts\.\w+ : "…"/);
});

test("a profile part that failed to load is not described as having no data", () => {
  const profile = read("app/(dashboard)/students/[id]/page.tsx");
  assert.match(profile, /setFailedResources\(\[\]\)/);
  assert.match(profile, /setFailedResources\(\(failed\) => \[\.\.\.failed, resource\]\)/);
  for (const resource of ["conduct", "decisions", "grades/summary", "dashboard"]) {
    assert.ok(profile.includes(`failedResources.includes("${resource}")`), resource);
  }
  assert.match(profile, /Chưa tải được điểm rèn luyện/);
});
