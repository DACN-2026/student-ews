import { vietnamDate } from "../utils/local-date";
import { compareStudentOrder } from "../student-list-order";
import { monitoredStudentWhere } from "../student-monitoring-scope";
import { studySemesterLabel } from "../study-semester";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import fs from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { ReportsService } from "@/lib/services/reports";
import { classifyConductScore, conductApproval } from "@/lib/services/conduct";
import { studentIdWhere } from "@/lib/utils/is-uuid";
import { AcademicWarningsService } from "./academic-warnings";
import { StudentTrainingProgressService } from "./student-training-progress";
import type { Prisma } from "@prisma/client";
import { ApiError } from "../utils/api-error";
import { decisionTitle } from "./decision-title";
import { supportLog, supportStatusName, supportTypeName } from "./support-log";
import { EARLY_WARNING_CASE_TYPE, SUPERSEDED_EARLY_WARNING_CASE_TYPE } from "./warning-case-types";

export const EXPORT_FORMATS = ["xlsx", "pdf"] as const;
export const EXPORT_TYPES = ["warnings", "progress", "conduct", "support", "student-profile"] as const;

export type ExportFormat = (typeof EXPORT_FORMATS)[number];
export type ExportType = (typeof EXPORT_TYPES)[number];

export type ReportExportFilters = {
  academicTermId?: string;
  academicYearId?: string;
  classCode?: string;
  cohortId?: string;
  programCode?: string;
  severity?: string;
  studentId?: string;
};

type ExportColumn = {
  header: string;
  key: string;
  width?: number;
};

export type ExportTable = {
  title: string;
  subtitle?: string;
  sheetName: string;
  columns: ExportColumn[];
  rows: Array<Record<string, string | number | null>>;
  summary?: Array<[string, string | number]>;
  /** Further sheets of the same workbook, before the summary. */
  extraSheets?: ExportTable[];
};

export type ExportArtifact = {
  body: Buffer;
  contentType: string;
  fileName: string;
  rowCount: number;
};

const numberOrNull = (value: unknown) => value == null ? null : Number(value);

export function safeExportStem(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 90) || "bao_cao";
}

export function buildExportFileName(type: ExportType, format: ExportFormat, date = new Date()) {
  const labels: Record<ExportType, string> = {
    warnings: "bao_cao_canh_bao",
    progress: "tong_hop_tien_do_ctdt",
    conduct: "bao_cao_ren_luyen",
    support: "nhat_ky_ho_tro",
    "student-profile": "ho_so_sinh_vien",
  };
  return `${safeExportStem(labels[type])}_${vietnamDate(date)}.${format}`;
}

export function parseExportParameter<T extends string>(value: string | null, allowed: readonly T[], name: string): T {
  if (value && allowed.includes(value as T)) return value as T;
  throw new Error(`Giá trị ${name} không hợp lệ; chỉ nhận: ${allowed.join(", ")}.`);
}

function styleWorksheet(sheet: ExcelJS.Worksheet, table: ExportTable) {
  sheet.views = [{ state: "frozen", ySplit: 4 }];
  sheet.mergeCells(1, 1, 1, table.columns.length);
  const title = sheet.getCell(1, 1);
  title.value = table.title;
  title.font = { bold: true, size: 16, color: { argb: "FF173B2B" } };
  title.alignment = { vertical: "middle", horizontal: "left" };
  sheet.getRow(1).height = 26;

  sheet.mergeCells(2, 1, 2, table.columns.length);
  const subtitle = sheet.getCell(2, 1);
  subtitle.value = table.subtitle || `Tạo lúc ${new Date().toLocaleString("vi-VN")}`;
  subtitle.font = { italic: true, size: 10, color: { argb: "FF64748B" } };

  const header = sheet.getRow(4);
  header.height = 24;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF166534" } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = { bottom: { style: "thin", color: { argb: "FF14532D" } } };
  });

  for (let index = 5; index <= sheet.rowCount; index += 1) {
    const row = sheet.getRow(index);
    row.alignment = { vertical: "top", wrapText: true };
    if (index % 2 === 0) {
      row.eachCell((cell) => {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDF4" } };
      });
    }
  }
  sheet.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: table.columns.length } };
}

export async function workbookBuffer(table: ExportTable) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "SEWS";
  workbook.created = new Date();
  for (const part of [table, ...(table.extraSheets ?? [])]) {
    const sheet = workbook.addWorksheet(part.sheetName.slice(0, 31));
    sheet.columns = part.columns.map((column) => ({ key: column.key, width: column.width || 18 }));
    sheet.getRow(4).values = part.columns.map(column => column.header);
    sheet.addRows(part.rows);
    styleWorksheet(sheet, part);
  }

  if (table.summary?.length) {
    const summary = workbook.addWorksheet("Tổng hợp");
    summary.columns = [{ header: "Chỉ số", key: "label", width: 38 }, { header: "Giá trị", key: "value", width: 22 }];
    summary.addRows(table.summary.map(([label, value]) => ({ label, value })));
    summary.getRow(1).eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF166534" } };
    });
  }
  const data = await workbook.xlsx.writeBuffer();
  return Buffer.from(data);
}

function pdfBuffer(render: (document: PDFKit.PDFDocument) => void) {
  return new Promise<Buffer>((resolve, reject) => {
    const document = new PDFDocument({ size: "A4", margin: 42, bufferPages: true, info: { Creator: "SEWS" } });
    const chunks: Buffer[] = [];
    document.on("data", (chunk: Buffer) => chunks.push(chunk));
    document.on("error", reject);
    document.on("end", () => resolve(Buffer.concat(chunks)));
    const fontPath = (fileName: string) => {
      const relative = path.join("assets", "fonts", fileName);
      const candidates = [path.resolve(process.cwd(), relative), path.resolve(process.cwd(), "apps/backend", relative)];
      const found = candidates.find((candidate) => fs.existsSync(candidate));
      if (!found) throw new Error(`Không tìm thấy phông chữ để tạo PDF: ${fileName}`);
      return found;
    };
    // CSS unicode-range subsets omit ordinary Latin letters and digits. PDFKit
    // needs one font containing every glyph used by the document.
    const regularFont = fontPath("NotoSans-400.ttf");
    const boldFont = fontPath("NotoSans-700.ttf");
    document.registerFont("Noto", regularFont);
    document.registerFont("NotoBold", boldFont);
    render(document);
    const range = document.bufferedPageRange();
    for (let index = range.start; index < range.start + range.count; index += 1) {
      document.switchToPage(index);
      const bottomMargin = document.page.margins.bottom;
      document.page.margins.bottom = 0;
      document.font("Noto").fontSize(8).fillColor("#64748b")
        .text(`SEWS · Trang ${index + 1}/${range.count}`, 42, 806, { width: 511, align: "right", lineBreak: false });
      document.page.margins.bottom = bottomMargin;
    }
    document.end();
  });
}

function ensurePdfSpace(document: PDFKit.PDFDocument, height = 28) {
  if (document.y + height > 785) document.addPage();
}

function renderPdfHeading(document: PDFKit.PDFDocument, title: string, subtitle?: string) {
  document.font("NotoBold").fontSize(18).fillColor("#14532d").text(title);
  document.moveDown(0.25);
  document.font("Noto").fontSize(9).fillColor("#64748b")
    .text(subtitle || `Thời điểm xuất: ${new Date().toLocaleString("vi-VN")}`);
  document.moveDown(1);
}

/** Numbers as the screens write them: a decimal comma, no thousands mark (years are numbers too). */
function pdfValue(value: unknown, isGpa: boolean) {
  if (typeof value !== "number") return value ?? "—";
  return value.toLocaleString("vi-VN", { useGrouping: false, minimumFractionDigits: isGpa ? 2 : 0, maximumFractionDigits: 2 });
}

function renderPdfTable(document: PDFKit.PDFDocument, table: ExportTable) {
  renderPdfHeading(document, table.title, table.subtitle);
  if (table.summary?.length) {
    for (const [label, value] of table.summary) {
      document.font("NotoBold").fontSize(9).fillColor("#334155").text(`${label}: `, { continued: true });
      document.font("Noto").fillColor("#0f172a").text(String(value));
    }
    document.moveDown(0.75);
  }
  for (const [index, row] of table.rows.entries()) {
    const primary = [row.studentCode, row.studentName].filter(Boolean).join(" · ") || `Dòng ${index + 1}`;
    const secondary = table.columns
      .filter((column) => !["studentCode", "studentName"].includes(column.key))
      .map((column) => `${column.header}: ${pdfValue(row[column.key], column.header.includes("GPA"))}`)
      .join("\n");
    const primaryHeight = document.font("NotoBold").fontSize(9).heightOfString(primary, { width: 495 });
    const secondaryHeight = document.font("Noto").fontSize(8).heightOfString(secondary, { width: 495 });
    const rowHeight = primaryHeight + secondaryHeight + 12;
    // Keep ordinary rows together. Truly long rows can flow over pages rather
    // than being clipped or forcing an endless series of page breaks.
    ensurePdfSpace(document, rowHeight <= 743 ? rowHeight : 65);
    const y = document.y;
    document.font("NotoBold").fontSize(9).fillColor("#0f172a").text(primary, 50, y, { width: 495 });
    // Flow every field over as many lines/pages as needed. A fixed-height card
    // silently truncated reasons and omitted the final columns entirely.
    document.font("Noto").fontSize(8).fillColor("#475569").text(secondary, 50, document.y + 4, { width: 495 });
    document.moveDown(0.65);
  }
}

export function reportPdfBuffer(table: ExportTable) {
  return pdfBuffer((document) => renderPdfTable(document, table));
}

async function warningTable(filters: ReportExportFilters, studentScope: Prisma.StudentWhereInput): Promise<ExportTable> {
  const report = await ReportsService.academicWarningStudents({ ...filters, page: 1, pageSize: 1000 }, studentScope);
  // A term nobody has been assessed in is not a term without warnings.
  if (!report.latestPeriod) {
    throw new ApiError("Chưa có học kỳ nào được đánh giá cảnh báo, nên chưa có danh sách để xuất.", "NOT_FOUND", 404);
  }
  // Results that are only short of data count as an assessment: the file reports those students as unassessed.
  if (!report.reportContext.isSummer && report.latestPeriod.evaluated === 0 && !report.reportContext.persistedResultCount) {
    throw new ApiError("Học kỳ này chưa được đánh giá cảnh báo trong phạm vi của bạn, nên chưa có danh sách để xuất.", "NOT_FOUND", 404);
  }
  const items = [...report.items];
  for (let page = 2; page <= report.totalPages; page += 1) {
    const next = await ReportsService.academicWarningStudents({ ...filters, page, pageSize: 1000 }, studentScope);
    items.push(...next.items);
  }
  const level = (severity: string) => severity === "high" ? "Nguy cơ cao" : "Cần chú ý";
  const isSummer = report.reportContext.isSummer;
  return {
    title: isSummer
      ? "THEO DÕI MÔ TẢ KỲ PHỤ (KHÔNG CHÍNH THỨC)"
      : "BÁO CÁO DANH SÁCH SINH VIÊN CẢNH BÁO",
    subtitle: isSummer
      ? `${report.latestPeriod?.label || "Chưa xác định kỳ"} · ${report.reportContext.note} · ${report.reportContext.participantStudents}/${report.reportContext.scopedStudents} sinh viên có dữ liệu`
      : `${report.latestPeriod?.label || "Chưa xác định kỳ"} · Chính sách: ${report.policy.name} v${report.policy.version}`,
    sheetName: "Cảnh báo",
    columns: [
      { header: "MSSV", key: "studentCode", width: 16 },
      { header: "Họ và tên", key: "studentName", width: 30 },
      { header: "Lớp", key: "classCode", width: 15 },
      { header: "CTĐT", key: "programCode", width: 18 },
      { header: "Mức cảnh báo", key: "severity", width: 20 },
      { header: "GPA học kỳ", key: "termGpa4", width: 14 },
      { header: "GPA tích lũy", key: "cumulativeGpa4", width: 15 },
      { header: "Nguyên nhân", key: "reasons", width: 45 },
      { header: "Hỗ trợ đã giải quyết", key: "resolvedActions", width: 20 },
    ],
    rows: items.map((item) => ({
      studentCode: item.studentCode,
      studentName: item.studentName,
      classCode: item.classCode,
      programCode: item.programCode,
      severity: level(item.severity),
      termGpa4: item.termGpa4,
      cumulativeGpa4: item.cumulativeGpa4,
      reasons: item.reasonTitles.join("; "),
      resolvedActions: item.resolvedActions,
    })),
    summary: [
      ["Tổng sinh viên trong phạm vi", report.counts.students],
      ["Nguy cơ cao", report.counts.high],
      ["Cần chú ý", report.counts.medium],
      ["Đủ dữ liệu và không cảnh báo", report.counts.safe],
      ["Chưa đủ dữ liệu kỳ", report.counts.unassessed],
    ],
  };
}

async function scopedStudents(filters: ReportExportFilters, studentScope: Prisma.StudentWhereInput) {
  let cohortClassCodes: string[] | undefined;
  if (filters.cohortId) {
    cohortClassCodes = (await prisma.class.findMany({
      where: { cohortId: filters.cohortId, deletedAt: null },
      select: { classId: true },
    })).map((item) => item.classId);
  }
  return prisma.student.findMany({
    where: {
      AND: [
        monitoredStudentWhere(),
        studentScope,
        filters.classCode ? { sClassStudentId: filters.classCode } : {},
        filters.programCode ? { sStudyProgramId: filters.programCode } : {},
        cohortClassCodes ? { sClassStudentId: { in: cohortClassCodes } } : {},
      ],
    },
    select: { id: true, sStudentId: true, sFullName: true, sClassStudentId: true, sStudyProgramId: true },
    orderBy: { sStudentId: "asc" },
  });
}

async function conductTable(filters: ReportExportFilters, studentScope: Prisma.StudentWhereInput): Promise<ExportTable> {
  const students = await scopedStudents(filters, studentScope);
  const studentMap = new Map(students.map((item) => [item.id, item]));
  const records = students.length ? await prisma.studentConductRecord.findMany({
    where: {
      studentId: { in: students.map((item) => item.id) },
      ...(filters.academicTermId ? { academicTermId: filters.academicTermId } : {}),
      ...(filters.academicYearId ? { academicYearId: filters.academicYearId } : {}),
    },
    orderBy: [{ academicYearId: "asc" }, { academicTermId: "asc" }, { sStudentId: "asc" }],
  }) : [];
  const [terms, years] = await Promise.all([
    prisma.academicTerm.findMany({ where: { id: { in: [...new Set(records.map((item) => item.academicTermId))] } } }),
    prisma.academicYear.findMany({ where: { id: { in: [...new Set(records.map((item) => item.academicYearId))] } } }),
  ]);
  const termMap = new Map(terms.map((item) => [item.id, item]));
  const yearMap = new Map(years.map((item) => [item.id, item]));
  return {
    title: "BÁO CÁO KẾT QUẢ RÈN LUYỆN",
    sheetName: "Rèn luyện",
    columns: [
      { header: "MSSV", key: "studentCode", width: 16 }, { header: "Họ và tên", key: "studentName", width: 30 },
      { header: "Lớp", key: "classCode", width: 15 }, { header: "CTĐT", key: "programCode", width: 18 },
      { header: "Năm học", key: "academicYear", width: 14 }, { header: "Học kỳ", key: "term", width: 18 },
      { header: "Điểm công nhận", key: "score", width: 18 }, { header: "Xếp loại", key: "classification", width: 16 },
      { header: "Trạng thái", key: "approval", width: 18 },
    ],
    rows: records.map((record) => {
      const student = studentMap.get(record.studentId);
      const score = record.statusId === "1" ? numberOrNull(record.lastScore) : null;
      return {
        studentCode: student?.sStudentId || record.sStudentId,
        studentName: student?.sFullName || "",
        classCode: student?.sClassStudentId || record.sClassStudentId || "",
        programCode: student?.sStudyProgramId || "",
        academicYear: yearMap.get(record.academicYearId)?.sYearCode || "",
        term: termMap.get(record.academicTermId)?.sTermName || termMap.get(record.academicTermId)?.sTermCode || "",
        score,
        classification: score == null ? "" : classifyConductScore(score),
        approval: conductApproval(record.statusId, record.lastScore).label,
      };
    }),
  };
}

async function progressTable(filters: ReportExportFilters, studentScope: Prisma.StudentWhereInput): Promise<ExportTable> {
  const students = await scopedStudents(filters, studentScope);
  const studentIds = students.map((item) => item.id);
  const periodTermIds = filters.academicYearId
    ? (await prisma.academicTerm.findMany({ where: { academicYearId: filters.academicYearId }, select: { id: true } })).map((item) => item.id)
    : undefined;
  const runs = await prisma.trainingProgressCompletionRun.findMany({
        where: {
          status: "completed",
          evaluationMode: "standard", publicationStatus: "active",
          ...(filters.academicTermId || periodTermIds ? { assessmentAcademicTermId: filters.academicTermId || { in: periodTermIds || [] } } : {}),
        },
        orderBy: [{ completedAt: "desc" }, { id: "desc" }],
        select: { id: true, assessmentAcademicTermId: true },
      });
  const terms = await prisma.academicTerm.findMany({ where: { id: { in: runs.map(r => r.assessmentAcademicTermId) } } });
  const years = await prisma.academicYear.findMany({ where: { id: { in: terms.map(t => t.academicYearId) } } });
  const periods = new Map(terms.map(t => [t.id, { year: years.find(y => y.id === t.academicYearId)?.sYearCode || "", term: t.sTermCode, order: t.sTermOrder }]));
  runs.sort((a, b) => {
    const x = periods.get(a.assessmentAcademicTermId), y = periods.get(b.assessmentAcademicTermId);
    return (y?.year || "").localeCompare(x?.year || "") || (y?.order || 0) - (x?.order || 0);
  });
  const rank = new Map(runs.map((r, index) => [r.id, index]));
  const rows = studentIds.length ? await prisma.trainingProgressCompletionStudentResult.findMany({
    where: {
      studentId: { in: studentIds },
      ...(filters.classCode ? { sClassStudentId: filters.classCode } : {}),
      ...(filters.programCode ? { sProgramCode: filters.programCode } : {}),
      runId: { in: runs.map(r => r.id) },
    },
    orderBy: [{ calculatedAt: "desc" }, { sStudentId: "asc" }],
  }) : [];
  const latest = new Map<string, (typeof rows)[number]>();
  rows.sort((a, b) => (rank.get(a.runId) ?? Infinity) - (rank.get(b.runId) ?? Infinity));
  for (const row of rows) if (!latest.has(row.studentId)) latest.set(row.studentId, row);
  return {
    title: "BẢNG TỔNG HỢP TIẾN ĐỘ CHƯƠNG TRÌNH ĐÀO TẠO",
    sheetName: "Tiến độ CTĐT",
    columns: [
      { header: "MSSV", key: "studentCode", width: 16 }, { header: "Họ và tên", key: "studentName", width: 30 },
      { header: "Lớp", key: "classCode", width: 15 }, { header: "CTĐT", key: "programCode", width: 18 },
      { header: "Tiến độ", key: "scheduleStatus", width: 20 }, { header: "Hoàn thành CTĐT", key: "completionStatus", width: 20 },
      { header: "Kế hoạch các kỳ đã qua", key: "duePlans", width: 18 }, { header: "HP bắt buộc thiếu", key: "missingMandatory", width: 18 },
      { header: "TC tự chọn thiếu", key: "missingElectiveCredits", width: 18 }, { header: "HP chờ điểm", key: "pending", width: 15 },
      { header: "Kỳ đánh giá", key: "assessmentPeriod", width: 24 },
    ],
    rows: [...latest.values()].sort((a, b) => a.sStudentId.localeCompare(b.sStudentId)).map((row) => ({
      studentCode: row.sStudentId, studentName: row.sStudentName, classCode: row.sClassStudentId || "", programCode: row.sProgramCode || "",
      scheduleStatus: row.scheduleStatus, completionStatus: row.programCompletionStatus,
      duePlans: `${row.duePlansPassed}/${row.duePlansTotal}`,
      missingMandatory: row.missingMandatoryCourses,
      missingElectiveCredits: row.missingElectiveCredits,
      pending: row.pendingResultCourses,
      assessmentPeriod: (() => { const run = runs.find(r => r.id === row.runId); const period = run ? periods.get(run.assessmentAcademicTermId) : null; return period ? `${period.term} ${period.year}` : "Chưa xác định kỳ"; })(),
    })),
  };
}

async function supportTable(filters: ReportExportFilters, studentScope: Prisma.StudentWhereInput): Promise<ExportTable> {
  const students = await scopedStudents(filters, studentScope);
  const studentMap = new Map(students.map((item) => [item.id, item]));
  const found = students.length ? await prisma.warningAction.findMany({
    where: { studentId: { in: students.map((item) => item.id) } },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  }) : [];
  const actions = found.filter((item) => item.caseType !== SUPERSEDED_EARLY_WARNING_CASE_TYPE);
  const assigneeIds = [...new Set(actions.flatMap((item) => item.assignedUserId ? [item.assignedUserId] : []))];
  const assignees = assigneeIds.length ? await prisma.user.findMany({ where: { id: { in: assigneeIds } }, select: { id: true, fullName: true } }) : [];
  const assigneeMap = new Map(assignees.map((item) => [item.id, item.fullName]));
  return {
    title: "NHẬT KÝ CAN THIỆP VÀ HỖ TRỢ SINH VIÊN",
    sheetName: "Nhật ký hỗ trợ",
    columns: [
      { header: "MSSV", key: "studentCode", width: 16 }, { header: "Họ và tên", key: "studentName", width: 30 },
      { header: "Lớp", key: "classCode", width: 15 }, { header: "Loại hỗ trợ", key: "actionType", width: 24 },
      { header: "Trạng thái", key: "status", width: 18 }, { header: "Người thực hiện", key: "actor", width: 24 },
      { header: "Người phụ trách", key: "assignee", width: 24 }, { header: "Hạn xử lý", key: "dueDate", width: 16 },
      { header: "Hoàn tất lúc", key: "resolvedAt", width: 20 }, { header: "Nội dung", key: "note", width: 55 },
    ],
    rows: actions.map((action) => {
      const student = studentMap.get(action.studentId);
      return {
        studentCode: student?.sStudentId || "", studentName: student?.sFullName || "", classCode: student?.sClassStudentId || "",
        actionType: supportTypeName(action.actionType), status: supportStatusName(action.status), actor: action.actorName || "",
        assignee: action.assignedUserId ? assigneeMap.get(action.assignedUserId) || "" : "",
        dueDate: action.dueDate?.toLocaleDateString("vi-VN") || "",
        resolvedAt: action.resolvedAt?.toLocaleString("vi-VN") || "", note: action.note,
      };
    }),
  };
}

async function studentProfilePdf(studentId: string, studentScope: Prisma.StudentWhereInput) {
  const student = await prisma.student.findFirst({
    where: { AND: [{ ...studentIdWhere(studentId), deletedAt: null }, studentScope] },
  });
  if (!student) return null;
  const [summaries, conduct, decisions, warningOverview, actions, progress] = await Promise.all([
    prisma.studentTermSummary.findMany({ where: { studentId: student.id }, orderBy: { createdAt: "asc" } }),
    prisma.studentConductRecord.findMany({ where: { studentId: student.id }, orderBy: { createdAt: "asc" } }),
    prisma.studentDecision.findMany({ where: { studentId: student.id, deletedAt: null }, orderBy: [{ sSignDate: "desc" }, { createdAt: "desc" }] }),
    AcademicWarningsService.getStudentOverview(student.id),
    prisma.warningAction.findMany({ where: { studentId: student.id }, orderBy: { createdAt: "desc" }, take: 50 }),
    StudentTrainingProgressService.getStudentTrainingProgress(student.id),
  ]);
  const warnings = (warningOverview?.warningHistory || []).filter(item => item.runMode === "OFFICIAL" && !item.isSummer);
  const termIds = [...new Set([...summaries.map((item) => item.academicTermId), ...conduct.map((item) => item.academicTermId), ...decisions.map((item) => item.academicTermId)])];
  const terms = await prisma.$queryRaw<Array<{ id: string; label: string }>>`
    SELECT t.id::text, concat(t.s_term_code, ' ', y.s_year_code) AS label
    FROM academic_terms t JOIN academic_years y ON y.id = t.academic_year_id
    WHERE t.id = ANY(${termIds}::uuid[])
  `;
  const termMap = new Map(terms.map((item) => [item.id, item.label]));
  const caseIds = actions.filter((item) => item.caseType === EARLY_WARNING_CASE_TYPE).map((item) => item.id);
  const events = caseIds.length ? await prisma.warningActionEvent.findMany({ where: { warningActionId: { in: caseIds } } }) : [];
  const peopleIds = [...new Set(events.flatMap((item) => [item.actorUserId, (item.details as { assignedUserId?: unknown } | null)?.assignedUserId])
    .filter((id): id is string => typeof id === "string"))];
  const people = peopleIds.length ? await prisma.user.findMany({ where: { id: { in: peopleIds } }, select: { id: true, fullName: true } }) : [];
  const support = supportLog(actions, events, new Map(people.map((item) => [item.id, item.fullName])));
  const body = await pdfBuffer((document) => {
    renderPdfHeading(document, "HỒ SƠ THEO DÕI SINH VIÊN", `${student.sStudentId} · ${student.sFullName}`);
    const facts = [
      ["Lớp", student.sClassStudentId || "Chưa phân lớp"], ["Chương trình", student.sStudyProgramId || "Chưa xác định"],
      ["Ngày sinh", student.sBirthDate.toLocaleDateString("vi-VN")], ["Giới tính", student.sGender || "Chưa cập nhật"],
    ];
    for (const [label, value] of facts) {
      document.font("NotoBold").fontSize(9).fillColor("#334155").text(`${label}: `, { continued: true });
      document.font("Noto").fillColor("#0f172a").text(value);
    }
    const section = (title: string) => {
      ensurePdfSpace(document, 55);
      document.moveDown(0.8).font("NotoBold").fontSize(12).fillColor("#166534").text(title);
      document.moveDown(0.35);
    };
    section("1. Kết quả học tập");
    if (!summaries.length) document.font("Noto").fontSize(9).fillColor("#64748b").text("Chưa có dữ liệu học tập.");
    [...summaries].sort((a,b) => (termMap.get(a.academicTermId) || "").slice(5).localeCompare((termMap.get(b.academicTermId) || "").slice(5)) || (termMap.get(a.academicTermId) || "").localeCompare(termMap.get(b.academicTermId) || "")).forEach((item) => {
      ensurePdfSpace(document);
      document.font("Noto").fontSize(8.5).fillColor("#0f172a").text(
        `${termMap.get(item.academicTermId) || "Học kỳ chưa xác định"} · ${item.sProgramCode}: GPA hệ 4: ${pdfValue(numberOrNull(item.gpa4), true)} · GPA tích lũy: ${pdfValue(numberOrNull(item.cumulativeGpa4), true)} · Tín chỉ đạt: ${pdfValue(numberOrNull(item.creditsEarned), false)}`,
      );
    });
    section("2. Kết quả rèn luyện");
    if (!conduct.length) document.font("Noto").fontSize(9).fillColor("#64748b").text("Chưa có dữ liệu rèn luyện.");
    conduct.forEach((item) => {
      const score = item.statusId === "1" ? numberOrNull(item.lastScore) : null;
      document.font("Noto").fontSize(8.5).fillColor("#0f172a").text(
        `${termMap.get(item.academicTermId) || "Học kỳ chưa xác định"}: ${score == null ? "Chưa công nhận" : pdfValue(score, false)}${score == null ? "" : ` điểm · ${classifyConductScore(score)}`}`,
      );
    });
    section("3. Tiến độ chương trình đào tạo");
    document.font("Noto").fontSize(8.5).fillColor("#0f172a").text(progress?.student.awaitingTransferCredit
      ? progress.scheduleProgress.statusReason ?? ""
      : progress
      ? `Mốc ${progress.assessmentContext?.termCode || ""} ${progress.assessmentContext?.academicYear || ""}; ${progress.scheduleProgress.latestCompletedSemester ? `kế hoạch đến hết ${studySemesterLabel(progress.scheduleProgress.latestCompletedSemester)}` : "chưa có kỳ kế hoạch kết thúc"}: thiếu học phần bắt buộc ${progress.scheduleProgress.missingRequiredCourses.length}; thiếu ${progress.scheduleProgress.missingRequiredCredits} TC bắt buộc. ${progress.reconciliation?.status === "REVIEW_REQUIRED" ? "Cần đối chiếu ánh xạ học phần; chưa kết luận đầy đủ." : "Theo đối chiếu CTĐT của hệ thống."}`
      : "Chưa có kết quả đánh giá tiến độ CTĐT.");
    section("4. Cảnh báo và quyết định");
    warnings.forEach((item) => {
      ensurePdfSpace(document);
      document.font("Noto").fontSize(8.5).fillColor("#0f172a").text(
        `${item.termCode} ${item.academicYear}: ${{ HIGH_RISK: "Nguy cơ cao", VERIFY_REQUIRED: "Cần xác minh", MONITORING: "Cần chú ý", NORMAL: "Chưa ghi nhận nguy cơ", INSUFFICIENT_DATA: "Chưa đủ dữ liệu" }[item.businessStatus] || "Cần đối chiếu"} · GPA kỳ ${pdfValue(numberOrNull(item.termGpa4), true)} · GPA tích lũy ${pdfValue(numberOrNull(item.cumulativeGpa4), true)} · ${item.reasonCount} nguyên nhân`,
      );
    });
    decisions.forEach((item) => {
      ensurePdfSpace(document);
      document.font("Noto").fontSize(8.5).fillColor("#0f172a").text(
        `${item.sSignDate?.toLocaleDateString("vi-VN") || termMap.get(item.academicTermId) || "Chưa rõ ngày"}: Quyết định ${item.sDecisionNumber} · ${decisionTitle(item.sDecisionName, item.sFullText)}`,
      );
    });
    if (!warnings.length && !decisions.length) document.font("Noto").fontSize(9).fillColor("#64748b").text("Chưa có cảnh báo hoặc quyết định.");
    section("5. Nhật ký hỗ trợ");
    if (!support.length) document.font("Noto").fontSize(9).fillColor("#64748b").text("Chưa có hoạt động hỗ trợ.");
    support.forEach((item) => {
      ensurePdfSpace(document, 42);
      document.font("NotoBold").fontSize(8.5).fillColor("#0f172a").text(item.title);
      if (item.detail) document.font("Noto").fontSize(8).fillColor("#475569").text(item.detail);
    });
  });
  return { body, studentCode: student.sStudentId };
}

export class ExportService {
  static async create(
    format: ExportFormat,
    type: ExportType,
    filters: ReportExportFilters,
    studentScope: Prisma.StudentWhereInput,
  ): Promise<ExportArtifact | null> {
    if (type === "student-profile") {
      if (format !== "pdf" || !filters.studentId) return null;
      const profile = await studentProfilePdf(filters.studentId, studentScope);
      if (!profile) return null;
      return {
        body: profile.body,
        contentType: "application/pdf",
        fileName: `${safeExportStem(`ho_so_${profile.studentCode}`)}.pdf`,
        rowCount: 1,
      };
    }
    const table = type === "warnings"
      ? await warningTable(filters, studentScope)
      : type === "progress"
        ? await progressTable(filters, studentScope)
        : type === "conduct"
          ? await conductTable(filters, studentScope)
          : await supportTable(filters, studentScope);
    table.rows.sort((left, right) => compareStudentOrder(
      { classCode: String(left.classCode || ""), fullName: String(left.studentName || ""), studentCode: String(left.studentCode || "") },
      { classCode: String(right.classCode || ""), fullName: String(right.studentName || ""), studentCode: String(right.studentCode || "") },
    ));
    const body = format === "xlsx" ? await workbookBuffer(table) : await reportPdfBuffer(table);
    return {
      body,
      contentType: format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf",
      fileName: buildExportFileName(type, format),
      rowCount: table.rows.length,
    };
  }
}
