import assert from "node:assert/strict";
import test from "node:test";
import { ExportService } from "../lib/services/export";
import { ReportsService } from "../lib/services/reports";
import { graduationExportRefusal } from "../lib/services/graduation-blocking";

const report = (latestPeriod: object | null) => ({
  latestPeriod, items: [], totalPages: 1, policy: { name: "Policy", version: 1 },
  reportContext: { isSummer: false, note: "", participantStudents: 0, scopedStudents: 5 },
  counts: { students: 5, high: 0, medium: 0, safe: 0, unassessed: 5 },
});

async function withReport(value: object, run: () => Promise<void>) {
  const original = ReportsService.academicWarningStudents;
  ReportsService.academicWarningStudents = (async () => value) as unknown as typeof original;
  try { await run(); } finally { ReportsService.academicWarningStudents = original; }
}

test("a chosen term without any assessment is refused with its reason, not exported as zeros", () =>
  withReport(report({ label: "HK01 (2026-2027)", evaluated: 0 }), () => assert.rejects(
    ExportService.create("xlsx", "warnings", { academicTermId: "term" }, {}),
    { status: 404, message: "Học kỳ này chưa được đánh giá cảnh báo trong phạm vi của bạn, nên chưa có danh sách để xuất." })));

test("nothing assessed at all is refused too", () =>
  withReport(report(null), () => assert.rejects(
    ExportService.create("pdf", "warnings", {}, {}),
    { status: 404, message: "Chưa có học kỳ nào được đánh giá cảnh báo, nên chưa có danh sách để xuất." })));

test("an assessed term without anyone at risk still exports its summary", () =>
  withReport(report({ label: "HK02 2025-2026", evaluated: 5 }), async () => {
    const file = await ExportService.create("xlsx", "warnings", { academicTermId: "term" }, {});
    assert.equal(file!.rowCount, 0);
  }));

test("graduation files say whether the run or the final cohort is missing", () => {
  assert.equal(graduationExportRefusal({ hasRuns: false, hasFinalCohort: false, termLabel: "HK02 2025-2026" }),
    "Chưa có đợt xét tốt nghiệp ở học kỳ này.");
  assert.equal(graduationExportRefusal({ hasRuns: true, hasFinalCohort: false, termLabel: "HK02 2025-2026" }),
    "Chưa có khóa năm cuối ở học kỳ này.");
  assert.equal(graduationExportRefusal({ hasRuns: false, hasFinalCohort: false, termLabel: null }),
    "Chưa có đợt xét tốt nghiệp ở học kỳ này.");
  assert.equal(graduationExportRefusal({ hasRuns: true, hasFinalCohort: true, termLabel: "HK02 2025-2026" }), null);
});

test("a term whose every result is short of data was assessed, so it still exports", () => {
  const value = report({ label: "HK02 2025-2026", evaluated: 0 });
  return withReport({ ...value, reportContext: { ...value.reportContext, persistedResultCount: 3 } }, async () => {
    const file = await ExportService.create("xlsx", "warnings", { academicTermId: "term" }, {});
    assert.equal(file!.rowCount, 0);
  });
});
