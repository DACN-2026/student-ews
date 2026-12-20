const reviews: Record<string, string> = { approved: "Đã duyệt", pending: "Chờ duyệt", rejected: "Bị từ chối" };
export const reviewName = (status: string) => reviews[status] ?? "Khác";
export const activityDate = (value: string) => new Date(value).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
export const upcoming = (endedAt: string) => new Date(endedAt).getTime() > Date.now();

// Nobody is absent from an activity that has not ended or has no attendance taken.
export function attendanceName(row: { attendance_status: string | null; registration_status: string | null }, activity: { ended_at: string; attendance_recorded: boolean }) {
  if (row.attendance_status === "present") return "Có mặt";
  return row.registration_status === "approved" && activity.attendance_recorded && !upcoming(activity.ended_at) ? "Vắng" : "—";
}

export const evidenceName = (row: { evidence_status: string | null; attendance_status: string | null }) =>
  row.evidence_status ? reviewName(row.evidence_status) : row.attendance_status === "present" ? "Chưa nộp" : "—";
