export const studentsPath = "/sinh-vien";
// Tabs of the 360 profile, in display order (SPEC 21 §3.2).
export const studentTabs: Record<string, string> = {
  "tong-quan": "Tổng quan",
  "ho-so": "Thông tin hồ sơ",
  diem: "Điểm học phần",
  "tien-do": "Tiến độ CTĐT",
  "canh-bao": "Cảnh báo học tập",
  "dang-ky": "Đăng ký học phần",
  "ren-luyen": "Điểm rèn luyện",
  "hoat-dong": "Hoạt động",
  "quyet-dinh": "Quyết định",
  "mien-giam": "Miễn giảm học phí",
  "ghi-chu": "Ghi chú nội bộ",
  "lich-su": "Lịch sử thay đổi",
};
export const defaultStudentTab = "tong-quan";

export function studentProfilePath(studentId: string, tab = defaultStudentTab, termId?: number) {
  const path = `${studentsPath}/${encodeURIComponent(studentId)}${tab === defaultStudentTab ? "" : `/${tab}`}`;
  return termId ? `${path}?term=${termId}` : path;
}
