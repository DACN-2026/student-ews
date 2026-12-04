/** What the "Môn đang kẹt" tab asks for and receives. */
export type StuckStudent = { id: string; studentCode: string; fullName: string; className: string; cohortCode: string;
  absent?: boolean; unregistered?: boolean; shortCredits?: number; pendingCredits?: number; failed?: { code: string; absent?: boolean }[] };
export type StuckRow = { kind: "course" | "elective"; key: string; code: string | null; name: string; semesterNo: number | null;
  students: StuckStudent[]; groupLabel?: string; options?: StuckOption[]; blockKey?: string; specialization?: string };
export type StuckOption = { code: string; name: string; credits: number };
export type StuckResult = { totalStudents: number; stuckStudents: number; rows: StuckRow[]; termId: string | null; termLabel: string | null };
export type StuckFilters = { cohortId: string; classId: string; programId: string };

export function stuckUrl(termId: string | null | undefined, filters: StuckFilters, exportScope?: string): string {
  const params = new URLSearchParams();
  if (termId) params.set("academicTermId", termId);
  if (filters.cohortId) params.set("cohortId", filters.cohortId);
  if (filters.classId) params.set("classStudentId", filters.classId);
  if (filters.programId) params.set("studyProgramId", filters.programId);
  if (exportScope !== undefined) params.set("scopeLabel", exportScope);
  const path = `/api/v1/training-progress/stuck-courses${exportScope !== undefined ? "/export" : ""}`;
  return params.size ? `${path}?${params}` : path;
}

export function stuckScopeLabel(scope: { cohort: string; className: string; program: string }): string {
  const parts = [scope.cohort && `Khóa ${scope.cohort}`, scope.className, scope.program].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Mọi khóa trong phạm vi được xem";
}

/** Compulsory courses and short elective blocks are read in separate tables. */
export function splitStuckRows(rows: StuckRow[]): { courses: StuckRow[]; electives: StuckRow[] } {
  return { courses: rows.filter(row => row.kind === "course"), electives: rows.filter(row => row.kind === "elective") };
}

/** One elective block across the programs that are short of it: the unit an elective class can be opened for. */
export type ElectiveBlock = { key: string; name: string; specialization?: string; total: number;
  /** Courses of the block, each with the students who have to retake it; `missingFor` names the groups whose programme lacks it. */
  courses: (StuckOption & { missingFor: string[]; students: StuckStudent[] })[];
  /** Students short of the block who failed none of its courses. */
  others: StuckStudent[] };

const byText = new Intl.Collator("vi", { numeric: true });

export function electiveBlocks(rows: StuckRow[]): ElectiveBlock[] {
  const grouped = new Map<string, StuckRow[]>();
  for (const row of rows) {
    const key = row.blockKey ?? row.key;
    grouped.set(key, [...(grouped.get(key) ?? []), row]);
  }
  return [...grouped].map(([key, members]): ElectiveBlock => {
    const students = members.flatMap(row => row.students)
      .sort((left, right) => byText.compare(left.cohortCode, right.cohortCode) || byText.compare(left.className, right.className));
    const courses = [...new Map(members.flatMap(row => row.options ?? []).map(option => [option.code, option])).values()]
      .map(option => ({ ...option, missingFor: members.filter(row => !row.options?.some(item => item.code === option.code)).map(row => row.groupLabel ?? ""),
        students: students.filter(student => student.failed?.some(failure => failure.code === option.code)) }))
      .sort((left, right) => right.students.length - left.students.length || byText.compare(left.name, right.name) || byText.compare(left.code, right.code));
    return { key, name: members[0].name, specialization: members[0].specialization, total: students.length, courses,
      others: students.filter(student => !student.failed?.length) };
  }).sort((left, right) => right.total - left.total || byText.compare(left.name, right.name) || byText.compare(left.key, right.key));
}

/** The state of a student listed under a course of a short block. */
export function retakeStateText(student: StuckStudent, courseCode: string): string {
  const absent = student.failed?.some(failure => failure.code === courseCode && failure.absent);
  return `${absent ? "Vắng thi (VT)" : "Rớt môn"}, khối còn thiếu ${student.shortCredits} TC`;
}

export type StuckView = "courses" | "electives";

/** The buttons that choose a table, each saying how many lines its table holds. */
export function stuckViews(split: ReturnType<typeof splitStuckRows>): { id: StuckView; label: string; count: number }[] {
  return [
    { id: "courses", label: "Học phần bắt buộc", count: split.courses.length },
    { id: "electives", label: "Thiếu tín chỉ tự chọn", count: electiveBlocks(split.electives).length },
  ];
}

export function stuckStateText(student: StuckStudent): string {
  if (student.shortCredits) {
    const pending = student.pendingCredits ? `, đang học hoặc chờ điểm ${student.pendingCredits} TC` : "";
    return `Thiếu ${student.shortCredits} TC${pending}`;
  }
  if (student.unregistered) return "Chưa đăng ký học";
  return student.absent ? "Vắng thi (VT)" : "Rớt môn";
}
