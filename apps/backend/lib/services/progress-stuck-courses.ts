/**
 * Who still has to study, for any cohort: compulsory courses failed, missed at the exam or never registered in a past
 * semester, and elective blocks of past semesters still short of credits. It reads the same progress evaluation as the
 * progress list. Nothing is calculated twice.
 */
import { isK44SpecializationBlock, k44ElectiveBlockName, k44SpecializationName } from "@/lib/k44-elective-blocks";
import { compareStudentOrder } from "@/lib/student-list-order";
import { studySemesterLabel } from "@/lib/study-semester";
import type { ExportTable } from "@/lib/services/export";

/** A course of an elective block. */
export type StuckOption = { code: string; name: string; credits: number };

/** A course of a short elective block that the student failed and is not retaking. */
export type StuckFailure = { code: string; absent?: boolean };

/** One requirement a student still has to study, or study more for. */
export type StuckHolding = {
  kind: "course" | "elective";
  key: string;
  code: string | null;
  name: string;
  semesterNo: number | null;
  /** The latest failure of a compulsory course was a missed exam (VT). */
  absent?: boolean;
  /** A compulsory course of a past semester the student has no attempt at. */
  unregistered?: boolean;
  /** Credits still short, for an elective block. */
  shortCredits?: number;
  /** Credits of that block being studied or waiting for a result, when they would not fill it. */
  pendingCredits?: number;
  /** The specialization, or program, an elective block belongs to. */
  program?: string;
  /** The courses an elective block can be filled with. */
  options?: StuckOption[];
  /** Rows with the same block key offer the same elective courses and can be read together. */
  blockKey?: string;
  /** The specialization of a block that differs between specializations. */
  specialization?: string;
  failed?: StuckFailure[];
};

export type StuckStudent = {
  id: string;
  studentCode: string;
  fullName: string;
  className: string;
  cohortCode: string;
  absent?: boolean;
  unregistered?: boolean;
  shortCredits?: number;
  pendingCredits?: number;
  failed?: StuckFailure[];
};

export type StuckRow = {
  kind: StuckHolding["kind"];
  key: string;
  code: string | null;
  name: string;
  semesterNo: number | null;
  students: StuckStudent[];
  /** Whose elective block it is: the cohorts of its students and the specialization. */
  groupLabel?: string;
  options?: StuckOption[];
  blockKey?: string;
  specialization?: string;
};

type EvaluatedCourse = { courseCode: string; courseName: string; semesterNo: number; requirementType: string; isConditional?: boolean;
  failedByAbsence?: boolean; attemptCount?: number };
type EvaluatedBlock = { code: string; dueShortfallCredits: number;
  courses?: { courseCode?: string; courseName?: string; credits: number; status: string; isCurrentlyStudying?: boolean; hasPendingAttempt?: boolean }[] };

const inProgress = (course: { isCurrentlyStudying?: boolean; hasPendingAttempt?: boolean }) =>
  course.isCurrentlyStudying === true || course.hasPendingAttempt === true;

/**
 * What one evaluated student still has to study. `failedCourses` already leaves out courses passed since, being retaken
 * or waiting for a result. Of `missingRequiredCourses`, the past compulsory courses not passed, only those never
 * attempted are added. A failed elective counts only through the credits its block is short of; the block says which
 * of its courses were failed.
 */
export function stuckHoldings(progress: {
  programCode: string | null;
  failedCourses: EvaluatedCourse[];
  missingRequiredCourses: EvaluatedCourse[];
  electiveGroups: EvaluatedBlock[];
  /** Transferred in with nothing recognised yet: nothing can be called owed. */
  awaitingTransferCredit?: boolean;
}): StuckHolding[] {
  if (progress.awaitingTransferCredit) return [];
  const compulsory = (course: EvaluatedCourse) => course.requirementType === "mandatory" && !course.isConditional;
  const held = (course: EvaluatedCourse, reason: Pick<StuckHolding, "absent" | "unregistered">): StuckHolding => ({
    kind: "course", key: `course:${course.courseCode}`, code: course.courseCode, name: course.courseName || course.courseCode,
    semesterNo: course.semesterNo || null, ...reason });
  const found = [
    ...progress.failedCourses.filter(compulsory).map(course => held(course, course.failedByAbsence ? { absent: true } : {})),
    ...progress.missingRequiredCourses.filter(course => compulsory(course) && course.attemptCount === 0)
      .map(course => held(course, { unregistered: true })),
  ];
  for (const group of progress.electiveGroups) {
    if (!(group.dueShortfallCredits > 0)) continue;
    // Nothing more to register when what is under way would fill the block.
    const pending = (group.courses ?? []).filter(course => course.status !== "PASSED" && inProgress(course))
      .reduce((sum, course) => sum + course.credits, 0);
    if (pending >= group.dueShortfallCredits) continue;
    const blockName = k44ElectiveBlockName(group.code, progress.programCode);
    const options = (group.courses ?? []).flatMap(course => course.courseCode
      ? [{ code: course.courseCode, name: course.courseName || course.courseCode, credits: course.credits }] : []);
    const failed = progress.failedCourses.filter(course => options.some(option => option.code === course.courseCode))
      .map(course => ({ code: course.courseCode, ...(course.failedByAbsence ? { absent: true } : {}) }));
    const key = `elective:${progress.programCode ?? ""}:${group.code}`;
    const program = k44SpecializationName(progress.programCode) ?? progress.programCode ?? "";
    const specialization = blockName && isK44SpecializationBlock(group.code) ? program : undefined;
    // Only the blocks of CTĐT K44 are known to be shared between programs.
    const blockKey = !blockName ? key : [group.code.replace(/:\d+$/, ""), specialization].filter(Boolean).join(":");
    found.push({ kind: "elective", key, code: null,
      name: blockName ?? `Nhóm tự chọn ${group.code.replace(/:\d+$/, "")}`, semesterNo: null,
      program, options, blockKey, ...(specialization ? { specialization } : {}), ...(failed.length ? { failed } : {}),
      shortCredits: group.dueShortfallCredits, ...(pending ? { pendingCredits: pending } : {}) });
  }
  return found;
}

const byName = new Intl.Collator("vi", { numeric: true });

type EvaluatedStudent = { id: string; studentId: string; fullName: string; className: string; cohortCode: string; holdings?: StuckHolding[] };

/** One row per compulsory course, then one per elective block and program. A student counts once in a row. */
export function stuckRows(students: EvaluatedStudent[]): StuckRow[] {
  const rows = new Map<string, StuckRow>();
  // What only an elective row carries: its specialization and the courses of its block.
  const blocks = new Map<string, { program: string; options: Map<string, StuckOption> }>();
  const ordered = [...students].sort((left, right) => compareStudentOrder(
    { id: left.id, classCode: left.className, cohortCode: left.cohortCode, fullName: left.fullName, studentCode: left.studentId },
    { id: right.id, classCode: right.className, cohortCode: right.cohortCode, fullName: right.fullName, studentCode: right.studentId }));
  for (const student of ordered) {
    const seen = new Set<string>();
    for (const holding of student.holdings ?? []) {
      if (seen.has(holding.key)) continue;
      seen.add(holding.key);
      const row = rows.get(holding.key) ?? { kind: holding.kind, key: holding.key, code: holding.code, name: holding.name,
        semesterNo: holding.semesterNo, students: [], ...(holding.blockKey ? { blockKey: holding.blockKey } : {}),
        ...(holding.specialization ? { specialization: holding.specialization } : {}) };
      row.students.push({ id: student.id, studentCode: student.studentId, fullName: student.fullName, className: student.className,
        cohortCode: student.cohortCode, ...(holding.absent ? { absent: true } : {}),
        ...(holding.unregistered ? { unregistered: true } : {}),
        ...(holding.shortCredits ? { shortCredits: holding.shortCredits } : {}),
        ...(holding.pendingCredits ? { pendingCredits: holding.pendingCredits } : {}),
        ...(holding.failed ? { failed: holding.failed } : {}) });
      rows.set(holding.key, row);
      if (holding.kind !== "elective") continue;
      const block = blocks.get(holding.key) ?? { program: holding.program ?? "", options: new Map<string, StuckOption>() };
      for (const option of holding.options ?? []) block.options.set(option.code, option);
      blocks.set(holding.key, block);
    }
  }
  for (const [key, block] of blocks) {
    const row = rows.get(key)!;
    const cohorts = [...new Set(row.students.map(student => student.cohortCode))].filter(Boolean).sort(byName.compare);
    row.groupLabel = [...cohorts, block.program].filter(Boolean).join(", ");
    row.options = [...block.options.values()].sort((left, right) => byName.compare(left.name, right.name) || byName.compare(left.code, right.code));
  }
  return [...rows.values()].sort((left, right) => Number(left.kind === "elective") - Number(right.kind === "elective")
    || right.students.length - left.students.length || byName.compare(left.name, right.name) || byName.compare(left.key, right.key));
}

function stateText(student: StuckStudent) {
  if (student.shortCredits) {
    const pending = student.pendingCredits ? `, đang học hoặc chờ điểm ${student.pendingCredits} TC` : "";
    return `Thiếu ${student.shortCredits} TC${pending}`;
  }
  if (student.unregistered) return "Chưa đăng ký học";
  return student.absent ? "Vắng thi (VT)" : "Rớt môn";
}

/** The courses of the block the student has to retake, or that there is none. */
const retakeText = (row: StuckRow, student: StuckStudent) => student.failed?.map(failure =>
  `${row.options?.find(option => option.code === failure.code)?.name ?? failure.code}${failure.absent ? " (VT)" : ""}`).join("; ")
  || "Chưa rớt môn nào trong khối";

/** One line per compulsory course; a block shared between programs is summed over them. */
function summaryLines(rows: StuckRow[]): [string, number][] {
  const lines = new Map<string, [string, number]>();
  for (const row of rows) {
    const key = row.kind === "course" ? row.key : row.blockKey ?? row.key;
    const label = row.kind === "course" ? [row.code, row.name].filter(Boolean).join(" ")
      : `Tự chọn: ${[row.name, key === row.key ? row.groupLabel : row.specialization].filter(Boolean).join(", ")}`;
    lines.set(key, [label, (lines.get(key)?.[1] ?? 0) + row.students.length]);
  }
  return [...lines.values()];
}

const studentColumns = [
  { header: "MSSV", key: "studentCode", width: 16 },
  { header: "Họ tên", key: "studentName", width: 30 },
  { header: "Lớp", key: "className", width: 20 },
  { header: "Tình trạng", key: "state", width: 30 },
];
const studentCells = (student: StuckStudent) =>
  ({ studentCode: student.studentCode, studentName: student.fullName, className: student.className, state: stateText(student) });

/** Compulsory courses on the first sheet, short elective credits on their own, as on the screen. */
export function stuckExportTable(termLabel: string, scopeLabel: string, rows: StuckRow[]): ExportTable {
  const subtitle = `${termLabel} | ${scopeLabel} | Tính từ tiến độ đào tạo`;
  const courses = rows.filter(row => row.kind === "course");
  const electives = rows.filter(row => row.kind === "elective");
  return {
    title: "MÔN ĐANG KẸT CỦA SINH VIÊN",
    subtitle,
    sheetName: "Môn đang kẹt",
    columns: [
      { header: "Mã HP", key: "code", width: 14 },
      { header: "Học phần", key: "name", width: 40 },
      { header: "Học kỳ CTĐT", key: "semester", width: 14 },
      ...studentColumns,
    ],
    rows: courses.flatMap(row => row.students.map(student => ({ code: row.code, name: row.name, semester: row.semesterNo ? studySemesterLabel(row.semesterNo) : null, ...studentCells(student) }))),
    extraSheets: [{
      title: "SINH VIÊN CÒN THIẾU TÍN CHỈ TỰ CHỌN",
      subtitle,
      sheetName: "Thiếu TC tự chọn",
      columns: [
        { header: "Khóa, chuyên ngành", key: "group", width: 28 },
        { header: "Khối kiến thức", key: "block", width: 40 },
        ...studentColumns,
        { header: "Môn cần học lại", key: "retake", width: 44 },
      ],
      rows: electives.flatMap(row => row.students.map(student => ({ group: row.groupLabel ?? "", block: row.name, ...studentCells(student),
        retake: retakeText(row, student) }))),
    }],
    summary: summaryLines(rows),
  };
}
