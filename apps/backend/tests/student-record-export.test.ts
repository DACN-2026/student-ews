import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { workbookBuffer } from "../lib/services/export";
import { decisionExportTable, feePolicyExportTable } from "../lib/services/student-record-export";

const student = { sStudentId: "SV01", sFullName: "Sinh viên Một" };
const values = (table: { columns: Array<{ key: string }>; rows: Array<Record<string, unknown>> }) =>
  table.rows.map(row => table.columns.map(column => row[column.key]));

test("a student's decisions export as a readable sheet", async () => {
  const table = decisionExportTable(student, [
    { decisionNumber: "01/QĐ", title: "Cảnh báo học tập", signDate: "2026-03-05", termId: "HK01", yearStudy: "2025-2026",
      isAcademicWarning: true, reason: "Điểm thấp", fullText: "Toàn văn" },
    { decisionNumber: "", title: "Khen thưởng", signDate: null, termId: "2", yearStudy: null, isAcademicWarning: false, reason: "", fullText: "Khen thưởng" },
  ]);
  assert.deepEqual(table.columns.map(column => column.header),
    ["Số quyết định", "Tên quyết định", "Ngày ký", "Học kỳ áp dụng", "Loại", "Nội dung"]);
  assert.deepEqual(values(table), [
    ["01/QĐ", "Cảnh báo học tập", "05/03/2026", "HK01 2025-2026", "Cảnh báo học vụ", "Điểm thấp"],
    ["—", "Khen thưởng", "—", "HK02", "Khác", "—"],
  ]);
  assert.equal(table.subtitle, "Sinh viên Một · SV01 · 2 quyết định");

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await workbookBuffer(table) as unknown as ArrayBuffer);
  assert.equal(workbook.worksheets[0].getCell("A5").value, "01/QĐ");
});

test("a student's fee policies export as a readable sheet, also when there is none", async () => {
  const table = feePolicyExportTable(student, [
    { policyName: "Con thương binh", coefficientPercent: 70.5, termId: null, yearStudy: null, decisionNumber: null },
  ]);
  assert.deepEqual(table.columns.map(column => column.header),
    ["Tên chính sách / Đối tượng", "Tỷ lệ miễn giảm (%)", "Học kỳ", "Số quyết định"]);
  assert.deepEqual(values(table), [["Con thương binh", 70.5, "Chưa rõ kỳ", "—"]]);
  assert.equal(table.subtitle, "Sinh viên Một · SV01 · 1 chính sách");

  const empty = feePolicyExportTable(student, []);
  assert.ok((await workbookBuffer(empty)).length > 0);
});

test("a decision's content is left out only when it repeats the title, however it is spaced or cased", () => {
  const table = decisionExportTable(student, [
    { title: "Quyết định khen  thưởng", reason: " quyết định KHEN thưởng " },
    { title: "Khen thưởng", reason: "Khen thưởng sinh viên giỏi" },
    { title: "Khen thưởng", reason: null, fullText: null },
  ]);
  assert.deepEqual(table.rows.map(row => row.content), ["—", "Khen thưởng sinh viên giỏi", "—"]);
});
