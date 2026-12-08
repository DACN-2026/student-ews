/** Wording for the intervention queue. */

export function advisorGapText(classes: Array<{ classCode: string; studentCount: number }>) {
  if (!classes.length) return null;
  const students = classes.reduce((sum, item) => sum + item.studentCount, 0);
  return `${classes.length} lớp chưa có cố vấn (${students} sinh viên): ${classes.map((item) => item.classCode).join(", ")}.`;
}
