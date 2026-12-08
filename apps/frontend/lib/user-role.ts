import type { Role, User } from "../stores/authStore";

type RoleOwner = Pick<User, "role" | "className"> | null | undefined;

const ROLE_LABELS: Record<Role, string> = {
  SYSTEM_ADMIN: "Quản trị hệ thống",
  FACULTY_BOARD: "Ban chủ nhiệm Khoa",
  CLASS_ADVISOR: "Cố vấn học tập",
  FACULTY_STAFF: "Giáo vụ Khoa",
  STUDENT_AFFAIRS_ASSISTANT: "Trợ lý CTSV",
  COMMS_ASSISTANT: "Tổ Truyền thông",
  OTHER: "Người dùng",
};

/** Empty while the account is still unknown, so no role is claimed in the meantime. */
export const roleLabel = (role?: Role) => role ? ROLE_LABELS[role] : "";

/** The School data carries only the faculty code, so the one faculty the app serves is named here. */
const FACULTY_NAMES: Record<string, string> = { CT: "Khoa Công nghệ Thông tin" };

export const facultyLabel = (code?: string | null) => code ? FACULTY_NAMES[code] ?? `Khoa ${code}` : "Phạm vi Khoa";

export function dashboardHeading(user: RoleOwner) {
  if (user?.role === "CLASS_ADVISOR") return {
    title: user.className ? `Tổng quan Lớp ${user.className}` : "Tổng quan lớp phụ trách",
    subtitle: "Theo dõi kết quả học tập, tiến độ và cảnh báo sớm học vụ của lớp phụ trách",
  };
  if (user?.role === "FACULTY_BOARD") return {
    title: "Tổng quan Ban chủ nhiệm Khoa",
    subtitle: "Theo dõi kết quả, tiến độ CTĐT và cảnh báo sớm học vụ theo phạm vi Khoa",
  };
  if (user?.role === "SYSTEM_ADMIN") return {
    title: "Tổng quan Quản trị Hệ thống",
    subtitle: "Theo dõi kết quả đào tạo, tiến độ và cảnh báo học vụ trong dữ liệu hiện có",
  };
  return {
    title: user?.role === "STUDENT_AFFAIRS_ASSISTANT" ? "Tổng quan Công tác sinh viên" : "Tổng quan",
    subtitle: "Theo dõi kết quả học tập, tiến độ và cảnh báo học vụ trong phạm vi được cấp",
  };
}

export const advisorPageTitle = (title: string, className?: string | null) =>
  className ? `${title} • Lớp ${className}` : title;

export const isAdvisorWithoutClass = (user: RoleOwner) => user?.role === "CLASS_ADVISOR" && !user.className;

export const NO_CLASS_NOTICE =
  "Tài khoản của bạn chưa được phân công lớp cố vấn nên chưa có dữ liệu sinh viên. Hãy liên hệ quản trị viên để được phân công.";
