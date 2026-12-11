import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../../app/App";
import { AppProviders } from "../../app/AppProviders";

const adminSession = {
  id: 1,
  username: "admin",
  full_name: "",
  roles: ["ADMIN"],
  permissions: ["catalog.write", "accounts.manage"],
  full_scope: true,
  must_change_password: false,
  expires_at: "2030-01-01T15:00:00+07:00",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function emptyCatalogResponse() {
  return jsonResponse({ items: [], pagination: { page: 1, page_size: 100, total_count: 0 } });
}

function renderApp(path: string) {
  window.history.replaceState({}, "", path);
  return render(
    <AppProviders>
      <App />
    </AppProviders>,
  );
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const accountMenu = async () =>
  within((await screen.findByRole("menuitem", { name: "Đăng xuất" })).closest<HTMLElement>(".admin-account-popup")!);

describe("admin authentication flow", () => {
  it("says an unknown address does not exist instead of switching to the overview", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input).split("?")[0];
      if (path === "/api/v1/auth/me") return jsonResponse(adminSession);
      if (path === "/api/v1/catalog/academic-terms/current") return jsonResponse({ item: null });
      return emptyCatalogResponse();
    }));
    renderApp("/khong-co-trang-nay");

    expect(await screen.findByText("Không tìm thấy trang")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Về Tổng quan" })).toHaveAttribute("href", "/");
    expect(window.location.pathname).toBe("/khong-co-trang-nay");
  });

  it("keeps the shell and account consistent across pages, then logs out", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input).split("?")[0];
      if (path === "/api/v1/auth/login" && init?.method === "POST") {
        return jsonResponse(adminSession);
      }
      if (path === "/api/v1/auth/me") {
        return jsonResponse(adminSession);
      }
      if (path === "/health/ready") {
        return jsonResponse({ status: "ready" });
      }
      if (path === "/api/v1/auth/logout" && init?.method === "POST") {
        return new Response(null, { status: 204 });
      }
      if (path === "/api/v1/catalog/academic-terms/current") {
        return jsonResponse({ item: null });
      }
      if (path === "/api/v1/catalog/departments" || path === "/api/v1/catalog/academic-years") {
        return emptyCatalogResponse();
      }
      throw new Error(`unexpected request ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderApp("/login");

    fireEvent.change(screen.getByLabelText("Tên đăng nhập"), {
      target: { value: "admin" },
    });
    fireEvent.change(screen.getByLabelText("Mật khẩu"), {
      target: { value: "a-long-admin-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    expect(await screen.findByText("Tổng quan Khoa")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Điều hướng chính" })).toBeInTheDocument();
    const adminChecksBeforeNavigation = fetchMock.mock.calls.filter(
      ([input]) => String(input).split("?")[0] === "/api/v1/auth/me",
    ).length;
    fireEvent.click(await screen.findByRole("link", { name: "Tổ chức & ngành đào tạo" }));
    expect(await screen.findByRole("status", { name: "Kỳ hiện tại: Chưa đặt" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("link", { name: "Tổ chức & ngành đào tạo" })).toHaveAttribute("aria-current", "page"));
    expect(fetchMock.mock.calls.filter(
      ([input]) => String(input).split("?")[0] === "/api/v1/auth/me",
    )).toHaveLength(adminChecksBeforeNavigation);

    fireEvent.click(screen.getByRole("button", { name: "Tài khoản" }));
    expect((await accountMenu()).getByText("admin")).toBeInTheDocument();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);

    fireEvent.click(screen.getByRole("menuitem", { name: "Đăng xuất" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Đăng nhập quản trị" })).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/auth/logout",
      expect.objectContaining({ method: "POST", credentials: "same-origin" }),
    );
  });

  it("redirects to login when no valid session exists", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(
          {
            error: {
              code: "unauthenticated",
              message: "Vui lòng đăng nhập.",
              request_id: "request-test",
            },
          },
          401,
        ),
      ),
    );
    renderApp("/");

    expect(await screen.findByRole("heading", { name: "Đăng nhập quản trị" })).toBeInTheDocument();
    expect(screen.getByText(/Phiên đăng nhập chưa có hiệu lực/)).toBeInTheDocument();
  });

  it("offers Google sign-in and explains a rejected Google account", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === "/api/v1/auth/providers") return jsonResponse({ google: true });
      return jsonResponse({ error: { code: "unauthenticated", message: "Vui lòng đăng nhập.", request_id: "r" } }, 401);
    }));
    renderApp("/login?google_error=not_provisioned");

    const google = await screen.findByRole("link", { name: /Đăng nhập bằng Google/ });
    expect(google).toHaveAttribute("href", "/api/v1/auth/google/start");
    expect(screen.getByText(/Email này chưa được cấp tài khoản/)).toBeInTheDocument();
  });

  it("opens the catalog directly with the catalog navigation selected", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input).split("?")[0];
      if (path === "/api/v1/auth/me") return jsonResponse(adminSession);
      if (path === "/api/v1/catalog/academic-terms/current") {
        return jsonResponse({ item: { id: 11, academic_year_id: 4, code: "HK01" } });
      }
      if (path === "/api/v1/catalog/academic-years") {
        return jsonResponse({ items: [{ id: 4, code: "2025-2026" }], pagination: { page: 1, page_size: 100, total_count: 1 } });
      }
      if (path === "/api/v1/catalog/departments") return emptyCatalogResponse();
      throw new Error(`unexpected request ${path}`);
    }));
    renderApp("/danh-muc");

    expect(await screen.findByRole("status", { name: "Kỳ hiện tại: 2025-2026 · HK01" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("link", { name: "Tổ chức & ngành đào tạo" })).toHaveAttribute("aria-current", "page"));
    expect(window.location.pathname).toBe("/danh-muc/to-chuc/khoa");
    expect(screen.getByRole("button", { name: "Tài khoản" })).toBeInTheDocument();
  });

  it("shows a compact breadcrumb on mobile and opens the full path on click", async () => {
    const originalMatchMedia = window.matchMedia;
    vi.stubGlobal("matchMedia", (query: string) => ({
      ...originalMatchMedia(query), matches: query === "(max-width: 991px)",
    }));
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input).split("?")[0];
      if (path === "/api/v1/auth/me") return jsonResponse(adminSession);
      if (path === "/api/v1/catalog/academic-terms/current") return jsonResponse({ item: null });
      return emptyCatalogResponse();
    }));
    renderApp("/danh-muc/to-chuc/nganh");

    const breadcrumb = await screen.findByRole("navigation", { name: "Vị trí hiện tại" });
    expect(within(breadcrumb).getByText("Ngành")).toHaveAttribute("aria-current", "page");
    expect(within(breadcrumb).queryByText("Danh mục")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Ngành" })).toHaveClass("admin-visually-hidden");
    fireEvent.click(within(breadcrumb).getByRole("button", { name: "Xem đường dẫn đầy đủ" }));
    const path = await screen.findByRole("list", { name: "Đường dẫn đầy đủ" });
    expect(within(path).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Danh mục", "Tổ chức & ngành đào tạo", "Ngành",
    ]);
  });

  it("keeps the dashboard open and shows an error when logout fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (path === "/api/v1/auth/me") return jsonResponse(adminSession);
      if (path === "/health/ready") return jsonResponse({ status: "ready" });
      if (path === "/api/v1/catalog/academic-terms/current") return jsonResponse({ item: null });
      if (path.startsWith("/api/v1/catalog/academic-years")) return emptyCatalogResponse();
      if (path === "/api/v1/auth/logout" && init?.method === "POST") {
        return jsonResponse({
          error: { code: "logout_failed", message: "Không thể kết thúc phiên.", request_id: "test-request" },
        }, 503);
      }
      throw new Error(`unexpected request ${path}`);
    }));
    renderApp("/");

    expect(await screen.findByText("Tổng quan Khoa")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tài khoản" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Đăng xuất" }));

    expect(await screen.findByText("Không thể kết thúc phiên.")).toBeInTheDocument();
    expect(screen.getByText("Tổng quan Khoa")).toBeInTheDocument();
  });

  it("hides the access page and write actions from an advisor", async () => {
    const advisorSession = { ...adminSession, id: 2, username: "gv", full_name: "Nguyễn Văn A", roles: ["ADVISOR"], permissions: ["students.notes.write"], full_scope: false };
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input).split("?")[0];
      if (path === "/api/v1/auth/me") return jsonResponse(advisorSession);
      if (path === "/api/v1/auth/me/assignments") return jsonResponse([]);
      if (path === "/health/ready") return jsonResponse({ status: "ready" });
      if (path === "/api/v1/catalog/academic-terms/current") return jsonResponse({ item: null });
      return emptyCatalogResponse();
    }));
    renderApp("/danh-muc/to-chuc/nganh");

    expect(await screen.findByRole("heading", { level: 1, name: "Ngành" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Quản lý người dùng" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Phân quyền" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Nhật ký hệ thống" })).not.toBeInTheDocument();
    expect(screen.queryByText("Hệ thống")).not.toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Báo cáo thống kê" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Nhập dữ liệu/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tài khoản" }));
    const account = await accountMenu();
    expect(account.getByText("Nguyễn Văn A")).toBeInTheDocument();
    expect(account.getByText("GVCN")).toBeInTheDocument();
  });

  it("requires a new password before opening the application", async () => {
    let mustChange = true;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input).split("?")[0];
      if (path === "/api/v1/auth/me") return jsonResponse({ ...adminSession, must_change_password: mustChange });
      if (path === "/api/v1/auth/change-password" && init?.method === "POST") {
        mustChange = false;
        return new Response(null, { status: 204 });
      }
      if (path === "/health/ready") return jsonResponse({ status: "ready" });
      if (path === "/api/v1/catalog/academic-terms/current") return jsonResponse({ item: null });
      return emptyCatalogResponse();
    });
    vi.stubGlobal("fetch", fetchMock);
    renderApp("/");

    expect(await screen.findByRole("heading", { name: "Đổi mật khẩu" })).toBeInTheDocument();
    expect(screen.queryByText("Tổng quan Khoa")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Mật khẩu hiện tại"), { target: { value: "temporary-pass-1" } });
    fireEvent.change(screen.getByLabelText("Mật khẩu mới"), { target: { value: "a-new-password-2" } });
    fireEvent.change(screen.getByLabelText("Nhập lại mật khẩu mới"), { target: { value: "a-new-password-2" } });
    fireEvent.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));

    expect(await screen.findByText("Tổng quan Khoa")).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([input]) => String(input) === "/api/v1/auth/change-password");
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ current_password: "temporary-pass-1", new_password: "a-new-password-2" });
  });
});
