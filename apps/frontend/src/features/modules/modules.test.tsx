import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAdminPage, adminNavigationItems } from "../../app/navigation";
import ModulePage from "./ModulePage";
import { academicModules } from "./modules";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("Academic module navigation", () => {
  it("gives each module a unique route, menu entry and matching page metadata", () => {
    expect(new Set(academicModules.map((module) => module.path)).size).toBe(academicModules.length);
    const children = adminNavigationItems.flatMap((item) => "children" in item ? item.children : []);
    for (const module of academicModules) {
      // Curriculum progress is temporarily out of the menu but its page still opens.
      expect(children.filter((item) => item.key === module.path)).toHaveLength(1);
      expect(getAdminPage(`${module.path}/`)).toEqual({
        key: module.path, title: module.title, group: module.group,
      });
    }
  });

  it("separates curriculum plans, actual registrations and later extensions", () => {
    const find = (path: string) => academicModules.find((module) => module.path === path)!;
    expect(find("/ke-hoach-dang-ky").title).toBe("Kế hoạch học kỳ");
    expect(find("/ke-hoach-dang-ky").group).toBe("Đào tạo");
    expect(find("/dang-ky-hoc-phan").group).toBe("Đăng ký & kết quả");
    expect(find("/ren-luyen").group).toBe("Đăng ký & kết quả");
    expect(find("/canh-bao-hoc-tap").title).toBe("Cảnh báo học tập");
    for (const path of ["/mien-giam-hoc-phi"]) {
      expect(find(path).scope).toBe("Đã triển khai · Nhập JSON và tra cứu");
    }
    expect(academicModules.some((module) => module.path === "/nhap-du-lieu")).toBe(false);
    expect(adminNavigationItems.some((item) => item.label === "Dữ liệu")).toBe(false);
    expect(find("/he-thong/nguoi-dung").group).toBe("Hệ thống");
    expect(find("/he-thong/phan-quyen").group).toBe("Hệ thống");
    expect(find("/he-thong/nhat-ky").group).toBe("Hệ thống");
    expect(adminNavigationItems.at(-1)?.label).toBe("Hệ thống");
    expect(find("/doi-chieu-tien-do").group).toBe("Theo dõi & báo cáo");
    const paths = academicModules.map((module) => module.path);
    expect(paths[paths.indexOf("/ren-luyen") + 1]).toBe("/hoat-dong");
    expect(getAdminPage("/hoat-dong/5")).toMatchObject({ key: "/hoat-dong", title: "Chi tiết hoạt động" });
  });

  it("shows the scope and planned functions without presenting live data", () => {
    const module = academicModules[0];
    render(<ModulePage module={module} />);
    expect(screen.getByRole("heading", { name: module.title })).toBeInTheDocument();
    expect(screen.getByText(module.scope)).toBeInTheDocument();
    expect(screen.getByText(module.description)).toBeInTheDocument();
    for (const feature of module.features) expect(screen.getByText(feature)).toBeInTheDocument();
    expect(screen.getByText("Chức năng đang được xây dựng")).toBeInTheDocument();
    expect(screen.getByText("Chưa có dữ liệu — chức năng đang được xây dựng")).toBeInTheDocument();
  });
});

// The header must not claim an address that does not exist is the overview.
it("names an unknown address as not found", () => {
  expect(getAdminPage("/khong-co-trang-nay")).toEqual({ key: "", title: "Không tìm thấy" });
  expect(getAdminPage("/").title).toBe("Tổng quan");
});
