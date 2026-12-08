import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { supportLogEntries, supportLogOccurredAt } from "../lib/support-log";
import type { WarningHistoryEvent } from "../lib/warning-history";

const event = (id: string, eventType: string, createdAt: string, details: Record<string, unknown> = {}): WarningHistoryEvent =>
  ({ id, eventType, createdAt, details, systemGenerated: false, sourceRunId: null, actor: { userId: "u", displayName: "Cố vấn A" } });

test("the log holds what people recorded, newest contact first and each once", () => {
  const older = event("1", "INTERVENTION_RECORDED", "2026-12-08T03:00:00.000Z", { interventionType: "CONTACT", occurredAt: "2026-12-01T00:00:00.000Z", content: "Gọi điện", result: "Sẽ đăng ký học lại" });
  const newer = event("2", "INTERVENTION_RECORDED", "2026-12-05T03:00:00.000Z", { interventionType: "DIRECT_COUNSELING", occurredAt: "2026-12-05T02:00:00.000Z", content: "Gặp tại khoa" });
  const entries = supportLogEntries([older, event("3", "WARNING_DETECTED", "2026-12-06T00:00:00.000Z"), newer], [newer]);
  assert.deepEqual(entries.map(entry => entry.id), ["2", "1"]);
  assert.equal(entries[1].type, "Liên hệ sinh viên");
  assert.equal(entries[1].day, "01/12/2026", "a day is enough to read the log by");
  assert.equal(entries[0].day, "05/12/2026");
  assert.equal(entries[1].note, "Gọi điện");
  assert.equal(entries[1].result, "Sẽ đăng ký học lại");
  assert.equal(entries[1].author, "Cố vấn A");
});

test("a past day is kept as a day, and today as this moment so it is never in the future", () => {
  const now = new Date(2026, 11, 9, 3, 0);
  assert.equal(supportLogOccurredAt("2026-12-01", now), "2026-12-01T00:00:00.000Z");
  assert.equal(supportLogOccurredAt("2026-12-09", now), now.toISOString());
});

test("the warning tab records and lists contacts, without statuses or appointments", () => {
  const workspace = fs.readFileSync("components/warnings/StudentWarningWorkspace.tsx", "utf8");
  // In sight, right under the contact button: not one of the closed records at the foot.
  assert.match(workspace, /<SupportLog/);
  assert.ok(workspace.indexOf("<SupportLog") < workspace.indexOf("<CaseReasons"));
  assert.doesNotMatch(workspace, /<Record title="Nhật ký theo dõi"/);
  const log = fs.readFileSync("components/warnings/SupportLog.tsx", "utf8");
  assert.match(log, /interventions\/\$\{caseId\}\/activities/);
  assert.doesNotMatch(log, /follow-up|nextFollowUpAt|\/status/);
});

test("the list's detail panel has the same log, above the reasons", () => {
  const queue = fs.readFileSync("components/warnings/WarningQueueTab.tsx", "utf8");
  assert.match(queue, /<SupportLog/);
  assert.ok(queue.indexOf("<SupportLog") < queue.indexOf("<CaseReasons"));
});

const source = (file: string) => fs.readFileSync(`components/warnings/${file}`, "utf8");

test("saving a note says so and leaves the contact mark to its own button", () => {
  const log = source("SupportLog.tsx");
  assert.match(log, /role="status"/);
  assert.doesNotMatch(log, /type="checkbox"|markContact|\/contact/);
});

test("typed text is asked about before it is lost, and a saved note is not", () => {
  assert.match(source("SupportLog.tsx"), /Viết tiếp ghi chú/);
  const queue = source("WarningQueueTab.tsx");
  assert.match(queue, /hasUnsavedChanges=\{unsaved\}/);
  assert.match(queue, /onClick=\{closePanel\}/);
  assert.match(source("StudentWarningWorkspace.tsx"), /useUnsavedChanges\(unsaved\)/);
});

test("the panel believes the list row about the contact, so undo is seen to work", () => {
  assert.doesNotMatch(source("WarningQueueTab.tsx"), /item\?\.contactedAt \?\? current\.contactedAt/);
});
