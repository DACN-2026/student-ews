/** Wording for the intervention queue. */

export const advisorText = (name: string | null) => name || "Chưa phân công";

/** The API lets an administrator or the class advisor write on a case; everyone else reads it. */
export const canRecordSupport = (role: string | undefined, can: (permission: string[]) => boolean) =>
  (role === "SYSTEM_ADMIN" || role === "CLASS_ADVISOR")
  && can(["academic_warning.action.create", "academic_warning.action.update"]);

export const SUPPORT_BY_OTHERS_TEXT = "Cố vấn của lớp hoặc Quản trị ghi hỗ trợ; Quản trị phân công cố vấn.";

export function caseActionLabel(status: string, canRecord: boolean) {
  if (status === "RESOLVED") return "Xem lịch sử";
  if (!canRecord) return "Xem";
  if (status === "OPEN") return "Xử lý";
  return status === "IN_PROGRESS" || status === "REOPENED" ? "Tiếp tục" : "Xem";
}

/** A follow-up date is only worth a line on the case that has one that can be read. */
export const followUpText = (nextFollowUpAt: string | null) => {
  const date = nextFollowUpAt ? new Date(nextFollowUpAt) : null;
  return date && !Number.isNaN(date.getTime())
    ? `Theo dõi tiếp: ${date.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" })}`
    : null;
};

/** Whole days since the follow-up date, counted on Vietnam's calendar; null while not yet past. */
export function overdueText(nextFollowUpAt: string | null, now = new Date()) {
  const day = (date: Date) => Math.floor((date.getTime() + 7 * 3_600_000) / 86_400_000);
  const due = nextFollowUpAt ? new Date(nextFollowUpAt) : null;
  const days = due && !Number.isNaN(due.getTime()) ? day(now) - day(due) : 0;
  return days > 0 ? `Quá hạn ${days} ngày` : null;
}

/**
 * What the current cases of a chosen term stand for. A current case belongs to the term of the
 * student's newest assessment, so an old term can hold none although students were at risk then.
 */
export function interventionPeriodText(termLabel: string, total: number, otherTerms: number) {
  if (total) return { empty: false, text: `${total} hồ sơ hiện hành (mỗi sinh viên một hồ sơ) có lần đánh giá mới nhất ở ${termLabel}.` };
  return { empty: true, text: otherTerms
    ? `Không còn hồ sơ hiện hành nào tính theo ${termLabel}: các sinh viên đã được đánh giá lại ở học kỳ sau. Đang có ${otherTerms} hồ sơ hiện hành ở học kỳ khác.`
    : "Chưa có hồ sơ hỗ trợ nào đang mở." };
}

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
