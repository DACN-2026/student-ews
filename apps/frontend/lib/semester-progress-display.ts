import type { StudentProgressSemesterItem } from "../components/training-progress/types";

/** Keep every existing semester badge consistent with the API's assessment.
 * A failed elective remains in the transcript but need not leave a semester
 * incomplete after another permitted option has satisfied its requirement. */
export function semesterProgressDisplay(semester: StudentProgressSemesterItem) {
  const plannedCredits = semester.plannedCredits ?? semester.requiredCredits ?? 0;
  const plannedCreditsLabel = semester.plannedCredits === null ? "—" : plannedCredits;
  const missingMandatoryCredits = semester.courses
    .filter((course) => !course.isConditional && course.requirementType === "mandatory" && course.status !== "PASSED")
    .reduce((sum, course) => sum + course.credits, 0);
  const remainingCredits = Math.max(0, semester.remainingCredits ?? 0, plannedCredits - semester.completedCredits, missingMandatoryCredits);
  const isCompleted = semester.plannedCredits !== null && semester.status !== "UNKNOWN" && semester.status !== "INCOMPLETE" && semester.courses.length > 0 && remainingCredits === 0;
  const label = semester.status === "UNKNOWN" ? "Chưa thể kết luận"
    : isCompleted ? (semester.statusLabel || "Đạt kỳ")
    : missingMandatoryCredits > 0 ? "Nợ môn bắt buộc"
    : remainingCredits > 0 ? `Thiếu ${remainingCredits} TC tự chọn`
    : "Chưa thể kết luận";
  return { plannedCredits, plannedCreditsLabel, remainingCredits, isCompleted, label };
}

/**
 * The curriculum as far as the student has reached it: every semester up to the one being studied
 * on their own schedule, and of a later semester only the courses they already have a record for.
 */
export function reachedSemesters(
  semesters: StudentProgressSemesterItem[],
  schedule: { expectedSemesterNo?: number; latestCompletedSemester?: number; lastCompletedSemester?: number },
  options: { historicalOnly?: boolean; boundary?: "END_OF_TERM" | "BEFORE_TERM" } = {},
): Array<StudentProgressSemesterItem & { ahead: boolean }> {
  const expected = schedule.expectedSemesterNo || 1;
  // An assessment that includes its term counts from the semester after it.
  const current = options.historicalOnly
    ? schedule.latestCompletedSemester ?? schedule.lastCompletedSemester ?? Math.max(0, expected - 1)
    : options.boundary === "END_OF_TERM" ? expected - 1 : expected;
  return semesters.flatMap<StudentProgressSemesterItem & { ahead: boolean }>((semester) => {
    if (semester.semesterNo <= current) return [{ ...semester, ahead: false }];
    const courses = semester.courses.filter((course) => (course.attemptCount ?? 0) > 0);
    return courses.length ? [{ ...semester, courses, ahead: true }] : [];
  });
}

/** Sum the left/right semester credit figures only through the assessment milestone. */
export function semesterMilestoneCredits(semesters: StudentProgressSemesterItem[], latestSemester: number) {
  const pastSemesters = semesters.filter((semester) => semester.semesterNo <= latestSemester);
  const expectedCreditsToDate = pastSemesters.reduce((sum, semester) => sum + semesterProgressDisplay(semester).plannedCredits, 0);
  const earnedCreditsToDate = pastSemesters.reduce((sum, semester) => sum + semester.completedCredits, 0);
  return { expectedCreditsToDate, earnedCreditsToDate, creditDifference: earnedCreditsToDate - expectedCreditsToDate };
}

/** A semester of a student waiting for transfer recognition: only what was earned is stated, never a shortfall. */
export function awaitingCreditSemester(semester: StudentProgressSemesterItem) {
  const earned = semester.completedCredits;
  return { label: earned > 0 ? `${earned} TC đã đạt` : "Chưa có kết quả",
    credits: `${earned > 0 ? earned : "—"} / ${semesterProgressDisplay(semester).plannedCreditsLabel} TC` };
}

/** A semester past the common part, with nothing studied in it, has no course list until a specialisation is recorded. */
export function awaitsSpecialisation(semester: { semesterNo: number; courses: Array<{ attemptCount?: number }> }, from?: number | null) {
  return from != null && semester.semesterNo >= from && semester.courses.every(course => !course.attemptCount);
}

/** Such a semester lists no course, not even a shared elective: nothing there is settled yet. */
export function listedSemesterCourses<T extends { attemptCount?: number }>(semester: { semesterNo: number; courses: T[] }, from?: number | null): T[] {
  return awaitsSpecialisation(semester, from) ? [] : semester.courses;
}
