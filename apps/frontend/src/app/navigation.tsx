import {
  ApartmentOutlined, AppstoreOutlined, AuditOutlined, BankOutlined, BarChartOutlined, BookOutlined,
  CalendarOutlined, CarryOutOutlined, FieldTimeOutlined, FileProtectOutlined, FormOutlined, HistoryOutlined,
  IdcardOutlined, PercentageOutlined, ProfileOutlined, ReadOutlined, SafetyOutlined, SlidersOutlined,
  StarOutlined, TagsOutlined, TeamOutlined, TrophyOutlined, UserOutlined, WarningOutlined,
} from "@ant-design/icons";
import type { ReactNode } from "react";
import { catalogNavigation } from "../features/catalog/catalogConfig";
import {frameworkPath,frameworkTabs,appliedPath,appliedTabs,planPath,planTabs} from "../features/curriculum/frameworkNavigation";
import { academicModules } from "../features/modules/modules";
import { studentTabs } from "../features/students/studentNavigation";
import { hasPermission } from "../features/auth/session";
import type { AdminSession, Permission } from "../shared/api/client";

export const adminNavigationGroups = [
  { key: "training", label: "Đào tạo" },
  { key: "students", label: "Sinh viên" },
  { key: "results", label: "Đăng ký & kết quả" },
  { key: "monitoring", label: "Theo dõi & báo cáo" },
  { key: "system", label: "Hệ thống" },
];

// One icon per page, so the sidebar narrowed to icons can still tell them apart.
const pageIcons: Record<string, ReactNode> = {
  "/hoc-phan": <BookOutlined aria-hidden="true" />,
  "/khung-chuong-trinh": <ApartmentOutlined aria-hidden="true" />,
  "/chuong-trinh-thuc-te": <ProfileOutlined aria-hidden="true" />,
  "/ke-hoach-dang-ky": <CalendarOutlined aria-hidden="true" />,
  "/sinh-vien": <TeamOutlined aria-hidden="true" />,
  "/quyet-dinh-sinh-vien": <FileProtectOutlined aria-hidden="true" />,
  "/mien-giam-hoc-phi": <PercentageOutlined aria-hidden="true" />,
  "/dang-ky-hoc-phan": <FormOutlined aria-hidden="true" />,
  "/diem-so": <ReadOutlined aria-hidden="true" />,
  "/ren-luyen": <StarOutlined aria-hidden="true" />,
  "/hoat-dong": <TrophyOutlined aria-hidden="true" />,
  "/tien-do-dang-ky": <CarryOutOutlined aria-hidden="true" />,
  "/doi-chieu-tien-do": <AuditOutlined aria-hidden="true" />,
  "/canh-bao-hoc-tap": <WarningOutlined aria-hidden="true" />,
  "/bo-tieu-chi-canh-bao": <SlidersOutlined aria-hidden="true" />,
  "/bao-cao": <BarChartOutlined aria-hidden="true" />,
  "/danh-muc/to-chuc": <BankOutlined aria-hidden="true" />,
  "/danh-muc/khoa-lop": <IdcardOutlined aria-hidden="true" />,
  "/danh-muc/nam-hoc-hoc-ky": <FieldTimeOutlined aria-hidden="true" />,
  "/danh-muc/phu-tro": <TagsOutlined aria-hidden="true" />,
  "/he-thong/nguoi-dung": <UserOutlined aria-hidden="true" />,
  "/he-thong/phan-quyen": <SafetyOutlined aria-hidden="true" />,
  "/he-thong/nhat-ky": <HistoryOutlined aria-hidden="true" />,
};

const menuPage = (key: string, label: string) => ({ key, label, icon: pageIcons[key] });

// Pages temporarily left out of the menu; their routes and links from other pages still work.
const hiddenFromMenu = new Set<string>();

function moduleGroup(group: (typeof adminNavigationGroups)[number]) {
  return {
    ...group,
    children: academicModules.filter((module) => module.group === group.label && !hiddenFromMenu.has(module.path))
      .map((module) => menuPage(module.path, module.title)),
  };
}

export const adminNavigationItems = [
  { key: "/", label: "Tổng quan", icon: <AppstoreOutlined aria-hidden="true" /> },
  ...adminNavigationGroups.filter((group) => group.key !== "system").map(moduleGroup),
  {
    key: "/danh-muc", label: "Danh mục",
    children: catalogNavigation.map((group) => menuPage(group.key, group.label)),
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
  if(/^\/hoat-dong\/[1-9][0-9]*$/.test(path))return {key:"/hoat-dong",title:"Chi tiết hoạt động",group:"Đăng ký & kết quả",section:"Hoạt động"};
  const studentMatch=path.match(/^\/sinh-vien\/[^/]+(?:\/([^/]+))?$/);
  if(studentMatch)return {key:"/sinh-vien",title:studentTabs[studentMatch[1]??"tong-quan"]??"Hồ sơ sinh viên",group:"Sinh viên",section:"Sinh viên"};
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
    : path === "/"
      ? { key: "/", title: "Tổng quan" }
      : { key: "", title: "Không tìm thấy" };
}
