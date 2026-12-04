import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { buildExportFileName, ExportService } from "../lib/services/export";
import { ReportsService } from "../lib/services/reports";
import { vietnamDate } from "../lib/utils/local-date";

test("the warning file gives each reason as the saved Vietnamese sentence, not its code", async context => {
  const original = ReportsService.academicWarningStudents;
  context.after(() => { ReportsService.academicWarningStudents = original; });
  ReportsService.academicWarningStudents = (async () => ({
    totalPages: 1,
    reportContext: { isSummer: false },
    latestPeriod: { label: "HK02 2025-2026" },
    policy: { name: "Chính sách", version: 1 },
    counts: { students: 1, high: 1, medium: 0, safe: 0, unassessed: 0 },
    items: [{
      studentCode: "TEST-1", studentName: "Sinh viên thử", classCode: "TEST", programCode: "TEST", severity: "high",
      termGpa4: 1, cumulativeGpa4: 1, resolvedActions: 0,
      reasonCodes: ["TRAINING_PROGRESS_DEFICIT_RED", "FAILED_CREDIT_RATIO_THRESHOLD_BREACHED"],
      reasonTitles: ["Chậm tiến độ học tập 20 tín chỉ", "Không đạt quá nhiều tín chỉ trong học kỳ"],
    }],
  })) as unknown as typeof original;

  const artifact = await ExportService.create("xlsx", "warnings", {}, {});
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(artifact!.body as unknown as ArrayBuffer);
  const cells: string[] = [];
  workbook.eachSheet(sheet => sheet.eachRow(row => row.eachCell(cell => { cells.push(String(cell.value)); })));
  assert.ok(cells.includes("Chậm tiến độ học tập 20 tín chỉ; Không đạt quá nhiều tín chỉ trong học kỳ"), cells.join(" | "));
  assert.ok(!cells.some(cell => /TRAINING_PROGRESS|BREACHED/.test(cell)));
});

test("file names carry the date in Vietnam, also in the first seven hours of a day", () => {
  assert.equal(vietnamDate(new Date("2026-09-19T18:00:00Z")), "2026-09-20");
  assert.equal(vietnamDate(new Date("2026-09-19T16:59:00Z")), "2026-09-19");
  assert.equal(buildExportFileName("warnings", "xlsx", new Date("2026-09-19T18:00:00Z")), "bao_cao_canh_bao_2026-09-20.xlsx");
});
