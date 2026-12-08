import assert from "node:assert/strict";
import { settingsTabs } from "../lib/settings-tabs";
import fs from "node:fs";
import test from "node:test";
import { changedFields, countsSummary, emptiedMessage, freshnessLabel, newClassesMessage, shrinkMessage, syncStatusLabel, SYNC_TABLE_LABELS } from "../lib/data-sync";

test("sync states and freshness read in Vietnamese", () => {
  assert.deepEqual((["running", "completed", "failed", "needs_confirmation", "recalculation_failed"] as const).map(status => syncStatusLabel(status)),
    ["Đang cập nhật", "Đã xong", "Thất bại", "Chờ xác nhận", "Đã cập nhật, tính lại chưa xong"]);
  assert.equal(syncStatusLabel("completed", "preview"), "Đã xem trước");
  assert.equal(freshnessLabel(null), "Chưa cập nhật dữ liệu lần nào");
  assert.equal(freshnessLabel("2026-11-26T03:05:00.000Z"), "Dữ liệu cập nhật lúc 10:05 26/11/2026");
  assert.equal(freshnessLabel("2026-11-26T03:05:00.000Z", true), "Dữ liệu cập nhật lúc 10:05 26/11/2026 · Kết quả cảnh báo, tiến độ chưa tính lại xong");
  assert.equal(shrinkMessage([{ table: "trainingProgramCourses", before: 569, after: 355 }]), "Học phần CTĐT: 569 → 355");
});

test("rows lost by single owners are named", () => {
  assert.equal(emptiedMessage([{ table: "studentCourseOfferings", owners: 2 }, { table: "studentConductRecords", owners: 1 }, { table: "studentDecisions", owners: 3 }]),
    "Đăng ký học phần: 2 lượt sinh viên – học kỳ; Điểm rèn luyện: 1 lượt lớp – học kỳ; Quyết định: 3 sinh viên");
});

test("confirming names the run that was reviewed", () => {
  const panel = fs.readFileSync("components/settings/DataSyncPanel.tsx", "utf8");
  assert.match(panel, /confirmRunId/);
  assert.doesNotMatch(panel, /confirmShrink/);
});

test("classes come from the source: nothing to pick, and new ones are named", () => {
  const panel = fs.readFileSync("components/settings/DataSyncPanel.tsx", "utf8");
  assert.doesNotMatch(panel, /sync\/classes|ClassList|type="checkbox"/);
  assert.match(panel, /newClassesMessage\(open\.summary\.newClasses!?\)/);
  assert.equal(newClassesMessage(["ITK50A", "ITK50B"]), "Lớp mới: ITK50A, ITK50B");
});

test("every synced table has a name and counts leave out what did not happen", () => {
  assert.equal(Object.keys(SYNC_TABLE_LABELS).length, 18);
  assert.equal(countsSummary({ insert: 3, update: 0, revive: 1, remove: 2 }), "Thêm 3 · Khôi phục 1 · Gỡ 2");
  assert.equal(countsSummary({ insert: 0, update: 0, revive: 0, remove: 0 }), "Không đổi");
});

test("a change shows only the values that differ, never the raw source record", () => {
  assert.deepEqual(changedFields({ action: "update", before: { gpa4: 2, sProgramCode: "P", sourcePayload: { a: 1 } }, after: { gpa4: 2.5, sProgramCode: "P", sourcePayload: { a: 2 } } }),
    [{ field: "gpa4", label: "GPA hệ 4", before: "2", after: "2.5" }]);
  assert.deepEqual(changedFields({ action: "update", before: { sNote: null }, after: { sNote: "Ghi chú" } }), [{ field: "sNote", label: "Ghi chú", before: "—", after: "Ghi chú" }]);
  assert.deepEqual(changedFields({ action: "update", before: { sBirthDate: "2003-02-28T00:00:00.000Z" }, after: { sBirthDate: "2003-02-28T00:00:00.000Z" } }), []);
  assert.deepEqual(changedFields({ action: "insert", before: null, after: { sCredits: 3 } }), []);
});

test("the settings page and menu open for the data update permission", () => {
  assert.deepEqual(settingsTabs(permission => permission === "data.sync").map(tab => tab.id), ["data"]);
  assert.match(fs.readFileSync("components/Sidebar.tsx", "utf8"), /permissions: SETTINGS_PERMISSIONS/);
  assert.match(fs.readFileSync("app/(dashboard)/rbac/page.tsx", "utf8"), /"data\.sync"/);
  assert.match(fs.readFileSync("components/DashboardShell.tsx", "utf8"), /<DataFreshness/);
});
