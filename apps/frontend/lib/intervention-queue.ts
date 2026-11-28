/** Wording for the intervention queue. */

export const advisorText = (name: string | null) => name || "Chưa phân công";

export function closeResultText(result: { closed: string[]; skipped: Array<{ reason: string }> }) {
  const closed = `Đã đóng ${result.closed.length} hồ sơ.`;
  if (!result.skipped.length) return closed;
  const reasons = [...new Set(result.skipped.map((item) => item.reason))].join(" ");
  return `${closed} Bỏ qua ${result.skipped.length}: ${reasons}`;
}

export function advisorGapText(classes: Array<{ classCode: string; studentCount: number }>) {
  if (!classes.length) return null;
  const students = classes.reduce((sum, item) => sum + item.studentCount, 0);
  return `${classes.length} lớp chưa có cố vấn (${students} sinh viên): ${classes.map((item) => item.classCode).join(", ")}.`;
}
