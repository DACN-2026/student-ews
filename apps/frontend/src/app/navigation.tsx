import {
  AppstoreOutlined, BookOutlined, DatabaseOutlined,
  LineChartOutlined, TeamOutlined, ReadOutlined, SettingOutlined,
} from "@ant-design/icons";
import { catalogNavigation } from "../features/catalog/catalogConfig";
import {frameworkPath,frameworkTabs,appliedPath,appliedTabs,planPath,planTabs} from "../features/curriculum/frameworkNavigation";
import { academicModules } from "../features/modules/modules";
import { studentTabs } from "../features/students/studentNavigation";
import { hasPermission } from "../features/auth/session";
import type { AdminSession, Permission } from "../shared/api/client";

export const adminNavigationGroups = [
  { key: "training", label: "Đào tạo", icon: <BookOutlined aria-hidden="true" /> },
  { key: "students", label: "Sinh viên", icon: <TeamOutlined aria-hidden="true" /> },
  { key: "results", label: "Đăng ký & kết quả", icon: <ReadOutlined aria-hidden="true" /> },
  { key: "monitoring", label: "Theo dõi & báo cáo", icon: <LineChartOutlined aria-hidden="true" /> },
  { key: "system", label: "Hệ thống", icon: <SettingOutlined aria-hidden="true" /> },
];

// Pages temporarily left out of the menu; their routes and links from other pages still work.
const hiddenFromMenu = new Set<string>();

function moduleGroup(group: (typeof adminNavigationGroups)[number]) {
  return {
    ...group,
    children: academicModules.filter((module) => module.group === group.label && !hiddenFromMenu.has(module.path))
      .map((module) => ({ key: module.path, label: module.title })),
  };
}

export const adminNavigationItems = [
  { key: "/", label: "Tổng quan", icon: <AppstoreOutlined aria-hidden="true" /> },
  ...adminNavigationGroups.filter((group) => group.key !== "system").map(moduleGroup),
  {
    key: "/danh-muc", label: "Danh mục", icon: <DatabaseOutlined aria-hidden="true" />,
    children: catalogNavigation.map((group) => ({ key: group.key, label: group.label })),
  },
  // System administration closes the menu, after the shared catalog.
  ...adminNavigationGroups.filter((group) => group.key === "system").map(moduleGroup),
];

// Menu entries limited to a permission (SPEC 13 §7.2); other entries are open to every role.
const modulePermissions: Record<string, Permission> = {
  "/he-thong/nguoi-dung": "accounts.manage", "/he-thong/phan-quyen": "accounts.manage", "/he-thong/nhat-ky": "accounts.manage",
};

export function navigationItemsFor(session: AdminSession) {
  return adminNavigationItems
    .map((item) => "children" in item
      ? { ...item, children: item.children.filter((child) => hasPermission(session, modulePermissions[child.key] ?? null)) }
      : item)
    .filter((item) => !("children" in item) || item.children.length > 0);
}

export function canOpenPath(session: AdminSession, path: string): boolean {
  return hasPermission(session, modulePermissions[path] ?? null);
}

export function getAdminPage(pathname: string) {
  const path = pathname.replace(/\/+$/, "") || "/";
  const frameworkMatch=path.match(/^\/khung-chuong-trinh\/[1-9][0-9]*(?:\/([^/]+))?$/);
  if(frameworkMatch)return {key:frameworkPath,title:frameworkTabs[frameworkMatch[1]??"items"]??"Chi tiết khung",group:"Đào tạo",section:"Khung chương trình"};
  const appliedMatch=path.match(/^\/chuong-trinh-thuc-te\/[1-9][0-9]*(?:\/([^/]+))?$/);
  if(appliedMatch)return {key:appliedPath,title:appliedTabs[appliedMatch[1]??"items"]??"Chi tiết CTĐT áp dụng",group:"Đào tạo",section:"CTĐT áp dụng"};
  const planMatch=path.match(/^\/ke-hoach-dang-ky\/[1-9][0-9]*(?:\/([^/]+))?$/);
  if(planMatch)return {key:planPath,title:planTabs[planMatch[1]??"summary"]??"Chi tiết kế hoạch",group:"Đào tạo",section:"Kế hoạch học kỳ"};
  if(/^\/dang-ky-hoc-phan\/[^/]+(?:\/[1-9][0-9]*)?$/.test(path))return {key:"/dang-ky-hoc-phan",title:"Chi tiết sinh viên",group:"Đăng ký & kết quả",section:"Đăng ký học phần"};
  if(/^\/diem-so\/[^/]+(?:\/[1-9][0-9]*)?$/.test(path))return {key:"/diem-so",title:"Chi tiết sinh viên",group:"Đăng ký & kết quả",section:"Điểm học phần"};
  if(/^\/ren-luyen\/[^/]+(?:\/[1-9][0-9]*)?$/.test(path))return {key:"/ren-luyen",title:"Chi tiết sinh viên",group:"Đăng ký & kết quả",section:"Điểm rèn luyện"};
  const studentMatch=path.match(/^\/sinh-vien\/[^/]+(?:\/([^/]+))?$/);
  if(studentMatch)return {key:"/sinh-vien",title:studentTabs[studentMatch[1]??"tong-quan"]??"Hồ sơ sinh viên",group:"Sinh viên",section:"Sinh viên & hồ sơ 360"};
  if(/^\/bo-tieu-chi-canh-bao\/[1-9][0-9]*$/.test(path))return {key:"/bo-tieu-chi-canh-bao",title:"Chi tiết bộ tiêu chí",group:"Theo dõi & báo cáo",section:"Bộ tiêu chí cảnh báo"};
  if(/^\/doi-chieu-tien-do\/[^/]+$/.test(path))return {key:"/doi-chieu-tien-do",title:"Chi tiết sinh viên",group:"Theo dõi & báo cáo",section:"Kiểm tra hoàn thành khung CTĐT"};
  const catalogGroup = catalogNavigation.find((group) =>
    group.key === path || group.tabs.some((tab) => tab.path === path),
  );
  if (catalogGroup) {
    const tab = catalogGroup.tabs.find((item) => item.path === path);
    return { key: catalogGroup.key, title: tab?.label ?? catalogGroup.label, group: "Danh mục", section: catalogGroup.label };
  }
  const module = academicModules.find((item) => item.path === path);
  if (module) return { key: module.path, title: module.title, group: module.group };
  return path === "/danh-muc"
    ? { key: path, title: "Danh mục" }
    : { key: "/", title: "Tổng quan" };
}
