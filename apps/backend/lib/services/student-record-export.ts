import { prisma } from "../prisma";
import { studentIdWhere } from "../utils/is-uuid";
import { vietnamDate } from "../utils/local-date";
import { recordAudit } from "./audit";
import { safeExportStem, workbookBuffer, type ExportTable } from "./export";

type Subject = { sStudentId: string; sFullName: string };

type DecisionRecord = {
  decisionNumber?: string | null; title?: string | null; signDate?: string | null;
  termId?: string | null; yearStudy?: string | null; isAcademicWarning?: boolean | null;
  reason?: string | null; fullText?: string | null;
};

type FeePolicyRecord = {
  policyName?: string | null; coefficientPercent?: number | null;
  termId?: string | null; yearStudy?: string | null; decisionNumber?: string | null;
};

const text = (value?: string | null) => value?.trim() || "—";
const plain = (value?: string | null) => (value ?? "").replace(/\s+/g, "").toLocaleLowerCase("vi");
/** As on screen: nothing beside a title when it would only repeat it. */
const content = (title?: string | null, body?: string | null) => plain(body) === plain(title) ? "—" : text(body);
/** "HK01 2026-2027", as the screens write it. */
const term = (code: string | null | undefined, year: string | null | undefined, missing: string) =>
  [/^\d$/.test(code ?? "") ? `HK0${code}` : code, year].filter(Boolean).join(" ") || missing;
const day = (value?: string | null) => value ? value.slice(0, 10).split("-").reverse().join("/") : "—";
const subtitle = (student: Subject, count: number, noun: string) =>
  `${student.sFullName} · ${student.sStudentId} · ${count} ${noun}`;

export function decisionExportTable(student: Subject, decisions: DecisionRecord[]): ExportTable {
  return {
    title: "QUYẾT ĐỊNH CỦA SINH VIÊN",
    subtitle: subtitle(student, decisions.length, "quyết định"),
    sheetName: "Quyết định",
    columns: [
      { header: "Số quyết định", key: "number", width: 22 },
      { header: "Tên quyết định", key: "title", width: 36 },
      { header: "Ngày ký", key: "signDate", width: 14 },
      { header: "Học kỳ áp dụng", key: "term", width: 18 },
      { header: "Loại", key: "kind", width: 18 },
      { header: "Nội dung", key: "content", width: 60 },
    ],
    rows: decisions.map(item => ({
      number: text(item.decisionNumber),
      title: text(item.title),
      signDate: day(item.signDate),
      term: term(item.termId, item.yearStudy, "—"),
      kind: item.isAcademicWarning ? "Cảnh báo học vụ" : "Khác",
      content: content(item.title, item.reason?.trim() || item.fullText),
    })),
  };
}

export function feePolicyExportTable(student: Subject, policies: FeePolicyRecord[]): ExportTable {
  return {
    title: "CHÍNH SÁCH MIỄN GIẢM HỌC PHÍ",
    subtitle: subtitle(student, policies.length, "chính sách"),
    sheetName: "Miễn giảm học phí",
    columns: [
      { header: "Tên chính sách / Đối tượng", key: "policy", width: 48 },
      { header: "Tỷ lệ miễn giảm (%)", key: "rate", width: 22 },
      { header: "Học kỳ", key: "term", width: 18 },
      { header: "Số quyết định", key: "number", width: 24 },
    ],
    rows: policies.map(item => ({
      policy: item.policyName?.trim() || "Chưa cập nhật",
      rate: item.coefficientPercent ?? null,
      term: term(item.termId, item.yearStudy, "Chưa rõ kỳ"),
      number: text(item.decisionNumber),
    })),
  };
}

export const studentRecordSubject = (identifier: string) => prisma.student.findFirst({
  where: { ...studentIdWhere(identifier), deletedAt: null },
  select: { id: true, sStudentId: true, sFullName: true },
});

export async function studentRecordResponse(
  request: Request,
  file: { action: string; stem: string; student: Subject & { id: string }; table: ExportTable },
) {
  const body = await workbookBuffer(file.table);
  const fileName = `${safeExportStem(`${file.stem}_${file.student.sStudentId}`)}_${vietnamDate(new Date())}.xlsx`;
  await recordAudit(request, {
    action: file.action,
    resourceType: "student",
    resourceId: file.student.id,
    details: { format: "xlsx", rowCount: file.table.rows.length },
  });
  return new Response(new Uint8Array(body), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="${fileName}"`,
      "cache-control": "private, no-store",
    },
  });
}
