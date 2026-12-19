import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PermissionsPage, UsersPage } from "./AccessPage";

function jsonResponse(body: unknown, status = 200) {
  return new Response(body === null ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const account = {
  id: 2, username: "gv1", full_name: "Nguyễn Văn A", email: "", is_active: true, must_change_password: true,
  last_login_at: null, created_at: "2026-11-07T10:00:00+07:00", roles: ["ADVISOR"],
};

function renderPage(path = "/he-thong/nguoi-dung", page = <UsersPage />) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}>{page}</MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

describe("AccessPage", () => {
  it("lists accounts and creates one with a temporary password", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input).split("?")[0];
      if (path === "/api/v1/access/accounts" && init?.method === "POST") return jsonResponse({ ...account, id: 3, username: "cv1", assignments: [] }, 201);
      if (path === "/api/v1/access/accounts") return jsonResponse([account]);
      return jsonResponse([]);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    expect(await screen.findByText("gv1")).toBeInTheDocument();
    expect(screen.getByText("Mật khẩu tạm")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tạo tài khoản" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Tên đăng nhập"), { target: { value: "cv1" } });
    fireEvent.change(within(dialog).getByLabelText("Họ tên"), { target: { value: "Chuyên viên 1" } });
    fireEvent.click(within(dialog).getByLabelText("Chuyên viên"));
    fireEvent.change(within(dialog).getByLabelText("Mật khẩu tạm"), { target: { value: "temporary-pass-1" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));

    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true));
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === "POST")!;
    expect(JSON.parse(String(call[1]?.body))).toEqual({ username: "cv1", full_name: "Chuyên viên 1", email: "", roles: ["SPECIALIST"], password: "temporary-pass-1" });
  });

  it("shows the advisor assignments of the selected academic year", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const path = url.split("?")[0];
      if (path === "/api/v1/access/advisor-assignments") {
        return jsonResponse([{
          id: 9, account_id: 2, student_class_id: 4, academic_year_id: 7, created_at: "2026-11-07T10:00:00+07:00",
          username: "gv1", full_name: "Nguyễn Văn A", is_active: true, has_advisor_role: true, class_code: "CTK49A", class_name: "CTK49A", academic_year_code: "2025-2026",
        }]);
      }
      if (path === "/api/v1/catalog/academic-years") return jsonResponse({ items: [{ id: 7, code: "2025-2026" }], pagination: { page: 1, page_size: 100, total_count: 1 } });
      if (path.startsWith("/api/v1/catalog/")) return jsonResponse({ items: [], pagination: { page: 1, page_size: 100, total_count: 0 } });
      return jsonResponse([]);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPage("/he-thong/nguoi-dung?tab=assignments&year=7");

    expect(await screen.findByText("CTK49A")).toBeInTheDocument();
    expect(screen.getByText("Nguyễn Văn A (gv1)")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toContain("/api/v1/access/advisor-assignments?academic_year_id=7");
  });

  it("shows the role and permission matrix on its own page", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse([
      { code: "ADMIN", name: "Quản trị hệ thống", full_scope: true, permissions: ["accounts.manage", "activities.import"] },
      { code: "ADVISOR", name: "GVCN", full_scope: false, permissions: [] },
    ])));
    renderPage("/he-thong/phan-quyen", <PermissionsPage />);

    expect((await screen.findAllByText("Quản trị hệ thống")).length).toBeGreaterThan(0);
    expect(screen.getByText("Lớp được phân công")).toHaveStyle({ textAlign: "center" });
    expect(screen.queryByRole("tab", { name: "Tài khoản" })).not.toBeInTheDocument();
    expect(within(screen.getByText("Nhập dữ liệu hoạt động").closest("tr")!).getByText("Có")).toBeInTheDocument();
  });
});
