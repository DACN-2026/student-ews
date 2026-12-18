import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SessionContext } from "../auth/session";
import { nonAdminSession } from "../auth/testSession";
import TuitionExemptionsPage from "./TuitionExemptionsPage";
import type { TuitionExemption } from "./api";

const decision = (studentId = "001", id = 1): TuitionExemption => ({
 id,student_id:studentId,name:"Nguyễn An",fee_object_id:8930,year_study:"2025-2026",term_id:"HK02",fee_object_dic_id:"TT",coefficient_basis_points:10000,decision_number:"282/QÐ-ÐHÐL_31032026",
 source_data:{ StudentID:studentId,FeeObjectID:8930,YearStudy:"2025-2026",TermID:"HK02",FeeObjectDicID:"TT",FeeObjectDicName:"Tàn tật",Coefficient:"100 %",DecisionNumber:"282/QÐ-ÐHÐL_31032026" },
 created_at:"2026-11-01T00:00:00Z",updated_at:"2026-11-01T00:00:00Z",imported_by:1,
});
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const page = (items: TuitionExemption[], total = items.length) => ({
  items, pagination: { page: 1, page_size: 20, total_count: total },
});
function mount(studentId?: string, session: typeof nonAdminSession | null = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const view = (id?: string) => <SessionContext.Provider value={session}><QueryClientProvider client={client}><ConfigProvider theme={{ token: { motion: false } }}><TuitionExemptionsPage key={id ?? "all"} studentId={id} /></ConfigProvider></QueryClientProvider></SessionContext.Provider>;
  return { ...render(view(studentId)), view };
}
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

const detailLabels = () => Array.from(document.querySelectorAll(".ant-descriptions-item-label"), (label) => label.textContent);

it("reads S8 source details and audited snapshots without inferring effectiveness", async () => {
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/history")) return response({ items: [{ id: 1, action: "import_create", admin_id: 1, occurred_at: "2026-11-01T00:00:00Z", before_data: null, after_data: decision() }], pagination: { page: 1, page_size: 20, total_count: 1 } });
    if (url === "/api/v1/tuition-exemptions/1") return response(decision());
    if (url.endsWith("/categories")) return response([{code:"TT",name:"Tàn tật"}]);
    return response(page([decision()]));
  });
  vi.stubGlobal("fetch", mock);mount();
  fireEvent.click(await screen.findByRole("button", { name: "Chi tiết" }));
  await screen.findByText("Mức miễn giảm", { selector: ".ant-descriptions-item-label" });
  // Plain labels only: no record ids or source-system wording.
  expect(detailLabels()).toEqual(["MSSV", "Họ tên", "Số quyết định", "Mã diện", "Tên diện", "Mức miễn giảm", "Năm học", "Học kỳ", "Nhập lần đầu", "Lần nhập thay đổi gần nhất", "Admin nhập gần nhất"]);
  expect(screen.getByText("100 %", {selector:"span"})).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  fireEvent.click(screen.getByRole("button", { name: "Lịch sử" }));
  expect(await screen.findByText("import_create")).toBeInTheDocument();
});

it("offers the change history to the administrator only", async () => {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => response(String(input).endsWith("/categories") ? [] : String(input) === "/api/v1/tuition-exemptions/1" ? { ...decision(), imported_by: undefined } : page([{ ...decision(), imported_by: undefined }]))));
  mount(undefined, nonAdminSession);
  const detail = await screen.findByRole("button", { name: "Chi tiết" });
  expect(screen.getByRole("columnheader", { name: "MSSV" })).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "Họ tên hiện tại" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Lịch sử" })).not.toBeInTheDocument();
  fireEvent.click(detail);
  await screen.findByText("Mức miễn giảm", { selector: ".ant-descriptions-item-label" });
  expect(detailLabels()).toEqual(["MSSV", "Họ tên", "Số quyết định", "Mã diện", "Tên diện", "Mức miễn giảm", "Năm học", "Học kỳ"]);
});

it("shows an unused choice filter as a hint, not as a picked value", async () => {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => response(String(input).endsWith("/categories") ? [] : page([decision()]))));
  mount();
  expect(await screen.findByText("Tất cả")).toHaveClass("ant-select-placeholder");
});

it("leaves the student's own number and name out of their record", async () => {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => response(String(input).endsWith("/categories") ? [] : page([decision()]))));
  mount("001");
  expect(await screen.findByRole("cell", { name: "282/QÐ-ÐHÐL_31032026" })).toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: "MSSV" })).not.toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: "Họ tên hiện tại" })).not.toBeInTheDocument();
  expect(screen.getByPlaceholderText("Số quyết định")).toBeInTheDocument();
});

it("sends filters and pagination and resets them when moving to another student", async () => {
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);if (url.endsWith("/categories")) return response([{code:"TT",name:"Tàn tật"}]);
    const id = url.includes("/002/") ? "002" : "001";
    return response(page([{ ...decision(id), decision_number: "QD-" + id }], 21));
  });
  vi.stubGlobal("fetch", mock);const { rerender, view } = mount("001");
  expect(await screen.findByText("QD-001")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Nhập dữ liệu" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByTitle("2"));
  await waitFor(() => expect(mock.mock.calls.some(([url]) => String(url).includes("page=2"))).toBe(true));
  fireEvent.change(screen.getByLabelText("Tìm miễn giảm học phí"), { target: { value: "SYS_" } });
  await waitFor(() => expect(mock.mock.calls.some(([url]) => String(url).includes("page=1&page_size=20&search=SYS_"))).toBe(true));
  fireEvent.change(screen.getByLabelText("Năm học"), { target: { value: "2025-2026" } });
  fireEvent.change(screen.getByLabelText("Học kỳ"), { target: { value: "HK02" } });
  await waitFor(() => expect(mock.mock.calls.some(([url]) => String(url).includes("year_study=2025-2026&term_id=HK02"))).toBe(true));
  fireEvent.change(screen.getByLabelText("Năm học"), { target: { value: "" } });
  expect(screen.getByLabelText("Học kỳ")).toHaveValue("");
  expect(screen.getByLabelText("Học kỳ")).toBeDisabled();
  rerender(view("002"));expect(await screen.findByText("QD-002")).toBeInTheDocument();expect(screen.queryByText("QD-001")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Năm học")).toHaveValue("");
});

it("previews, handles stale confirmation, confirms with a fresh token and invalidates the preview on file change", async () => {
  const result = { total: 1, create: 1, update: 0, unchanged: 0, errors: [], confirmed: false, preview_token: "first", needs_confirmation: false };
  let stale = true;
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/preview")) return response({ ...result, preview_token: stale ? "first" : "fresh" });
    if (url.includes("/confirm")) { if (stale) { stale = false; return response({ ...result, preview_token: "current", needs_confirmation: true }); } return response({ ...result, confirmed: true }); }
    if (url.endsWith("/categories")) return response([{code:"TT",name:"Tàn tật"}]);
    return response(page([]));
  });
  vi.stubGlobal("fetch", mock);mount();fireEvent.click(screen.getByRole("button", { name: "Nhập dữ liệu" }));
  expect(screen.getByRole("button", { name: "Chọn file JSON" })).toBeInTheDocument();
  expect(screen.getByText("Chưa chọn file")).toBeInTheDocument();
  expect(screen.getByText("Định dạng .json · Tối đa 10 MiB")).toBeInTheDocument();
  const fileInput = screen.getByLabelText("File JSON miễn giảm học phí");
  expect(fileInput).toHaveAttribute("hidden");
  const openFilePicker = vi.spyOn(fileInput, "click");
  fireEvent.click(screen.getByRole("button", { name: "Chọn file JSON" }));
  expect(openFilePicker).toHaveBeenCalledOnce();
  const file = new File([JSON.stringify([decision().source_data])], "decisions.json", { type: "application/json" });
  Object.defineProperty(file, "text", { value: async () => JSON.stringify([decision().source_data]) });
  fireEvent.change(screen.getByLabelText("File JSON miễn giảm học phí"), { target: { files: [file] } });
  expect(await screen.findByRole("button", { name: "Đổi file JSON" })).toBeInTheDocument();
  expect(screen.getByText("decisions.json")).toBeInTheDocument();
  const preview = screen.getByRole("button", { name: "Xem trước" });
  expect(screen.getByRole("button", { name: "Xác nhận nhập" })).toBeDisabled();await waitFor(() => expect(preview).toBeEnabled());fireEvent.click(screen.getByRole("button", { name: "Xem trước" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Xác nhận nhập" })).toBeEnabled());fireEvent.click(screen.getByRole("button", { name: "Xác nhận nhập" }));
  expect(await screen.findByText("Dữ liệu đã thay đổi. Hãy xem trước lại trước khi xác nhận.")).toBeInTheDocument();expect(screen.getByRole("button", { name: "Xác nhận nhập" })).toBeDisabled();
  expect(mock.mock.calls.some(([url]) => String(url).includes("confirm?preview_token=first"))).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Xem trước" }));await waitFor(() => expect(screen.getByRole("button", { name: "Xác nhận nhập" })).toBeEnabled());fireEvent.click(screen.getByRole("button", { name: "Xác nhận nhập" }));
  expect(await screen.findByText("Đã nhập miễn giảm học phí thành công.")).toBeInTheDocument();
  expect(mock.mock.calls.some(([url]) => String(url).includes("confirm?preview_token=fresh"))).toBe(true);
  fireEvent.change(screen.getByLabelText("File JSON miễn giảm học phí"), { target: { files: [file] } });expect(screen.getByRole("button", { name: "Xác nhận nhập" })).toBeDisabled();expect(screen.queryByText("Đã nhập miễn giảm học phí thành công.")).not.toBeInTheDocument();
});

it("keeps confirmation disabled on row errors and supports retry after a read failure", async () => {
  let failed = true;
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    if (String(input).includes("/imports/")) return response({ total: 1, create: 0, update: 0, unchanged: 0, errors: [{ row: 1, message: "MSSV chưa có hồ sơ" }], confirmed: false, preview_token: "", needs_confirmation: false });
    if (String(input).endsWith("/categories")) return response([]);
    if (failed) { failed = false; return response({ error: { code: "service_unavailable", message: "Thử lại sau", request_id: "test" } }, 503); }
    return response(page([]));
  }));mount();
  expect(await screen.findByText("Thử lại sau")).toBeInTheDocument();fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
  expect(await screen.findByText("Chưa có miễn giảm học phí phù hợp.")).toBeInTheDocument();fireEvent.click(screen.getByRole("button", { name: "Nhập dữ liệu" }));
  const file = new File(["[{}]"], "invalid.json");Object.defineProperty(file, "text", { value: async () => "[{}]" });
  fireEvent.change(screen.getByLabelText("File JSON miễn giảm học phí"), { target: { files: [file] } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Xem trước" })).toBeEnabled());fireEvent.click(screen.getByRole("button", { name: "Xem trước" }));
  expect(await screen.findByText("Dòng 1: MSSV chưa có hồ sơ")).toBeInTheDocument();expect(screen.getByRole("button", { name: "Xác nhận nhập" })).toBeDisabled();
});


it("filters by source category without aggregating multiple awards in a term", async () => {
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/categories")) return response([{ code:"TT", name:"Tàn tật" }, { code:"OTHER", name:"Diện khác" }]);
    return response(page([decision(), {...decision("001",2),fee_object_id:999,fee_object_dic_id:"OTHER",source_data:{...decision().source_data,FeeObjectID:999,FeeObjectDicID:"OTHER",FeeObjectDicName:"Diện khác",Coefficient:"70 %"}}]));
  });
  vi.stubGlobal("fetch",mock);mount();
  expect(await screen.findByText("70 %")).toBeInTheDocument();
  expect(screen.getByText("100 %")).toBeInTheDocument();
  fireEvent.mouseDown(screen.getByRole("combobox",{name:"Diện miễn giảm"}));
  fireEvent.click(await screen.findByText("OTHER · Diện khác",{selector:".ant-select-item-option-content"}));
  await waitFor(()=>expect(mock.mock.calls.some(([url])=>String(url).includes("fee_object_dic_id=OTHER"))).toBe(true));
});
