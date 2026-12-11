export const frameworkPath = "/khung-chuong-trinh";
export const frameworkTabs: Record<string, string> = {
  items: "Học phần",
  blocks: "Khối & tự chọn",
  issues: "Đối chiếu",
  plans: "Tổng hợp kế hoạch",
  diff: "So sánh phiên bản",
  history: "Lịch sử",
};
export function frameworkDetailPath(id: number, tab = "items") {
  return `${frameworkPath}/${id}/${tab}`;
}

export const appliedPath = "/chuong-trinh-thuc-te";
export const appliedTabs: Record<string, string> = {
  dashboard: "Tổng quan",
  ...frameworkTabs,
  blocks: "Khung tham chiếu",
  // The curriculum's own term plans (SPEC 19); "plans" stays the semester summary of the document.
  "term-plans": "Kế hoạch học kỳ",
};
export function appliedDetailPath(id: number, tab = "dashboard") {
  return `${appliedPath}/${id}/${tab}`;
}

export const planPath = "/ke-hoach-dang-ky";
export const planTrackLabels: Record<string, string> = {
  COMMON: "Chung",
  SOFTWARE: "Phần mềm",
  NETWORK: "Mạng máy tính",
};
export const planTabs: Record<string, string> = {
  summary: "Tổng quan",
  items: "Học phần & nghĩa vụ",
  reconcile: "Đối chiếu CTĐT",
  issues: "Lỗi & cảnh báo",
  overview: "Toàn khóa",
  diff: "So sánh phiên bản",
  history: "Lịch sử",
};
export function planDetailPath(id: number, tab = "summary") {
  return `${planPath}/${id}/${tab}`;
}
