/** What the "Môn còn vướng" tab asks for and receives. */
export type BlockingClass = { classId: string | null; className: string | null; evaluationId: string; count: number };
export type BlockingStudent = { studentId: string; studentCode: string; studentName: string; className: string | null; waiting: boolean };
export type BlockingRow = { kind: "course" | "elective"; key: string; code: string | null; name: string; semesterNo: number | null;
  notRegistered: number; waiting: number; students: BlockingStudent[] };
export type BlockingResult = {
  termId: string | null; termLabel: string | null; hasRuns: boolean; hasFinalCohort: boolean; totalStudents: number;
  classes: BlockingClass[]; rows: BlockingRow[];
};

export function blockingUrl(termId: string | null | undefined, classId: string, format?: "xlsx"): string {
  const params = new URLSearchParams();
  if (termId) params.set("assessmentAcademicTermId", termId);
  if (classId !== "all") params.set("classId", classId);
  if (format) params.set("format", format);
  const path = `/api/v1/graduation-evaluations/blocking-courses${format ? "/export" : ""}`;
  return params.size ? `${path}?${params}` : path;
}

/** One option per class; a class split across runs counts all of them. */
export function blockingClassOptions(classes: BlockingClass[]) {
  const options = new Map<string, { classId: string; className: string | null; count: number }>();
  for (const { classId, className, count } of classes) {
    if (!classId) continue;
    const option = options.get(classId);
    if (option) option.count += count; else options.set(classId, { classId, className, count });
  }
  return [...options.values()];
}
