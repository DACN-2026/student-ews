import assert from "node:assert/strict";
import test from "node:test";
import { buildStudentWarningTimeline, formatWarningHistoryEvent, interventionHistoryDetails, latestEpisodeActivity, mergeRepeatedWarningEvents, supportEpisodeGroups, type SupportEpisode, type WarningHistoryEvent } from "../../frontend/lib/warning-history";

const event = (id: string, eventType: string, details: Record<string, unknown>, sourceRunId: string | null = "old-run"): WarningHistoryEvent => ({
  id, caseId: "case", eventType, details, sourceRunId, actor: null, systemGenerated: true, createdAt: "2026-10-07T05:11:03Z",
});
const scan = (id: string, runId: string, businessStatus: string) => ({ id, runId, businessStatus, createdAt: "2026-10-07T05:11:03Z", maxSeverity: "none", termCode: "HK02", academicYear: "2025-2026" });

test("student timeline includes the exact case events without duplicating their scan", () => {
  const events = [event("created", "CASE_CREATED", {}), event("detected", "WARNING_DETECTED", { businessStatus: "HIGH_RISK" }),
    event("changed", "RISK_STATUS_CHANGED", { from: "HIGH_RISK", to: "NORMAL" }, "new-run")];
  const before = JSON.stringify(events);
  const timeline = buildStudentWarningTimeline(events, [scan("old", "old-run", "HIGH_RISK"), scan("new", "new-run", "NORMAL")]);
  assert.deepEqual(timeline, events.map(formatWarningHistoryEvent));
  assert.equal(timeline.length, 3);
  assert.equal(timeline[2].detail, "Chưa ghi nhận nguy cơ (lần đánh giá trước: Nguy cơ cao)");
  assert.equal(timeline[2].color, "bg-emerald-500");
  assert.equal(JSON.stringify(events), before);
});

test("normal and insufficient scans are never mislabeled as yellow warnings", () => {
  const timeline = buildStudentWarningTimeline([], [scan("normal", "r1", "NORMAL"), scan("partial", "r2", "PARTIAL_NO_RISK"),
    scan("unknown", "r3", "INSUFFICIENT_DATA"), scan("monitor", "r4", "MONITORING")]);
  assert.equal(timeline[0].title, "Kết quả đánh giá: Chưa ghi nhận nguy cơ");
  assert.equal(timeline[1].color, "bg-emerald-500");
  assert.equal(timeline[2].title, "Kết quả đánh giá: Chưa đủ dữ liệu");
  assert.equal(timeline[3].title, "Kết quả đánh giá: Cần chú ý");
});

test("intervention and warning events retain the same actor, full content, time and source metrics", () => {
  const recorded = { ...event("help", "INTERVENTION_RECORDED", { interventionType: "DIRECT_COUNSELING", content: "Đã gặp sinh viên", result: "Thống nhất kế hoạch", note: "Theo dõi tuần sau" }, null),
    systemGenerated: false, actor: { userId: "teacher", displayName: "Cố vấn" } };
  const detected = { ...event("warn", "WARNING_DETECTED", { businessStatus: "HIGH_RISK" }),
    warningContext: { termCode: "HK02", academicYear: "2025-2026", result: { termGpa4: 0, cumulativeGpa4: 2, reasonCount: 1 } } };
  const timeline = buildStudentWarningTimeline([recorded, detected], []);
  assert.equal(timeline[0].actorName, "Cố vấn");
  assert.equal(timeline[0].date, recorded.createdAt);
  assert.ok(timeline[0].detail.includes("Thống nhất kế hoạch · Theo dõi tuần sau"));
  assert.ok(timeline[1].detail.includes("HK02 2025-2026 · 1 nguyên nhân · GPA kỳ 0,00 · GPA tích lũy 2,00"));
});

test("support journal distinguishes actual occurrence from recording time and preserves old and optional notes", () => {
  const recorded = event("help", "INTERVENTION_RECORDED", {
    interventionType: "CONTACT", occurredAt: "2026-10-06T02:30:00Z", note: "Ghi chú\nDòng thứ hai",
  }, null);
  assert.deepEqual(interventionHistoryDetails(recorded), {
    typeLabel: "Liên hệ sinh viên", occurredAt: "2026-10-06T02:30:00Z", note: "Ghi chú\nDòng thứ hai", legacyResult: "", legacyFollowUpAt: "",
  });
  assert.equal(interventionHistoryDetails(event("blank", "INTERVENTION_RECORDED", { interventionType: "REMINDER", note: null })).note, "");
  const legacy = interventionHistoryDetails(event("old", "INTERVENTION_RECORDED", { interventionType: "DIRECT_COUNSELING", content: "Nội dung trước đây", note: "Ghi chú cũ", result: "Kết quả cũ", occurredAt: "invalid" }));
  assert.equal(legacy.note, "Nội dung trước đây\nGhi chú cũ");
  assert.equal(legacy.legacyResult, "Kết quả cũ");
  assert.equal(legacy.occurredAt, "2026-10-07T05:11:03Z");
});

const warn = (id: string, eventType: string, details: Record<string, unknown>, createdAt: string, extra: Partial<WarningHistoryEvent> = {}): WarningHistoryEvent =>
  ({ ...event(id, eventType, details), createdAt, warningContext: { termCode: "HK02", academicYear: "2025-2026", result: null }, ...extra });

test("repeated lines of one semester and level become one line with a count", () => {
  const high = { businessStatus: "HIGH_RISK" };
  const rows = [
    warn("a", "WARNING_DETECTED", high, "2026-10-07T05:00:00Z"),
    warn("c", "WARNING_DETECTED", high, "2026-10-11T05:00:00Z"),
    warn("b", "RISK_STATUS_CHANGED", { from: "HIGH_RISK", to: "MONITORING" }, "2026-10-09T05:00:00Z"),
    warn("d", "WARNING_DETECTED", high, "2026-10-12T05:00:00Z"),
    warn("e", "RISK_STATUS_CHANGED", { from: "HIGH_RISK", to: "MONITORING" }, "2026-10-08T05:00:00Z"),
  ];
  const before = JSON.stringify(rows);
  const merged = mergeRepeatedWarningEvents(rows);
  assert.deepEqual(merged.map((row) => [row.id, row.repeat?.count ?? 1]), [["d", 3], ["b", 2]]);
  assert.equal(merged[0].repeat?.firstAt, "2026-10-07T05:00:00Z");
  assert.match(formatWarningHistoryEvent(merged[0]).repeatNote, /^Ghi 3 lần, lần đầu .*07\/10\/2026/);
  assert.equal(formatWarningHistoryEvent(rows[0]).repeatNote, "");
  assert.equal(JSON.stringify(rows), before);
});

test("another level, semester, case, an unknown semester or a person's action is never merged", () => {
  const at = "2026-10-07T05:00:00Z";
  const high = { businessStatus: "HIGH_RISK" };
  const person = { systemGenerated: false, warningContext: null };
  const rows = [
    warn("base", "WARNING_DETECTED", high, at),
    warn("level", "WARNING_DETECTED", { businessStatus: "MONITORING" }, at),
    warn("term", "WARNING_DETECTED", high, at, { warningContext: { termCode: "HK01", academicYear: "2025-2026", result: null } }),
    warn("year", "WARNING_DETECTED", high, at, { warningContext: { termCode: "HK02", academicYear: "2024-2025", result: null } }),
    warn("case", "WARNING_DETECTED", high, at, { caseId: "other" }),
    warn("unknown-1", "WARNING_DETECTED", high, at, { warningContext: null }),
    warn("unknown-2", "WARNING_DETECTED", high, at, { warningContext: null }),
    warn("down", "RISK_STATUS_CHANGED", { from: "HIGH_RISK", to: "MONITORING" }, at),
    warn("up", "RISK_STATUS_CHANGED", { from: "MONITORING", to: "HIGH_RISK" }, at),
    warn("status-1", "STATUS_CHANGED", { from: "OPEN", to: "IN_PROGRESS" }, at, person),
    warn("status-2", "STATUS_CHANGED", { from: "OPEN", to: "IN_PROGRESS" }, at, person),
  ];
  const merged = mergeRepeatedWarningEvents(rows);
  assert.equal(merged.length, rows.length);
  assert.ok(merged.every((row) => !row.repeat));
});

const episodes: SupportEpisode[] = [
  { caseId: "old", status: "RESOLVED", openedAt: "2026-09-29T05:00:00Z", resolvedAt: "2026-10-09T05:00:00Z" },
  { caseId: "new", status: "OPEN", openedAt: "2026-10-11T05:00:00Z", resolvedAt: null },
];
const activity = (id: string, caseId: string, createdAt: string): WarningHistoryEvent =>
  ({ ...event(id, "INTERVENTION_RECORDED", { interventionType: "CONTACT" }, null), caseId, createdAt, systemGenerated: false });

test("several episodes are labelled and an episode without activity still shows", () => {
  const groups = supportEpisodeGroups([activity("a", "old", "2026-10-01T05:00:00Z"), activity("b", "old", "2026-10-02T05:00:00Z")], episodes, "new");
  assert.deepEqual(groups.map((group) => [group.caseId, group.label, group.current, group.events.map((row) => row.id)]), [
    ["new", "Đợt hỗ trợ 2 · mở 11/10/2026 · Chưa xử lý", true, []],
    ["old", "Đợt hỗ trợ 1 · mở 29/09/2026 · hoàn tất 09/10/2026", false, ["b", "a"]],
  ]);
});

test("the opened case is the current episode, otherwise the newest one", () => {
  const current = (caseId?: string) => supportEpisodeGroups([], episodes, caseId).filter((group) => group.current).map((group) => group.caseId);
  assert.deepEqual(current("old"), ["old"]);
  assert.deepEqual(current(undefined), ["new"]);
  assert.deepEqual(current("missing"), ["new"]);
});

test("one episode keeps a single unlabelled log", () => {
  const rows = [activity("a", "old", "2026-10-01T05:00:00Z"), activity("b", "old", "2026-10-02T05:00:00Z")];
  for (const list of [[], [episodes[0]]]) {
    const groups = supportEpisodeGroups(rows, list, "old");
    assert.equal(groups.length, 1);
    assert.equal(groups[0].label, null);
    assert.equal(groups[0].current, true);
    assert.deepEqual(groups[0].events.map((row) => row.id), ["b", "a"]);
  }
});

test("the latest activity belongs to the opened episode only", () => {
  const rows = [activity("a", "old", "2026-10-02T05:00:00Z"), activity("b", "old", "2026-10-01T05:00:00Z")];
  assert.equal(latestEpisodeActivity(rows, "old")?.id, "a");
  assert.equal(latestEpisodeActivity(rows, "new"), undefined);
  assert.equal(latestEpisodeActivity(rows, undefined), undefined);
});
