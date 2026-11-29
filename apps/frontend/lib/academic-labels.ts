const PLAN_STATUS_NAMES: Record<string, string> = { draft: "Bản nháp", locked: "Đã khóa", archived: "Lưu trữ" };

export const planStatusLabel = (status?: string | null) => PLAN_STATUS_NAMES[status ?? ""] ?? "Chưa xác định";

/** The School often gives a class one string as both code and name; it is written once. */
export const classLabel = (classId: string, className?: string | null) =>
  className && className !== classId ? `${classId} - ${className}` : classId;

export const academicsTitle = (canManage: boolean) => `${canManage ? "Quản trị " : ""}Đào tạo & Khung Chương trình`;
