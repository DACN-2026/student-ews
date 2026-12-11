import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AdminLayout from "./AdminLayout";
import { nonAdminSession } from "../features/auth/testSession";
import { roleLabels } from "../shared/api/client";

const admin = { ...nonAdminSession, roles: ["ADMIN"], permissions: ["accounts.manage"] } as typeof nonAdminSession;
const sections = ["Đào tạo", "Sinh viên", "Đăng ký & kết quả", "Theo dõi & báo cáo", "Danh mục", "Hệ thống"];
const pageCount = 23;
const response = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => String(input).includes("/academic-terms/current")
    ? response({ item: null })
    : response({ items: [], pagination: { page: 1, page_size: 100, total_count: 0 } }));
});
afterEach(() => vi.unstubAllGlobals());

function mount() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={["/"]}><Routes>
      <Route element={<AdminLayout session={admin} />}><Route path="*" element={<p>Trang</p>} /></Route>
    </Routes></MemoryRouter>
  </QueryClientProvider>);
}
function expectEveryPageWithItsIcon() {
  const pages = screen.getAllByRole("menuitem");
  expect(pages).toHaveLength(pageCount);
  for (const page of pages) expect(page.querySelector(".anticon")).not.toBeNull();
}

it("lists every page with an icon under plain section headings, with nothing to unfold", () => {
  mount();
  expect([...document.querySelectorAll(".ant-menu-item-group-title")].map((title) => title.textContent)).toEqual(sections);
  // A page may share its heading's name, so unfolding is ruled out by the menu having no submenu.
  expect(document.querySelector(".ant-menu-submenu")).toBeNull();
  expectEveryPageWithItsIcon();
});

it("keeps every page reachable when the sidebar is narrowed to icons", () => {
  mount();
  fireEvent.click(screen.getByRole("button", { name: "Thu gọn điều hướng" }));
  expectEveryPageWithItsIcon();
});

it("shows who is signed in and their role between the product name and the pages", () => {
  mount();
  const who = screen.getByRole("group", { name: "Người đang đăng nhập" });
  expect(who).toHaveTextContent(`${admin.full_name}${roleLabels.ADMIN}`);
  const pages = screen.getByRole("navigation", { name: "Điều hướng chính" });
  expect(screen.getByText("Student EWS").compareDocumentPosition(who) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(who.compareDocumentPosition(pages) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  // Narrowed to icons, the name and role are still told on hover.
  fireEvent.click(screen.getByRole("button", { name: "Thu gọn điều hướng" }));
  expect(screen.getByRole("group", { name: "Người đang đăng nhập" })).toHaveAttribute("title", `${admin.full_name} · ${roleLabels.ADMIN}`);
});
