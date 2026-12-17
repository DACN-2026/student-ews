import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ConfigProvider } from "antd";
import viVN from "antd/locale/vi_VN";
import { BrowserRouter, Outlet, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionContext } from "../auth/session";
import { nonAdminSession } from "../auth/testSession";
import CatalogPage from "./CatalogPage";
import { catalogPages } from "./catalogConfig";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "X-Request-ID": "test-request" },
  });
}

function page(items: unknown[]) {
  return { items, pagination: { page: 1, page_size: 100, total_count: items.length } };
}

function renderCatalogPage(path = "/danh-muc/to-chuc/khoa", session: typeof nonAdminSession | null = null) {
  window.history.replaceState({}, "", path);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <SessionContext.Provider value={session}><ConfigProvider locale={viVN}>
      <QueryClientProvider client={client}>
        <BrowserRouter>
          <Routes>
            <Route element={<Outlet context={{ currentTermError: false }} />}>
              {catalogPages.map((page) => (
                <Route key={page.path} path={page.path} element={<CatalogPage key={page.resource} activeResource={page.resource} />} />
              ))}
            </Route>
          </Routes>
        </BrowserRouter>
      </QueryClientProvider>
    </ConfigProvider></SessionContext.Provider>,
  );
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("CatalogPage", () => {
  it("opens a tab from its URL and resets the editor and filters when navigating", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(page([]))));
    renderCatalogPage("/danh-muc/to-chuc/nganh");
    expect(screen.getByRole("tab", { name: "Ngành" })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("tab", { name: "Học kỳ thực tế" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Lọc theo mã"), { target: { value: "CT" } });
    fireEvent.click(screen.getByRole("button", { name: "Thêm ngành" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Chuyên ngành" }));
    expect(window.location.pathname).toBe("/danh-muc/to-chuc/chuyen-nganh");
    expect(screen.getByLabelText("Lọc theo mã")).toHaveValue("");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("tab", { name: "Chuyên ngành" })).toHaveAttribute("aria-selected", "true");
    window.history.back();
    await waitFor(() => expect(screen.getByRole("tab", { name: "Ngành" })).toHaveAttribute("aria-selected", "true"));
    expect(window.location.pathname).toBe("/danh-muc/to-chuc/nganh");
    window.history.forward();
    await waitFor(() => expect(screen.getByRole("tab", { name: "Chuyên ngành" })).toHaveAttribute("aria-selected", "true"));
  });

  it("offers no name filter where a record has no name", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(page([{ id: 1, code: "2026-2027" }]))));
    renderCatalogPage("/danh-muc/nam-hoc-hoc-ky/nam-hoc");
    expect(await screen.findByRole("cell", { name: "2026-2027" })).toBeInTheDocument();
    expect(screen.getByLabelText("Lọc theo mã")).toBeInTheDocument();
    expect(screen.queryByLabelText("Lọc theo tên")).not.toBeInTheDocument();
  });

  it("drops a name column that only repeats the code", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(page([{ id: 1, code: "DHCQ2022", name: "DHCQ2022", enroll_year: 2022 }]))));
    renderCatalogPage("/danh-muc/khoa-lop/khoa-dao-tao");
    expect(await screen.findByRole("cell", { name: "DHCQ2022" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Tên khóa" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Lọc theo tên")).not.toBeInTheDocument();
  });

  it("offers the change history to the administrator only", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(page([{ id: 1, code: "CT", name: "Khoa CNTT" }]))));
    renderCatalogPage("/danh-muc/to-chuc/khoa", nonAdminSession);
    expect(await screen.findByText("Khoa CNTT")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Lịch sử" })).not.toBeInTheDocument();
  });

  it("previews a template file before confirming import", async () => {
    const contents = '[{"code":"CT","name":"Khoa Công nghệ thông tin"}]';
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input).split("?")[0];
      if (path.endsWith("/imports/preview") && init?.method === "POST") {
        return jsonResponse({ total: 1, create: 1, unchanged: 0, errors: [] });
      }
      if (path.endsWith("/imports/confirm") && init?.method === "POST") {
        return jsonResponse({ total: 1, create: 1, unchanged: 0, errors: [] });
      }
      if (path === "/api/v1/catalog/departments") return jsonResponse(page([]));
      if (path === "/api/v1/catalog/academic-terms/current") return jsonResponse({ item: null });
      throw new Error("unexpected request " + path);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderCatalogPage();

    fireEvent.click(await screen.findByRole("button", { name: "Nhập dữ liệu" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("link", { name: "Tải template khoa" })).toHaveAttribute("href", "/catalog-templates/departments.json");
    const file = new File([contents], "departments.json", { type: "application/json" });
    Object.defineProperty(file, "text", { value: async () => contents });
    fireEvent.change(within(dialog).getByLabelText("Chọn file JSON"), { target: { files: [file] } });
    const previewButton = within(dialog).getByRole("button", { name: "Xem trước" });
    await waitFor(() => expect(previewButton).toBeEnabled());
    fireEvent.click(previewButton);
    expect(await within(dialog).findByText("1 mục: 1 sẽ tạo, 0 đã có.")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Xác nhận nhập" }));
    await waitFor(() => {
      const calls = fetchMock.mock.calls.filter(([path]) => String(path).includes("/imports/"));
      expect(calls).toHaveLength(2);
      expect(calls.map(([, init]) => init?.body)).toEqual([contents, contents]);
    });
  });

  it("creates a catalog record without source fields", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input).split("?")[0];
      if (path === "/api/v1/catalog/departments" && init?.method === "POST") {
        return jsonResponse({
          id: 1, code: "CT", name: "Khoa Công nghệ thông tin",
        }, 201);
      }
      if (path === "/api/v1/catalog/departments") {
        return jsonResponse(page([{
          id: 1, code: "CT", name: "Khoa Công nghệ thông tin",
        }]));
      }
      if (path === "/api/v1/catalog/academic-years") return jsonResponse(page([]));
      if (path === "/api/v1/catalog/academic-terms/current") return jsonResponse({ item: null });
      throw new Error("unexpected request " + path);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderCatalogPage();

    fireEvent.click(await screen.findByRole("button", { name: "Thêm khoa" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Mã khoa"), { target: { value: "CT" } });
    fireEvent.change(within(dialog).getByLabelText("Tên khoa"), { target: { value: "Khoa Công nghệ thông tin" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));

    await waitFor(() => {
      const createCall = fetchMock.mock.calls.find(([input, init]) =>
        String(input) === "/api/v1/catalog/departments" && init?.method === "POST",
      );
      expect(createCall).toBeDefined();
      expect(JSON.parse(String(createCall?.[1]?.body))).toEqual({
        code: "CT",
        name: "Khoa Công nghệ thông tin",
      });
    });
    expect(await screen.findByText("Khoa Công nghệ thông tin")).toBeInTheDocument();
  });

  it("sets a single current term through the dedicated action", async () => {
    const term = {
      id: 11,
      academic_year_id: 4,
      code: "HK01",
      is_current: false,
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input).split("?")[0];
      if (path === "/api/v1/catalog/academic-terms/11/make-current" && init?.method === "POST") {
        return jsonResponse({ ...term, is_current: true }, 200);
      }
      if (path === "/api/v1/catalog/academic-terms") {
        return jsonResponse(page([{ ...term, is_current: fetchMock.mock.calls.some(([callPath]) => String(callPath).includes("make-current")) }]));
      }
      if (path === "/api/v1/catalog/academic-years") {
        return jsonResponse(page([{ id: 4, code: "2025-2026" }]));
      }
      if (path === "/api/v1/catalog/academic-terms/current") {
        return jsonResponse({
          item: fetchMock.mock.calls.some(([callPath]) => String(callPath).includes("make-current"))
            ? { ...term, is_current: true }
            : null,
        });
      }
      throw new Error("unexpected request " + path);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderCatalogPage("/danh-muc/nam-hoc-hoc-ky/nam-hoc");

    fireEvent.click(await screen.findByRole("tab", { name: "Học kỳ thực tế" }));
    expect(window.location.pathname).toBe("/danh-muc/nam-hoc-hoc-ky/hoc-ky");
    fireEvent.click(await screen.findByRole("button", { name: "Đặt hiện tại" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(([input, init]) =>
        String(input).includes("/make-current") && init?.method === "POST",
      );
      expect(call).toBeDefined();
      expect(call?.[1]?.body).toBeUndefined();
    });
    expect(await screen.findByText("Hiện tại")).toBeInTheDocument();
  });
});

it("counts the records in the filter bar, like the other lists", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(page([]))));
  renderCatalogPage();
  expect(await screen.findByText("0 kết quả")).toHaveClass("filter-bar-total");
  expect(screen.queryByText("0 mục")).not.toBeInTheDocument();
  vi.unstubAllGlobals();
});

it("keeps the code filter in the address", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const mock = vi.fn(async (input: RequestInfo | URL) => jsonResponse(page(String(input) ? [] : [])));
  vi.stubGlobal("fetch", mock);
  renderCatalogPage("/danh-muc/to-chuc/khoa?code=abc");
  expect(screen.getByLabelText("Lọc theo mã")).toHaveValue("abc");
  await waitFor(() => expect(mock.mock.calls.some(([url]) => String(url).includes("code=abc"))).toBe(true));
  vi.unstubAllGlobals();
});
