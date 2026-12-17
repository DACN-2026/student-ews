import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ConfigProvider } from "antd";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import CriteriaSetsPage from "./CriteriaSetsPage";
import CriteriaSetDetailPage from "./CriteriaSetDetailPage";
import { conductKind } from "./kind";
import { getAdminPage } from "../../app/navigation";

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const margins = [20, 10, 5];
const types = [
  { criterion_type: "TERM_CONDUCT_SCORE", name: "Điểm học kỳ", description: "Điểm của học kỳ.", default_params: { min: 50, level_margins: margins } },
  { criterion_type: "CUMULATIVE_CONDUCT_SCORE", name: "Điểm toàn khóa", description: "Trung bình từ đầu khóa.", default_params: { min: 50, level_margins: margins, round: false, average_of: "YEARS" } },
  { criterion_type: "CONSECUTIVE_WEAK_CONDUCT", name: "Yếu, kém liên tiếp", description: "Số học kỳ liên tiếp.", default_params: { min: 50 } },
];
const criteria = types.map((type, i) => ({ criterion_type: type.criterion_type, params: type.default_params, is_enabled: type.criterion_type !== "CONSECUTIVE_WEAK_CONDUCT", sort_order: i + 1 }));
const conductSet = { id: 2, code: "TT-40-2026", name: "Theo Thông tư 40", description: "", is_default: true, criteria, created_at: "2026-12-17T00:00:00Z", updated_at: "2026-12-17T00:00:00Z" };
const academicSet = { ...conductSet, id: 1, code: "QC-08-2021", name: "Theo quy chế", criteria: [] };

type Call = { method: string; url: string; body?: unknown };

function stubApi() {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined;
    calls.push({ method, url, body });
    if (url.endsWith("/criteria-types")) return reply(url.includes("/conduct-warnings/") ? types : []);
    if (method === "POST") return reply({ ...conductSet, id: 9, ...body, is_default: false, criteria: (body!.criteria as object[]).map((c, i) => ({ ...c, sort_order: i + 1 })) });
    if (method === "PUT") return reply(conductSet);
    if (url.endsWith("/criteria-sets")) return reply(url.includes("/conduct-warnings/") ? [conductSet] : [academicSet]);
    return reply({ error: { message: "not found" } }, 404);
  }));
  return calls;
}

function Location() {
  const { pathname, search } = useLocation();
  return <p data-testid="location">{pathname + search}</p>;
}

function mount(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><ConfigProvider theme={{ token: { motion: false } }}><MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/bo-tieu-chi-canh-bao" element={<CriteriaSetsPage />} />
      <Route path="/bo-tieu-chi-canh-bao/ren-luyen/:setId" element={<CriteriaSetDetailPage kind={conductKind} />} />
    </Routes>
    <Location />
  </MemoryRouter></ConfigProvider></QueryClientProvider>);
}
const location = () => screen.getByTestId("location").textContent;
const written = (calls: Call[]) => calls.filter((call) => call.method !== "GET");

it("lists the academic sets first and the conduct sets in their own tab", async () => {
  const calls = stubApi();
  mount("/bo-tieu-chi-canh-bao");
  expect(await screen.findByText("QC-08-2021")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Về danh sách cảnh báo" })).toHaveAttribute("href", "/canh-bao-hoc-tap");
  // As on the other pages, the tabs sit in the card above what they switch.
  expect(screen.getByRole("tab", { name: "Rèn luyện" }).closest(".ant-card")).toContainElement(screen.getByText("QC-08-2021"));
  expect(calls.some((call) => call.url.includes("/conduct-warnings/"))).toBe(false);
  fireEvent.click(screen.getByRole("tab", { name: "Rèn luyện" }));
  expect(await screen.findByRole("link", { name: "TT-40-2026" })).toHaveAttribute("href", "/bo-tieu-chi-canh-bao/ren-luyen/2");
  expect(location()).toBe("/bo-tieu-chi-canh-bao?tab=ren-luyen");
  expect(screen.getByText("Điểm toàn khóa")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Về danh sách cảnh báo" })).toHaveAttribute("href", "/canh-bao-ren-luyen");
  expect(screen.queryByText("QC-08-2021")).not.toBeInTheDocument();
});

it("shows a conduct set's rules and switches a criterion on", async () => {
  const calls = stubApi();
  mount("/bo-tieu-chi-canh-bao/ren-luyen/2");
  expect(await screen.findByText("Điểm học kỳ dưới 50")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Danh sách bộ tiêu chí/ })).toHaveAttribute("href", "/bo-tieu-chi-canh-bao?tab=ren-luyen");
  expect(screen.getAllByText("Loại yếu").length).toBeGreaterThan(0);
  expect(screen.queryByText("Vi phạm")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("switch", { name: "Bật Yếu, kém liên tiếp" }));
  await waitFor(() => expect(written(calls)).toHaveLength(1));
  expect(written(calls)[0]).toMatchObject({ method: "PUT", url: "/api/v1/conduct-warnings/criteria-sets/2" });
  expect((written(calls)[0]!.body as { criteria: object[] }).criteria[2]).toEqual({ criterion_type: "CONSECUTIVE_WEAK_CONDUCT", params: { min: 50 }, is_enabled: true });
});

it("edits the threshold, the rounding and the averaging of the whole course", async () => {
  const calls = stubApi();
  mount("/bo-tieu-chi-canh-bao/ren-luyen/2");
  await screen.findByText("Điểm học kỳ dưới 50");
  fireEvent.click(screen.getByRole("button", { name: "Cấu hình Điểm toàn khóa" }));
  const drawer = await screen.findByRole("dialog");
  expect(within(drawer).getByText("Ngưỡng quy chế (mức Loại yếu)")).toBeInTheDocument();
  fireEvent.change(within(drawer).getByLabelText("Ngưỡng yếu, kém dưới"), { target: { value: "55" } });
  fireEvent.click(within(drawer).getByRole("switch", { name: "Làm tròn đến số nguyên" }));
  expect(within(drawer).getByText("Trung bình các năm học")).toBeInTheDocument();
  fireEvent.mouseDown(within(drawer).getByRole("combobox", { name: "Tính toàn khóa theo" }));
  fireEvent.click(await screen.findByTitle("Trung bình các học kỳ"));
  fireEvent.focus(within(drawer).getByRole("button", { name: "Giải thích" }));
  expect(await screen.findByText("Điểm dưới ngưỡng + biên thì vào mức đó.")).toBeInTheDocument();
  fireEvent.change(within(drawer).getByLabelText("Điểm toàn khóa mức 3"), { target: { value: "3" } });
  expect(within(drawer).getByText("dưới ngưỡng + 3")).toBeInTheDocument();
  fireEvent.click(within(drawer).getByRole("button", { name: "Lưu tiêu chí" }));
  await waitFor(() => expect(written(calls)).toHaveLength(1));
  expect((written(calls)[0]!.body as { criteria: object[] }).criteria[1]).toEqual({
    criterion_type: "CUMULATIVE_CONDUCT_SCORE", params: { min: 55, level_margins: [20, 10, 3], round: true, average_of: "TERMS" }, is_enabled: true,
  });
});

it("states the fixed levels of consecutive weak terms", async () => {
  stubApi();
  mount("/bo-tieu-chi-canh-bao/ren-luyen/2");
  await screen.findByText("Điểm học kỳ dưới 50");
  fireEvent.click(screen.getByRole("button", { name: "Cấu hình Yếu, kém liên tiếp" }));
  const drawer = await screen.findByRole("dialog");
  // The server takes no threshold of 0.
  expect(within(drawer).getByLabelText("Ngưỡng yếu, kém dưới")).toHaveAttribute("aria-valuemin", "1");
  // Its one level is previewed: Loại yếu from two terms in a row.
  expect(within(drawer).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Loại yếuTừ 2 học kỳ chính liên tiếp dưới 50"]);
  expect(within(drawer).getByText("Chỉ có mức An toàn hoặc Loại yếu.")).toBeInTheDocument();
  expect(within(drawer).queryByRole("button", { name: "Giải thích" })).not.toBeInTheDocument();
});

it("creates a conduct set with the consecutive criterion off and opens it", async () => {
  const calls = stubApi();
  mount("/bo-tieu-chi-canh-bao?tab=ren-luyen");
  await screen.findByRole("link", { name: "TT-40-2026" });
  fireEvent.click(screen.getByRole("button", { name: "Thêm bộ tiêu chí" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Bộ mới dùng mốc của Thông tư 40; tiêu chí liên tiếp (Quyết định 99) bật riêng nếu cần.")).toBeInTheDocument();
  fireEvent.change(within(dialog).getByLabelText("Mã bộ"), { target: { value: "THU" } });
  fireEvent.change(within(dialog).getByLabelText("Tên bộ"), { target: { value: "Bộ thử" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Tạo bộ tiêu chí" }));
  await waitFor(() => expect(location()).toBe("/bo-tieu-chi-canh-bao/ren-luyen/9"));
  expect(written(calls)[0]).toMatchObject({ method: "POST", url: "/api/v1/conduct-warnings/criteria-sets" });
  expect((written(calls)[0]!.body as { criteria: { is_enabled: boolean }[] }).criteria.map((c) => c.is_enabled)).toEqual([true, true, false]);
});

it("names the page of a conduct set", () => {
  expect(getAdminPage("/bo-tieu-chi-canh-bao/ren-luyen/2")).toMatchObject({ key: "/bo-tieu-chi-canh-bao", title: "Chi tiết bộ tiêu chí" });
});
