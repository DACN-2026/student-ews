import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { academicListsInView, recordLoad, failureText } from "../lib/load-failures";

const read = (file: string) => fs.readFileSync(file, "utf8");
const academics = () => read("app/(dashboard)/academics/page.tsx");

test("a list stops counting as failed once it loads again", () => {
  const failed = recordLoad(recordLoad({}, "terms", "Hệ thống gặp lỗi."), "years", "Mất kết nối.");
  assert.deepEqual(Object.keys(failed), ["terms", "years"]);
  assert.deepEqual(recordLoad(failed, "terms"), { years: "Mất kết nối." });
});

test("only the lists on screen are reported, each reason once", () => {
  const failed = { terms: "Hệ thống gặp lỗi.", programs: "Hệ thống gặp lỗi.", courses: "Mất kết nối." };
  assert.equal(failureText(failed, ["classes", "cohorts"]), "");
  assert.equal(failureText(failed, ["terms", "programs"]), "Hệ thống gặp lỗi.");
  assert.equal(failureText(failed, ["courses", "terms"]), "Mất kết nối; Hệ thống gặp lỗi.");
});

test("each academic tab knows which lists it shows", () => {
  assert.deepEqual(academicListsInView("terms", false), ["years", "terms"]);
  assert.deepEqual(academicListsInView("classes", false), ["classes", "cohorts"]);
  assert.deepEqual(academicListsInView("plans", false), ["plans", "years", "programs", "cohorts"]);
  assert.deepEqual(academicListsInView("courses", false), ["courses"]);
  assert.deepEqual(academicListsInView("plans", true), ["plans", "years", "programs", "cohorts", "terms"]);
});

test("the academic page reports failures per list and never counts a failed list as empty", () => {
  const page = academics();
  assert.doesNotMatch(page, /catalogError/);
  assert.match(page, /failureText\(loadFailures, academicListsInView\(activeTab, showPlanEditorModal\)\)/);
  assert.match(page, /\) : loadFailures\[activeTab === "terms" \? "years" : activeTab\] !== undefined \? \(/);
  assert.match(page, /Chưa tải được danh sách này/);
  assert.match(page, /loadFailures\.cohorts !== undefined \? "Chưa tải được" : "Chưa gán"/);
});

test("terms of another year are not left under the chosen year", () => {
  const page = academics();
  assert.match(page, /setTerms\(\[\]\);\s*setTermsLoading\(true\)/);
  assert.match(page, /Chưa tải được học kỳ của năm này/);
});

test("a plan that failed to load never shows another plan", () => {
  const page = academics();
  assert.match(page, /setSelectedPlanDetail\(null\);\s*setPlanDetailError\(""\)/);
  assert.match(page, /readApiJson<ApiData>\(await apiFetch\(`\/api\/v1\/training-progress\/plans\/\$\{planId\}`\)\)/);
  assert.doesNotMatch(page, /alert\("Lỗi khi tải chi tiết kế hoạch đào tạo"\)/);
  assert.match(page, /\) : planDetailError \? \(/);
  assert.match(page, /handleViewPlanCourses\(viewedPlanId\)/);
});

test("a plan cannot be saved with courses that did not load for the chosen program", () => {
  const page = academics();
  assert.match(page, /setProgramCoursesForPlan\(\[\]\);\s*setSelectedPlanCourses\(\{\}\);\s*setPlanCoursesState\(\{ status: "loading" \}\)/);
  assert.match(page, /planCoursesState\.status === "failed" \? \(/);
  assert.match(page, /Chưa tải được học phần của chương trình này/);
  assert.match(page, /if \(planCoursesState\.status !== "ready"\) return;/);
  assert.match(page, /disabled=\{planSubmitting \|\| planCoursesState\.status !== "ready"\}/);
  assert.match(page, /Chưa tải được học kỳ\./);
  assert.match(page, /disabled=\{\["years", "programs", "cohorts"\]\.some\(/);
});

test("the changes of an update run can be loaded again", () => {
  const panel = read("components/settings/DataSyncPanel.tsx");
  assert.match(panel, /setFailure\(\{ key, text: message\(failure\) \}\)/);
  assert.match(panel, /\[run\.id, run\.status, selected, page, key, attempt\]/);
  assert.match(panel, /setAttempt\(value => value \+ 1\)/);
});

test("a warning list that failed to load can be retried", () => {
  const tab = read("components/warnings/WarningQueueTab.tsx");
  assert.match(tab, /Thử lại/);
  assert.match(tab, /await readApiJson<QueueResponse>\(response\)/);
  assert.match(tab, /await readApiJson<CaseDetail>\(response\)/);
});

test("figures of another term are hidden when the chosen term failed to load", () => {
  const page = read("app/(dashboard)/reports/page.tsx");
  assert.match(page, /setReport\(nextReport\);\s*setReportSelection\(termId\);/);
  assert.match(page, /const otherTermShown = Boolean\(loadError && report && reportSelection !== selectedTermId\);/);
  assert.match(page, /\{!otherTermShown && \(\s*<>/);
  assert.match(page, /report\?\.latestPeriod && !otherTermShown \?/);
});

test("a warning report that fails to load gives the reason the server sent", () => {
  const page = read("app/(dashboard)/reports/page.tsx");
  assert.match(page, /const nextReport = await readApiJson<WarningReport>\(response\);/);
  assert.match(page, /<div role="alert" className="rounded-2xl border border-red-200/);
});
