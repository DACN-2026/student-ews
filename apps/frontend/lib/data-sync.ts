/** Wording and shapes of the data update, shared by the settings panel and the freshness line. */
export type SyncStatus = "running" | "completed" | "failed" | "needs_confirmation" | "recalculation_failed";
export type SyncMode = "preview" | "apply";
export type SyncAction = "insert" | "update" | "revive" | "remove";
export type SyncCounts = Record<SyncAction, number>;
export type ShrinkRow = { table: string; before: number; after: number };
export type EmptiedRow = { table: string; owners: number };
export type SyncRecalculation = { step: string; ok: boolean; message?: string };
export type SyncRun = {
  id: string; mode: SyncMode; status: SyncStatus; actorName: string | null; startedAt: string; completedAt: string | null; error: string | null;
  summary: { progress?: string; changes?: number; counts?: Record<string, SyncCounts>; shrinking?: ShrinkRow[]; emptiedClasses?: string[]; emptied?: EmptiedRow[]; unconfirmedRemovals?: number; applied?: boolean; newClasses?: string[]; recalculation?: SyncRecalculation[] };
};
export type SyncChange = { id: string; tableName: string; naturalKey: string; action: SyncAction; before: Record<string, unknown> | null; after: Record<string, unknown> | null };
export type SyncStatusSummary = { lastCompletedAt: string | null; running: boolean; recalculationPending: boolean };

export const SYNC_TABLE_LABELS: Record<string, string> = {
  cohorts: "Khoá", classes: "Lớp", students: "Sinh viên", trainingPrograms: "Chương trình đào tạo", courses: "Học phần",
  academicYears: "Năm học", academicTerms: "Học kỳ", trainingProgramCourses: "Học phần CTĐT", studentCourseOfferings: "Đăng ký học phần",
  studentCourseGrades: "Điểm học phần", unscopedGradeRecords: "Điểm chưa rõ học kỳ", studentTermSummaries: "Tổng kết học kỳ",
  studentConductRecords: "Điểm rèn luyện", studentCumulativeSummaries: "Tổng kết tích luỹ", decisionTypes: "Loại quyết định",
  studentDecisions: "Quyết định", feePolicyTypes: "Loại miễn giảm", studentFeePolicies: "Miễn giảm học phí",
};
export const SYNC_ACTION_LABELS: Record<SyncAction, string> = { insert: "Thêm", update: "Sửa", revive: "Khôi phục", remove: "Gỡ" };
export const RECALCULATION_STEP_LABELS: Record<string, string> = {
  departures: "Tình trạng rời lớp", progress: "Tiến độ đào tạo", warnings: "Cảnh báo học tập", graduation: "Dự kiến tốt nghiệp",
};
const FIELD_LABELS: Record<string, string> = {
  sFullName: "Họ tên", sClassStudentId: "Lớp", sStudyProgramId: "Chương trình đào tạo", sBirthDate: "Ngày sinh", sIsInClass: "Còn trong lớp",
  sProgramName: "Tên chương trình", sCourseName: "Tên học phần", sCredits: "Số tín chỉ", sSemesterNo: "Học kỳ trong CTĐT", sRequirementType: "Loại học phần",
  sNote: "Ghi chú", note: "Ghi chú", academicTermId: "Học kỳ", score10: "Điểm hệ 10", score4: "Điểm hệ 4", letterCode: "Điểm chữ", isPass: "Đạt",
  scoreStatus: "Trạng thái điểm", gpa10: "GPA hệ 10", gpa4: "GPA hệ 4", cumulativeGpa4: "GPA tích luỹ hệ 4", cumulativeGpa10: "GPA tích luỹ hệ 10",
  creditsEarned: "Tín chỉ đạt", cumulativeCredits: "Tín chỉ tích luỹ", registeredCredits: "Tín chỉ đăng ký", cumulativeRegisteredCredits: "Tín chỉ đăng ký tích luỹ",
  conductScore: "Điểm rèn luyện", classificationName: "Xếp loại", isCurrent: "Hiện hành", status: "Trạng thái", sDecisionName: "Tên quyết định",
  sFullText: "Nội dung quyết định", isAcademicWarning: "Là cảnh báo học vụ", sourceMd5: "Mã kiểm tra nguồn",
};

export function syncStatusLabel(status: SyncStatus, mode: SyncMode = "apply") {
  if (status === "completed" && mode === "preview") return "Đã xem trước";
  return { running: "Đang cập nhật", completed: "Đã xong", failed: "Thất bại", needs_confirmation: "Chờ xác nhận", recalculation_failed: "Đã cập nhật, tính lại chưa xong" }[status];
}

export function formatSyncTime(value: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", hourCycle: "h23",
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(value)).map(part => [part.type, part.value]));
  return `${parts.hour}:${parts.minute} ${parts.day}/${parts.month}/${parts.year}`;
}

export function freshnessLabel(lastCompletedAt: string | null, recalculationPending = false) {
  if (!lastCompletedAt) return "Chưa cập nhật dữ liệu lần nào";
  return `Dữ liệu cập nhật lúc ${formatSyncTime(lastCompletedAt)}${recalculationPending ? " · Kết quả cảnh báo, tiến độ chưa tính lại xong" : ""}`;
}

export const tableLabel = (table: string) => SYNC_TABLE_LABELS[table] || table;
export const shrinkMessage = (rows: ShrinkRow[]) => rows.map(row => `${tableLabel(row.table)}: ${row.before} → ${row.after}`).join("; ");

export const newClassesMessage = (codes: string[]) => `Lớp mới: ${codes.join(", ")}`;

const OWNER_LABELS: Record<string, string> = { studentCourseOfferings: "lượt sinh viên – học kỳ", studentConductRecords: "lượt lớp – học kỳ" };
/** Students or classes that held rows and now get none from the source. */
export const emptiedMessage = (rows: EmptiedRow[]) => rows.map(row => `${tableLabel(row.table)}: ${row.owners} ${OWNER_LABELS[row.table] || "sinh viên"}`).join("; ");

export function countsSummary(counts: SyncCounts) {
  return (Object.keys(SYNC_ACTION_LABELS) as SyncAction[]).filter(action => counts[action])
    .map(action => `${SYNC_ACTION_LABELS[action]} ${counts[action]}`).join(" · ") || "Không đổi";
}

const shown = (value: unknown) => value == null || value === "" ? "—"
  : typeof value === "boolean" ? (value ? "Có" : "Không")
  : typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value) ? value.slice(0, 10)
  : typeof value === "object" ? JSON.stringify(value) : String(value);

/** The values an update altered. The raw source record is kept in history but not listed. */
export function changedFields(change: Pick<SyncChange, "action" | "before" | "after">) {
  if (change.action !== "update" && change.action !== "revive") return [];
  return Object.entries(change.after || {}).filter(([field]) => field !== "sourcePayload")
    .map(([field, value]) => ({ field, label: FIELD_LABELS[field] || field, before: shown(change.before?.[field]), after: shown(value) }))
    .filter(item => item.before !== item.after);
}

/** Sent in the browser when stored data may have changed, so the freshness line reads it again. */
export const DATA_UPDATED_EVENT = "sms:data-updated";
