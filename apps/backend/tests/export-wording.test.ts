import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { buildExportFileName, ExportService } from "../lib/services/export";
import { graduationExportTable } from "../lib/services/graduation-export";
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

test("the graduation file spells out every requirement status", () => {
  const student = (curriculumStatus: string, physicalEducationStatus: string, nationalDefenseStatus: string) => ({
    sStudentId: "TEST", sStudentName: "Thử", sClassName: "TEST", totalCredits: 1, cumulativeGpa4: 2,
    curriculumStatus, physicalEducationStatus, nationalDefenseStatus, finalStatus: "NOT_ELIGIBLE", reasons: [{ message: "UNKNOWN_REQUIREMENT: Chưa có GPA." }, { message: "MISSING_RULE: Chưa có quy tắc." }],
  });
  const table = graduationExportTable(
    { evaluationCode: "DK-1", cohortCode: "K46", programCode: "TEST", ruleVersion: "v1", totalStudents: 3, expectedEligibleStudents: 0, pendingGradeStudents: 0, notEligibleStudents: 3 },
    [student("PASSED", "NOT_PASSED", "PENDING"), student("NOT_AVAILABLE", "PENDING_CONFIRMATION", "FAILED"), student("SOMETHING_NEW", "PASSED", "PASSED")],
  );
  assert.deepEqual(table.rows.map(row => [row.curriculum, row.physical, row.defense]), [
    ["Đã đạt", "Chưa đạt", "Chờ hoàn thành / xác nhận"],
    ["Chưa thể đánh giá", "Chờ xác nhận", "Chưa đạt"],
    ["Chưa thể đánh giá", "Đã đạt", "Đã đạt"],
  ]);
  assert.equal(table.rows[0].status, "Chưa đủ điều kiện");
  assert.equal(table.rows[0].reasons, "Chưa có GPA.; Chưa có quy tắc.");
  assert.doesNotMatch(table.subtitle ?? "", /Rule /);
});

test("file names carry the date in Vietnam, also in the first seven hours of a day", () => {
  assert.equal(vietnamDate(new Date("2026-09-19T18:00:00Z")), "2026-09-20");
  assert.equal(vietnamDate(new Date("2026-09-19T16:59:00Z")), "2026-09-19");
  assert.equal(buildExportFileName("warnings", "xlsx", new Date("2026-09-19T18:00:00Z")), "bao_cao_canh_bao_2026-09-20.xlsx");
});
