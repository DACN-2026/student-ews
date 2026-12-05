/**
 * Who still has to study, for any cohort: compulsory courses failed, missed at the exam or never registered in a past
 * semester, and elective blocks of past semesters still short of credits. It reads the same progress evaluation as the
 * progress list. Nothing is calculated twice.
 */
import { isK44SpecializationBlock, k44ElectiveBlockName, k44SpecializationName } from "@/lib/k44-elective-blocks";
import { compareStudentOrder } from "@/lib/student-list-order";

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
