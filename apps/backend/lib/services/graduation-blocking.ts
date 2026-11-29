/**
 * Which requirements still hold back the final cohort, read from the reasons saved with each graduation run.
 * Nothing is evaluated again.
 */
import type { Actor } from "@/lib/auth/types";
import { runClassScopes } from "@/lib/auth/data-scope";
import { isFinalCohortTerm } from "@/lib/final-cohort";
import { k44ElectiveBlockName } from "@/lib/k44-elective-blocks";
import { prisma } from "@/lib/prisma";
import { compareStudentRows } from "@/lib/student-list-order";
import type { ExportTable } from "@/lib/services/export";
import { loadStandingTerms } from "@/lib/services/graduation-standing";
import { loadRuns } from "@/lib/services/thesis-eligibility";

export type BlockingStudent = { studentId: string; studentCode: string; studentName: string; className: string | null; waiting: boolean };
export type BlockingRow = { kind: "course" | "elective"; key: string; code: string | null; name: string; semesterNo: number | null;
  notRegistered: number; waiting: number; students: BlockingStudent[] };

type SavedReason = { code?: string; result?: string; message?: string; courseCode?: string; courseName?: string;
  semesterNo?: number | null; isMandatory?: boolean };
type SavedStudent = { studentId: string; sStudentId: string; sStudentName: string; sClassName: string | null;
  sProgramCode: string | null; reasons: unknown };
/** One requirement one student has not cleared yet. */
type Holding = { kind: BlockingRow["kind"]; key: string; code: string | null; name: string; semesterNo: number | null; waiting: boolean };

const ELECTIVE_GROUP = /^Nhóm tự chọn (.+?) (?:còn thiếu|đang chờ kết quả) \d+ tín chỉ\.$/;
const ELECTIVE_CODES = ["MISSING_ELECTIVE_CREDITS", "PENDING_ELECTIVE_CREDITS"];

function electiveHolding(program: string | null, group: string | undefined, waiting: boolean): Holding {
  const blockName = group ? k44ElectiveBlockName(group, program) : undefined;
  const label = !group ? "Tín chỉ tự chọn theo CTĐT"
    : blockName ? `Tự chọn: ${blockName}` : `Nhóm tự chọn ${group.replace(/:\d+$/, "")}`;
  const name = [label, program].filter(Boolean).join(" · ");
  return { kind: "elective", key: `elective:${program ?? ""}:${group ?? ""}`, code: null, name, semesterNo: null, waiting };
}

function holdings(student: SavedStudent): Holding[] {
  const reasons = Array.isArray(student.reasons) ? student.reasons as SavedReason[] : [];
  const found: Holding[] = [];
  for (const reason of reasons) {
    const waiting = reason.code === "PENDING_REQUIRED_COURSE";
    const course = waiting || reason.code === "MISSING_REQUIRED_COURSE" || (reason.code === "FAILED_COURSE" && reason.isMandatory === true);
    if (course && reason.courseCode) {
      found.push({ kind: "course", key: `course:${reason.courseCode}`, code: reason.courseCode,
        name: reason.courseName || reason.courseCode, semesterNo: reason.semesterNo || null, waiting });
    }
    if (reason.code && ELECTIVE_CODES.includes(reason.code)) {
      found.push(electiveHolding(student.sProgramCode, ELECTIVE_GROUP.exec(reason.message ?? "")?.[1], reason.code === "PENDING_ELECTIVE_CREDITS"));
    }
  }
  // The credit rule repeats the group lines, so it only speaks when there is none.
  if (!reasons.some(reason => reason.code && ELECTIVE_CODES.includes(reason.code))) {
    const rule = reasons.find(reason => reason.code === "ELECTIVE_CREDITS" && (reason.result === "FAIL" || reason.result === "PENDING"));
    if (rule) found.push(electiveHolding(student.sProgramCode, undefined, rule.result === "PENDING"));
  }
  return found;
}

const byName = new Intl.Collator("vi", { numeric: true });

/**
 * One row per compulsory course, and one per elective group and program. A student counts once in a row.
 * A pending result of a course wins over an earlier failure; a missing elective shortfall wins over a pending one.
 */
export function blockingRows(students: SavedStudent[]): BlockingRow[] {
  const rows = new Map<string, BlockingRow>();
  for (const student of [...students].sort((left, right) => compareStudentRows({ ...left, id: left.studentId }, { ...right, id: right.studentId }))) {
    const own = new Map<string, Holding>();
    for (const holding of holdings(student)) {
      const before = own.get(holding.key);
      const waiting = !before ? holding.waiting
        : holding.kind === "course" ? before.waiting || holding.waiting : before.waiting && holding.waiting;
      own.set(holding.key, { ...holding, semesterNo: holding.semesterNo ?? before?.semesterNo ?? null, waiting });
    }
    for (const { waiting, ...holding } of own.values()) {
      const row = rows.get(holding.key) ?? { ...holding, notRegistered: 0, waiting: 0, students: [] };
      row.semesterNo ??= holding.semesterNo;
      row[waiting ? "waiting" : "notRegistered"]++;
      row.students.push({ studentId: student.studentId, studentCode: student.sStudentId, studentName: student.sStudentName,
        className: student.sClassName, waiting });
      rows.set(holding.key, row);
    }
  }
  return [...rows.values()].sort((left, right) => Number(left.kind === "elective") - Number(right.kind === "elective")
    || right.notRegistered - left.notRegistered || right.waiting - left.waiting || byName.compare(left.name, right.name));
}

type ClassCount = { classId: string | null; className: string | null; evaluationId: string; count: number };

/** The final cohort's requirements still open, from the newest run of each scope, inside the actor's classes. */
export async function listBlocking(actor: Actor, filters: { termId?: string; classId?: string }) {
  const { termId, runs } = await loadRuns(actor, filters.termId);
  const terms = termId ? await loadStandingTerms(termId) : null;
  const termLabel = termId ? terms?.labels.get(termId) ?? null : null;
  const code = termId ? terms?.codes.get(termId) : undefined;
  const cohorts = runs.length ? await prisma.cohort.findMany({
    where: { id: { in: runs.map(run => run.cohortId) } }, select: { id: true, sCohortCode: true } }) : [];
  const cohortCodes = new Map(cohorts.map(cohort => [cohort.id, cohort.sCohortCode]));
  const finalRuns = runs.filter(run => isFinalCohortTerm(cohortCodes.get(run.cohortId), code?.yearCode, code?.termCode));
  const scopes = await runClassScopes(actor, finalRuns.map(run => ({ ...run, academicTermId: run.assessmentAcademicTermId })));
  const saved = finalRuns.length ? await prisma.graduationEvaluationStudent.findMany({
    where: { OR: finalRuns.map(run => {
      const classes = scopes.get(run.id);
      return { evaluationId: run.id, ...(classes != null ? { classId: { in: classes } } : {}) };
    }) },
    select: { evaluationId: true, studentId: true, sStudentId: true, sStudentName: true, sClassName: true, classId: true,
      sProgramCode: true, reasons: true },
  }) : [];
  // A student saved in two runs keeps the newer one; `runs` is newest first.
  const age = new Map(finalRuns.map((run, index) => [run.id, index]));
  const students = new Map<string, (typeof saved)[number]>();
  for (const row of [...saved].sort((a, b) => age.get(b.evaluationId)! - age.get(a.evaluationId)!)) students.set(row.studentId, row);

  const classes = new Map<string, ClassCount>();
  for (const row of students.values()) {
    const key = `${row.classId ?? row.sClassName ?? ""}:${row.evaluationId}`;
    const entry = classes.get(key) ?? { classId: row.classId, className: row.sClassName, evaluationId: row.evaluationId, count: 0 };
    entry.count++;
    classes.set(key, entry);
  }
  const inClass = [...students.values()].filter(row => !filters.classId || row.classId === filters.classId);
  return {
    termId, termLabel, hasRuns: runs.length > 0, hasFinalCohort: finalRuns.length > 0, totalStudents: inClass.length,
    classes: [...classes.values()].sort((a, b) => byName.compare(a.className ?? "", b.className ?? "")),
    rows: blockingRows(inClass),
  };
}

/** Why a graduation file cannot be made for the chosen term, or `null` when it can. */
export function graduationExportRefusal(result: { hasRuns: boolean; hasFinalCohort: boolean; termLabel: string | null }) {
  if (!result.hasRuns || !result.termLabel) return "Chưa có đợt xét tốt nghiệp ở học kỳ này.";
  return result.hasFinalCohort ? null : "Chưa có khóa năm cuối ở học kỳ này.";
}

export function blockingExportTable(termLabel: string, rows: BlockingRow[]): ExportTable {
  return {
    title: "MÔN CÒN VƯỚNG CỦA KHÓA NĂM CUỐI",
    subtitle: `${termLabel} | Tính từ kết quả xét tốt nghiệp đã lưu`,
    sheetName: "Môn còn vướng",
    columns: [
      { header: "Mã HP", key: "code", width: 14 },
      { header: "Học phần / yêu cầu", key: "name", width: 40 },
      { header: "Học kỳ CTĐT", key: "semester", width: 14 },
      { header: "MSSV", key: "studentCode", width: 16 },
      { header: "Họ tên", key: "studentName", width: 30 },
      { header: "Lớp", key: "className", width: 20 },
      { header: "Tình trạng", key: "state", width: 30 },
    ],
    rows: rows.flatMap(row => row.students.map(student => ({ code: row.code, name: row.name, semester: row.semesterNo,
      studentCode: student.studentCode, studentName: student.studentName, className: student.className,
      state: student.waiting ? "Đang học lại hoặc chờ điểm" : "Chưa đạt, chưa đăng ký lại" }))),
    summary: rows.map(row => [[row.code, row.name].filter(Boolean).join(" "), `${row.notRegistered} chưa đạt, ${row.waiting} đang chờ`]),
  };
}
