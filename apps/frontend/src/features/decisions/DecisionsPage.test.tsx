import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { MemoryRouter, useLocation } from "react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SessionContext } from "../auth/session";
import { nonAdminSession } from "../auth/testSession";
import DecisionsPage from "./DecisionsPage";
import type { Decision } from "./api";

const decision = (studentId = "001", id = 1): Decision => ({
  academic_year_id: 1, academic_term_id: 2, is_academic_warning: true, id, student_id: studentId, name: "Nguyễn An", decision_number: "340/QÐ-ÐHÐL_03042026",
  year_study: "2025-2026", term_id: "HK02", decision_type_id: 16, sign_date: "2026-04-03", source_update_date: "2026-04-06",
  source_data: { YearStudy: "2025-2026", TermID: "HK02", StudentID: studentId, DecisionNumber: "340/QÐ-ÐHÐL_03042026", DecisionAlias: "Alias độc lập",
    SignStaff: "", SignDate: "03/04/2026", DecisionTypeID: 16, DecisionName: "Quyết định khác", Reason: "", FullText: "Cảnh báo học vụ(HK1, 2025-2026)", UpdateStaff: null, UpdateDate: "06/04/2026" },
  created_at: "2026-11-01T00:00:00Z", updated_at: "2026-11-01T00:00:00Z", imported_by: 1,
});
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const page = (items: Decision[], total = items.length) => ({
  items, pagination: { page: 1, page_size: 20, total_count: total },
  summary: { academic_warning_count: items.filter((row) => row.is_academic_warning).length, academic_warning_student_count: new Set(items.filter((row) => row.is_academic_warning).map((row) => row.student_id)).size },
});
const Address = () => <output aria-label="Địa chỉ">{useLocation().search}</output>;
function mount(studentId?: string, session: typeof nonAdminSession | null = null, path = "/quyet-dinh-sinh-vien") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const view = (id?: string) => <SessionContext.Provider value={session}><QueryClientProvider client={client}><ConfigProvider theme={{ token: { motion: false } }}><MemoryRouter initialEntries={[path]}><DecisionsPage key={id ?? "all"} studentId={id} /><Address /></MemoryRouter></ConfigProvider></QueryClientProvider></SessionContext.Provider>;
  return { ...render(view(studentId)), view };
}
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

const detailLabels = () => Array.from(document.querySelectorAll(".ant-descriptions-item-label"), (label) => label.textContent);

it("reads details and audited snapshots without inferring the effective date or warning category", async () => {
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/history")) return response({ items: [{ id: 1, action: "import_create", admin_id: 1, occurred_at: "2026-11-01T00:00:00Z", before_data: null, after_data: decision() }], pagination: { page: 1, page_size: 20, total_count: 1 } });
    if (url === "/api/v1/student-decisions/1") return response(decision());
    return response(page([decision()]));
  });
  vi.stubGlobal("fetch", mock);mount();
  fireEvent.click(await screen.findByRole("button", { name: "Chi tiết" }));
  await screen.findByText("Loại quyết định", { selector: ".ant-descriptions-item-label" });
  // Plain labels only: no internal codes, source-system columns or empty fields.
  expect(detailLabels()).toEqual(["MSSV", "Họ tên", "Số quyết định", "Loại quyết định", "Phân loại", "Nội dung", "Năm học", "Học kỳ", "Ngày ký", "Nhập lần đầu", "Lần nhập thay đổi gần nhất", "Admin nhập gần nhất"]);
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  fireEvent.click(screen.getByRole("button", { name: "Lịch sử" }));
  expect(await screen.findByText("import_create")).toBeInTheDocument();
});

it("offers the change history to the administrator only", async () => {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => response(String(input) === "/api/v1/student-decisions/1" ? { ...decision(), imported_by: undefined } : page([{ ...decision(), imported_by: undefined }]))));
  mount(undefined, nonAdminSession);
  const detail = await screen.findByRole("button", { name: "Chi tiết" });
  expect(screen.getByRole("columnheader", { name: "MSSV" })).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "Họ tên hiện tại" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Lịch sử" })).not.toBeInTheDocument();
  fireEvent.click(detail);
  await screen.findByText("Loại quyết định", { selector: ".ant-descriptions-item-label" });
  expect(detailLabels()).toEqual(["MSSV", "Họ tên", "Số quyết định", "Loại quyết định", "Phân loại", "Nội dung", "Năm học", "Học kỳ", "Ngày ký"]);
});

it("shows an unused choice filter as a hint, not as a picked value", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => response(page([decision()]))));
  mount();
  for (const hint of await screen.findAllByText("Tất cả")) expect(hint).toHaveClass("ant-select-placeholder");
});

it("leaves the student's own number and name out of their record", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => response(page([decision()]))));
  mount("001");
  expect(await screen.findByRole("cell", { name: "340/QÐ-ÐHÐL_03042026" })).toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: "MSSV" })).not.toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: "Họ tên hiện tại" })).not.toBeInTheDocument();
  expect(screen.getByPlaceholderText("Số quyết định")).toBeInTheDocument();
});

// Year and term are picked from the catalog, like on the other lists.
const catalog = (url: string) => {
  const items = url.includes("/academic-years") ? [{ id: 1, code: "2025-2026" }]
    : [{ id: 2, code: "HK02", academic_year_id: 1 }, { id: 1, code: "HK01", academic_year_id: 1 }];
  return response({ items, pagination: { page: 1, page_size: 100, total_count: items.length } });
};
async function choose(label: string, value: string) {
  fireEvent.mouseDown(screen.getByRole("combobox", { name: label }));
  fireEvent.click(await screen.findByText(value, { selector: ".ant-select-item-option-content" }));
}
const selected = (label: string) => screen.getByRole("combobox", { name: label }).closest(".ant-select")!;

it("sends filters and pagination and resets them when moving to another student", async () => {
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    if (String(input).includes("/catalog/")) return catalog(String(input));const id = String(input).includes("/002/") ? "002" : "001";return response(page([{ ...decision(id), decision_number: "QD-" + id }], 21));
  });
  vi.stubGlobal("fetch", mock);const { rerender, view } = mount("001");
  expect(await screen.findByText("QD-001")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Nhập dữ liệu" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByTitle("2"));
  await waitFor(() => expect(mock.mock.calls.some(([url]) => String(url).includes("page=2"))).toBe(true));
  fireEvent.change(screen.getByLabelText("Tìm quyết định"), { target: { value: "SYS_" } });
  await waitFor(() => expect(mock.mock.calls.some(([url]) => String(url).includes("page=1&page_size=20&search=SYS_"))).toBe(true));
  expect(selected("Học kỳ")).toHaveClass("ant-select-disabled");
  await choose("Năm học", "2025-2026");
  await choose("Học kỳ", "HK02");
  await waitFor(() => expect(mock.mock.calls.some(([url]) => String(url).includes("year_study=2025-2026&term_id=HK02"))).toBe(true));
  fireEvent.click(selected("Năm học").querySelector(".ant-select-clear")!);
  await waitFor(() => expect(selected("Học kỳ")).toHaveClass("ant-select-disabled"));
  expect(selected("Học kỳ")).not.toHaveTextContent("HK02");
  rerender(view("002"));expect(await screen.findByText("QD-002")).toBeInTheDocument();expect(screen.queryByText("QD-001")).not.toBeInTheDocument();
  expect(selected("Năm học")).not.toHaveTextContent("2025-2026");
});

it("filters by a signing date range instead of the type code", async () => {
  const mock = vi.fn(async (input: RequestInfo | URL) => response(page(String(input) ? [decision()] : [])));
  vi.stubGlobal("fetch", mock); mount();
  expect(await screen.findByRole("cell", { name: "340/QÐ-ÐHÐL_03042026" })).toBeInTheDocument();
  expect(screen.queryByLabelText("Mã loại quyết định")).not.toBeInTheDocument();
  for (const [placeholder, value] of [["Từ ngày", "01/09/2026"], ["Đến ngày", "28/09/2026"]] as const) {
    const input = screen.getByPlaceholderText(placeholder);
    fireEvent.mouseDown(input);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value } });
    fireEvent.keyDown(input, { key: "Enter" });
  }
  await waitFor(() => expect(mock.mock.calls.some(([url]) => String(url).includes("sign_from=2026-09-01&sign_to=2026-09-28"))).toBe(true));
  fireEvent.click(screen.getByRole("button", { name: "Xóa lọc" }));
  await waitFor(() => expect(screen.getByPlaceholderText("Từ ngày")).toHaveValue(""));
});

// Both ends count, so 01/09 to 30/09 is the widest range that can be picked.
it.each([["30/09/2026", "2026-09-30", true], ["01/10/2026", "2026-10-01", false]])("limits the signing date range to 30 days (to %s)", async (typed, sent, allowed) => {
  const mock = vi.fn(async (input: RequestInfo | URL) => response(page(String(input) ? [decision()] : [])));
  vi.stubGlobal("fetch", mock); mount();
  expect(await screen.findByRole("cell", { name: "340/QÐ-ÐHÐL_03042026" })).toBeInTheDocument();
  for (const [placeholder, value] of [["Từ ngày", "01/09/2026"], ["Đến ngày", typed]] as const) {
    const input = screen.getByPlaceholderText(placeholder);
    fireEvent.mouseDown(input);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value } });
    fireEvent.keyDown(input, { key: "Enter" });
  }
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(mock.mock.calls.some(([url]) => String(url).includes(`sign_from=2026-09-01&sign_to=${sent}`))).toBe(allowed);
});

it("previews, handles stale confirmation, confirms with a fresh token and invalidates the preview on file change", async () => {
  const result = { total: 1, create: 1, update: 0, unchanged: 0, errors: [], confirmed: false, preview_token: "first", needs_confirmation: false };
  let stale = true;
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/preview")) return response({ ...result, preview_token: stale ? "first" : "fresh" });
    if (url.includes("/confirm")) { if (stale) { stale = false; return response({ ...result, preview_token: "current", needs_confirmation: true }); } return response({ ...result, confirmed: true }); }
    return response(page([]));
  });
  vi.stubGlobal("fetch", mock);mount();fireEvent.click(screen.getByRole("button", { name: "Nhập dữ liệu" }));
  expect(screen.getByRole("button", { name: "Chọn file JSON" })).toBeInTheDocument();
  expect(screen.getByText("Chưa chọn file")).toBeInTheDocument();
  expect(screen.getByText("Định dạng .json · Tối đa 10 MiB")).toBeInTheDocument();
  const fileInput = screen.getByLabelText("File JSON quyết định");
  expect(fileInput).toHaveAttribute("hidden");
  const openFilePicker = vi.spyOn(fileInput, "click");
  fireEvent.click(screen.getByRole("button", { name: "Chọn file JSON" }));
  expect(openFilePicker).toHaveBeenCalledOnce();
  const file = new File([JSON.stringify([decision().source_data])], "decisions.json", { type: "application/json" });
  Object.defineProperty(file, "text", { value: async () => JSON.stringify([decision().source_data]) });
  fireEvent.change(screen.getByLabelText("File JSON quyết định"), { target: { files: [file] } });
  expect(await screen.findByRole("button", { name: "Đổi file JSON" })).toBeInTheDocument();
  expect(screen.getByText("decisions.json")).toBeInTheDocument();
  const preview = screen.getByRole("button", { name: "Xem trước" });
  expect(screen.getByRole("button", { name: "Xác nhận nhập" })).toBeDisabled();await waitFor(() => expect(preview).toBeEnabled());fireEvent.click(screen.getByRole("button", { name: "Xem trước" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Xác nhận nhập" })).toBeEnabled());fireEvent.click(screen.getByRole("button", { name: "Xác nhận nhập" }));
  expect(await screen.findByText("Dữ liệu đã thay đổi. Hãy xem trước lại trước khi xác nhận.")).toBeInTheDocument();expect(screen.getByRole("button", { name: "Xác nhận nhập" })).toBeDisabled();
  expect(mock.mock.calls.some(([url]) => String(url).includes("confirm?preview_token=first"))).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Xem trước" }));await waitFor(() => expect(screen.getByRole("button", { name: "Xác nhận nhập" })).toBeEnabled());fireEvent.click(screen.getByRole("button", { name: "Xác nhận nhập" }));
  expect(await screen.findByText("Đã nhập quyết định thành công.")).toBeInTheDocument();
  expect(mock.mock.calls.some(([url]) => String(url).includes("confirm?preview_token=fresh"))).toBe(true);
  fireEvent.change(screen.getByLabelText("File JSON quyết định"), { target: { files: [file] } });expect(screen.getByRole("button", { name: "Xác nhận nhập" })).toBeDisabled();expect(screen.queryByText("Đã nhập quyết định thành công.")).not.toBeInTheDocument();
});

it("keeps confirmation disabled on row errors and supports retry after a read failure", async () => {
  let failed = true;
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    if (String(input).includes("/imports/")) return response({ total: 1, create: 0, update: 0, unchanged: 0, errors: [{ row: 1, message: "MSSV chưa có hồ sơ" }], confirmed: false, preview_token: "", needs_confirmation: false });
    if (String(input).includes("/catalog/")) return catalog(String(input));
    if (failed) { failed = false; return response({ error: { code: "service_unavailable", message: "Thử lại sau", request_id: "test" } }, 503); }
    return response(page([]));
  }));mount();
  expect(await screen.findByText("Thử lại sau")).toBeInTheDocument();fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
  expect(await screen.findByText("Chưa có quyết định phù hợp.")).toBeInTheDocument();fireEvent.click(screen.getByRole("button", { name: "Nhập dữ liệu" }));
  const file = new File(["[{}]"], "invalid.json");Object.defineProperty(file, "text", { value: async () => "[{}]" });
  fireEvent.change(screen.getByLabelText("File JSON quyết định"), { target: { files: [file] } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Xem trước" })).toBeEnabled());fireEvent.click(screen.getByRole("button", { name: "Xem trước" }));
  expect(await screen.findByText("Dòng 1: MSSV chưa có hồ sơ")).toBeInTheDocument();expect(screen.getByRole("button", { name: "Xác nhận nhập" })).toBeDisabled();
});

it("shows warning tags and full-result statistics, and filters warnings separately from source type", async () => {
  const other = { ...decision("002", 2), is_academic_warning: false, decision_number: "OTHER", source_data: { ...decision().source_data, FullText: "Buộc thôi học(Cảnh báo học vụ nhiều học kỳ)", DecisionName: "Buộc thôi học" } };
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "http://localhost");
    const warning = url.searchParams.get("is_academic_warning");
    return response({
      items: warning === "false" ? [other] : [decision()],
      pagination: { page: Number(url.searchParams.get("page")), page_size: 20, total_count: warning === "false" ? 1 : 21 },
      summary: { academic_warning_count: warning === "false" ? 0 : 21, academic_warning_student_count: warning === "false" ? 0 : 12 },
    });
  });
  vi.stubGlobal("fetch", mock);mount();
  expect(await screen.findByText("Cảnh báo học vụ: 21 quyết định · 12 sinh viên")).toBeInTheDocument();
  expect(screen.getByText("Cảnh báo học vụ", { selector: ".ant-tag" })).toBeInTheDocument();
  expect(screen.getByText("21 kết quả")).toHaveClass("filter-bar-total");
  expect(screen.queryByText("21 quyết định")).not.toBeInTheDocument();
  fireEvent.click(screen.getByTitle("2"));
  await waitFor(() => expect(mock.mock.calls.some(([url]) => String(url).includes("page=2"))).toBe(true));
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Phân loại quyết định" }));
  fireEvent.click(await screen.findByText("Cảnh báo học vụ", { selector: ".ant-select-item-option-content" }));
  await waitFor(() => expect(mock.mock.calls.some(([url]) => String(url).includes("page=1") && String(url).includes("is_academic_warning=true"))).toBe(true));
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Phân loại quyết định" }));
  fireEvent.click(await screen.findByText("Khác", { selector: ".ant-select-item-option-content" }));
  expect(await screen.findByText("Cảnh báo học vụ: 0 quyết định · 0 sinh viên")).toBeInTheDocument();
  expect(screen.queryByText("Cảnh báo học vụ", { selector: ".ant-tag" })).not.toBeInTheDocument();
  expect(mock.mock.calls.some(([url]) => String(url).includes("is_academic_warning=false"))).toBe(true);
});

it("keeps the filters in the address, so coming back shows the same list", async () => {
  const mock = vi.fn(async (input: RequestInfo | URL) => String(input).includes("/catalog/") ? catalog(String(input)) : response(page([decision()])));
  vi.stubGlobal("fetch", mock);
  mount(undefined, null, "/quyet-dinh-sinh-vien?search=abc&year_study=2025-2026&term_id=HK02&sign_from=2026-09-01&sign_to=2026-09-28");
  await waitFor(() => expect(mock.mock.calls.some(([url]) => String(url).includes("search=abc&year_study=2025-2026&term_id=HK02") && String(url).includes("sign_from=2026-09-01&sign_to=2026-09-28"))).toBe(true));
  expect(screen.getByLabelText("Tìm quyết định")).toHaveValue("abc");
  expect(screen.getByPlaceholderText("Từ ngày")).toHaveValue("01/09/2026");
  fireEvent.click(screen.getByRole("button", { name: "Xóa lọc" }));
  await waitFor(() => expect(screen.getByLabelText("Địa chỉ")).toBeEmptyDOMElement());
  expect(screen.getByLabelText("Tìm quyết định")).toHaveValue("");
});
