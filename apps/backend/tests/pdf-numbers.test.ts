import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import PDFDocument from "pdfkit";
import { prisma } from "../lib/prisma";
import { ExportService, reportPdfBuffer } from "../lib/services/export";
import { AcademicWarningsService } from "../lib/services/academic-warnings";
import { StudentTrainingProgressService } from "../lib/services/student-training-progress";

/** Everything written into the next PDF, in order. */
function written(context: TestContext) {
  const lines: string[] = [];
  const prototype = PDFDocument.prototype as unknown as Record<string, (...input: unknown[]) => unknown>;
  const original = prototype.text;
  prototype.text = function (this: unknown, ...input: unknown[]) { lines.push(String(input[0])); return original.apply(this, input); };
  context.after(() => { prototype.text = original; });
  return lines;
}

function stub(context: TestContext, target: object, key: string, value: unknown) {
  const record = target as Record<string, unknown>, old = record[key];
  record[key] = value;
  context.after(() => { record[key] = old; });
}

test("a list PDF writes decimals with a comma and every GPA with two of them", async context => {
  const lines = written(context);
  await reportPdfBuffer({
    title: "Thử", sheetName: "Thử",
    columns: [{ header: "MSSV", key: "studentCode" }, { header: "GPA học kỳ", key: "gpa" }, { header: "Tỷ lệ", key: "rate" }, { header: "Năm", key: "year" }],
    rows: [{ studentCode: "TEST", gpa: 2, rate: 66.666, year: 2026 }],
  });
  assert.ok(lines.includes("GPA học kỳ: 2,00\nTỷ lệ: 66,67\nNăm: 2026"), lines.join(" | "));
});

test("the student profile PDF writes each GPA the way the screens do", async context => {
  const lines = written(context);
  const id = "11111111-1111-4111-8111-111111111111";
  stub(context, prisma.student, "findFirst", async () => ({ id, sStudentId: "TEST", sFullName: "Thử", sClassStudentId: "TEST", sStudyProgramId: "TEST", sBirthDate: new Date("2004-01-01T00:00:00Z"), sGender: "Nam" }));
  stub(context, prisma.studentTermSummary, "findMany", async () => [{ academicTermId: id, sProgramCode: "TEST", gpa4: 2.5, cumulativeGpa4: 3, creditsEarned: 15 }]);
  stub(context, prisma.studentConductRecord, "findMany", async () => []);
  stub(context, prisma.studentDecision, "findMany", async () => []);
  stub(context, prisma.warningAction, "findMany", async () => []);
  stub(context, prisma, "$queryRaw", async () => [{ id, label: "HK01 2026-2027" }]);
  stub(context, AcademicWarningsService, "getStudentOverview", async () => ({ warningHistory: [{ runMode: "OFFICIAL", isSummer: false, termCode: "HK01", academicYear: "2026-2027", businessStatus: "MONITORING", termGpa4: 1.5, cumulativeGpa4: 2, reasonCount: 1 }] }));
  stub(context, StudentTrainingProgressService, "getStudentTrainingProgress", async () => null);
  await ExportService.create("pdf", "student-profile", { studentId: id }, {});
  const text = lines.join("\n");
  assert.match(text, /GPA hệ 4: 2,50 · GPA tích lũy: 3,00 · Tín chỉ đạt: 15/);
  assert.match(text, /GPA kỳ 1,50 · GPA tích lũy 2,00/);
  assert.doesNotMatch(text, /GPA[^\n]*\d\.\d/);
});
