import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAdminPage } from "../../app/navigation";
import { SessionContext } from "../auth/session";
import { nonAdminSession } from "../auth/testSession";
import type { AdminSession } from "../../shared/api/client";
import ConductWarningsPage from "./ConductWarningsPage";
import { conductKind, WarningKindContext } from "./kind";
import LevelTag from "./LevelTag";
import StudentWarningHistory from "./StudentWarningHistory";

const evidence = (criterion_type: string, level: number, value: number, detail: string) =>
  ({ criterion_type, status: level === 4 ? "VIOLATED" : "MET", level, score: level * 0.2 + 0.05, value, threshold: 50, detail });
const term = {
  id: 41, academic_term_id: 20, academic_year_id: 10, year_study: "2025-2026", term_code: "HK01", class_code: "CTK48A",
  level: 4, score: 0.85, at_risk_count: 1, has_official_warning: false, review_status: "PENDING", review_note: "", reviewed_at: null,
  updated_at: "2026-12-17T08:00:00Z", run_id: 3, run_created_at: "2026-12-17T08:00:00Z", criteria_set_code: "QD-99-2016", scores_finalized: true,
  term_gpa_4: null, cumulative_gpa_4: null, cumulative_passed_credits: null, year_level: null,
  evidence: [
    evidence("TERM_CONDUCT_SCORE", 4, 45, "Điểm rèn luyện học kỳ 45, loại yếu khi dưới 50."),
    evidence("YEAR_CONDUCT_SCORE", 2, 58, "Điểm rèn luyện năm học 2025-2026 là 58."),
    evidence("CUMULATIVE_CONDUCT_SCORE", 0, 72, "Điểm rèn luyện toàn khóa 72."),
  ],
};

const run = {
  id: 3, academic_year_id: 10, academic_term_id: 20, year_code: "2025-2026", term_code: "HK01", criteria_set_id: 2, criteria_set_code: "QD-99-2016", criteria_set_name: "Theo Quyết định 99",
  criteria_snapshot: { criteria: [] }, cohort_ids: [], student_class_ids: [], cohort_codes: [], class_codes: [], student_count: 38, scores_finalized: true, level_counts: [30, 5, 1, 1, 1], copy_source: null, created_at: "2026-12-17T08:00:00Z",
};
const result = {
  id: 3, student_id: "900001", student_name: "Sinh Viên Mẫu", class_code: "CTK48A", level: 4, score: 0.85, at_risk_count: 1, evidence: term.evidence,
  has_official_warning: false, review_status: "PENDING", review_note: "", reviewed_at: null, run_id: 3, scores_finalized: true, updated_at: "2026-12-17T08:00:00Z",
};

const criterion = (criterion_type: string, params: object) => ({ criterion_type, params, is_enabled: true, sort_order: 1 });
const set = (id: number, code: string, name: string, is_default: boolean) => ({
  id, code, name, description: "", is_default, criteria: [criterion("TERM_CONDUCT_SCORE", { min: 50, level_margins: [20, 10, 5] })],
  created_at: "2026-12-17T00:00:00Z", updated_at: "2026-12-17T00:00:00Z",
});
const sets = [set(1, "TT-40-2026", "Theo Thông tư 40", true), set(2, "QD-99-2016", "Theo Quyết định 99", false)];
sets[1]!.criteria.push({ ...criterion("CONSECUTIVE_WEAK_CONDUCT", { min: 50 }), sort_order: 2 });
const complete = { student_count: 38, scored_students: 38, excluded_students: 3 };

function stubApi({ runs = [run], preview = complete, currentCode = "HK01" }: { runs?: object[]; preview?: typeof complete; currentCode?: string } = {}) {
  const calls: { method: string; url: string; body?: unknown }[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const path = new URL(url, "http://localhost").pathname;
    const reply = (body: unknown) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
    const catalog = (items: unknown[]) => reply({ items, pagination: { page: 1, page_size: 100, total_count: items.length } });
    if (method === "PATCH") return reply({ id: 3, review_status: "CONFIRMED", review_note: "", reviewed_at: "2026-12-17T09:00:00Z" });
    if (path.endsWith("/academic-terms/current")) return reply({ item: { id: 20, academic_year_id: 10, code: currentCode } });
    if (path.endsWith("/academic-years")) return catalog([{ id: 10, code: "2025-2026" }, { id: 11, code: "2026-2027" }]);
    if (path.endsWith("/academic-terms")) return catalog([{ id: 20, academic_year_id: 10, code: "HK01" }, { id: 21, academic_year_id: 10, code: "HK03" }, { id: 30, academic_year_id: 11, code: "HK01" }]);
    if (path.endsWith("/student-classes")) return catalog([{ id: 5, code: "CTK48A", cohort_id: 1 }]);
    if (path.endsWith("/cohorts")) return catalog([{ id: 1, code: "K48" }]);
    if (path.endsWith("/criteria-sets")) return reply(sets);
    if (path.endsWith("/run-preview")) return reply(preview);
    if (path.endsWith("/runs")) return reply(method === "POST" ? run : runs);
    if (path.endsWith("/assessments")) return reply({ items: runs.length ? [result] : [], level_counts: [30, 5, 1, 1, runs.length ? 1 : 0], unleveled: 0, pagination: { page: 1, page_size: 20, total_count: runs.length ? 38 : 0 } });
    return reply({ terms: [term], observations: [] });
  });
  return calls;
}

function Arrival() {
  const location = useLocation();
  return <output data-testid="arrival">{JSON.stringify([location.pathname + location.search, location.state])}</output>;
}
function mountPage(path = "/canh-bao-ren-luyen", session: AdminSession | null = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<SessionContext.Provider value={session}><QueryClientProvider client={client}><ConfigProvider theme={{ token: { motion: false } }}><MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/canh-bao-ren-luyen" element={<ConductWarningsPage />} />
    <Route path="/sinh-vien/:studentId/:tab?" element={<Arrival />} />
  </Routes></MemoryRouter></ConfigProvider></QueryClientProvider></SessionContext.Provider>);
}
async function openRunDialog() {
  await screen.findByText("Sinh Viên Mẫu");
  fireEvent.click(screen.getByRole("button", { name: "Chạy đánh giá" }));
  return screen.findByRole("dialog");
}
// The page's own selects show a chosen value with the same title, so only the dropdown is clicked.
async function choose(dialog: HTMLElement, combobox: string, option: string) {
  fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: combobox }));
  const item = await waitFor(() => {
    const found = document.querySelector<HTMLElement>(`.ant-select-item-option[title="${option}"]`);
    expect(found).not.toBeNull();
    return found!;
  });
  fireEvent.click(item);
}
const posts = (calls: { method: string; url: string; body?: unknown }[]) => calls.filter((call) => call.method === "POST");
const assessmentCalls = (calls: { url: string }[]) => calls.filter((call) => call.url.includes("/assessments?"));

function mountHistory() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><ConfigProvider theme={{ token: { motion: false } }}><MemoryRouter>
    <WarningKindContext.Provider value={conductKind}><StudentWarningHistory studentId="900001" studentName="Sinh Viên Mẫu" /></WarningKindContext.Provider>
  </MemoryRouter></ConfigProvider></QueryClientProvider>);
}
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

it("names level 4 by the kind of warning", () => {
  render(<><LevelTag level={4} /><WarningKindContext.Provider value={conductKind}><LevelTag level={4} /></WarningKindContext.Provider></>);
  expect(screen.getByText("Vi phạm")).toBeInTheDocument();
  expect(screen.getByText("Loại yếu")).toBeInTheDocument();
});

it("shows a student's conduct results without the academic-only parts", async () => {
  const calls = stubApi();
  mountHistory();
  expect(await screen.findByText("Chi tiết theo học kỳ")).toBeInTheDocument();
  expect(calls[0]!.url).toBe("/api/v1/students/900001/conduct-warnings");
  expect(screen.getByText("1 kỳ mức Loại yếu")).toBeInTheDocument();
  expect(screen.getByText("Điểm học kỳ: Loại yếu")).toBeInTheDocument();
  expect(screen.getByText("Điểm năm học: Chú ý")).toBeInTheDocument();
  expect(screen.getByText("Yếu, kém liên tiếp")).toBeInTheDocument();
  for (const absent of ["QĐ cảnh báo của Trường", "QĐ của Trường", "Nhận xét", "Có quyết định cảnh báo của Trường", "TB học kỳ"]) {
    expect(screen.queryByText(absent)).not.toBeInTheDocument();
  }
  fireEvent.click(screen.getByText("Giá trị thực tế so với ngưỡng quy chế"));
  for (const title of ["Điểm học kỳ so với ngưỡng", "Điểm năm học so với ngưỡng", "Điểm toàn khóa so với ngưỡng"]) {
    expect(await screen.findByText(title)).toBeInTheDocument();
  }
});

it("reviews a conduct result through the conduct API", async () => {
  const calls = stubApi();
  mountHistory();
  fireEvent.click((await screen.findByText("Điểm học kỳ: Loại yếu")).closest("tr")!);
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Điểm rèn luyện học kỳ 45, loại yếu khi dưới 50.")).toBeInTheDocument();
  expect(within(dialog).queryByText("QĐ cảnh báo học vụ cho kỳ này")).not.toBeInTheDocument();
  expect(within(dialog).queryByText("Lấy từ")).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByText("Bỏ qua"));
  fireEvent.click(within(dialog).getByRole("button", { name: "Lưu xem xét" }));
  await waitFor(() => expect(calls.map(({ method, url }) => ({ method, url }))).toContainEqual({ method: "PATCH", url: "/api/v1/conduct-warnings/assessments/41" }));
  // The history is read again after the review.
  await waitFor(() => expect(calls.filter((call) => call.method === "GET").length).toBe(2));
});

it("opens the conduct results of the current term, without the decision column", async () => {
  const calls = stubApi();
  mountPage();
  expect(await screen.findByText("Sinh Viên Mẫu")).toBeInTheDocument();
  expect(screen.getByText(/Lần chạy gần nhất lúc .*, bộ QD-99-2016, Tất cả sinh viên, 38 sinh viên/)).toBeInTheDocument();
  expect(screen.getByText("Điểm học kỳ: Loại yếu")).toBeInTheDocument();
  expect(screen.getByText("Loại yếu (1)")).toBeInTheDocument();
  expect(screen.getByText("Tất cả (38)")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Bộ tiêu chí" })).toHaveAttribute("href", "/bo-tieu-chi-canh-bao?tab=ren-luyen");
  expect(screen.queryByText("QĐ cảnh báo")).not.toBeInTheDocument();
  expect(calls.some((call) => call.url.includes("academic-warnings") || call.url.includes("finalization"))).toBe(false);
  expect(assessmentCalls(calls)[0]!.url).toContain("/api/v1/conduct-warnings/assessments?academic_term_id=20&");
  expect(getAdminPage("/canh-bao-ren-luyen")).toEqual({ key: "/canh-bao-ren-luyen", title: "Cảnh báo rèn luyện", group: "Theo dõi & báo cáo" });
});

it("filters by level and by one conduct criterion, and clears them", async () => {
  const calls = stubApi();
  mountPage();
  fireEvent.click(await screen.findByText("Loại yếu (1)"));
  await waitFor(() => expect(assessmentCalls(calls).at(-1)!.url).toContain("level=4"));
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Tiêu chí" }));
  fireEvent.click(await screen.findByTitle("Điểm năm học: Nguy cơ"));
  await waitFor(() => expect(assessmentCalls(calls).at(-1)!.url).toContain("criterion=YEAR_CONDUCT_SCORE%3A3"));
  fireEvent.click(screen.getByRole("button", { name: "Xóa lọc" }));
  await waitFor(() => expect(assessmentCalls(calls).at(-1)!.url).toContain("level=&review_status=&criterion=&"));
});

it("offers only the levels the consecutive criterion can give", async () => {
  stubApi();
  mountPage();
  await screen.findByText("Sinh Viên Mẫu");
  const box = screen.getByRole("combobox", { name: "Tiêu chí" });
  fireEvent.mouseDown(box);
  fireEvent.change(box, { target: { value: "liên tiếp" } });
  expect(await screen.findByTitle("Yếu, kém liên tiếp: Nguy cơ")).toBeInTheDocument();
  expect(screen.getByTitle("Yếu, kém liên tiếp: Loại yếu")).toBeInTheDocument();
  expect(screen.queryByTitle("Yếu, kém liên tiếp: Chú ý")).not.toBeInTheDocument();
  expect(screen.queryByTitle("Yếu, kém liên tiếp: Theo dõi")).not.toBeInTheDocument();
});

it("offers no summer term, on the page or in the run dialog", async () => {
  stubApi();
  mountPage();
  await screen.findByText("Sinh Viên Mẫu");
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Học kỳ" }));
  await waitFor(() => expect(document.querySelector('.ant-select-item-option[title="HK01"]')).not.toBeNull());
  expect(document.querySelector('.ant-select-item-option[title="HK03"]')).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Chạy đánh giá" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.mouseDown(within(dialog).getByRole("combobox", { name: "Học kỳ đánh giá" }));
  await waitFor(() => expect(document.querySelector('.ant-select-item-option[title="HK01"]')).not.toBeNull());
  expect(document.querySelector('.ant-select-item-option[title="HK03"]')).toBeNull();
});

it("opens without a term when the current one is the summer term", async () => {
  const calls = stubApi({ currentCode: "HK03" });
  mountPage();
  expect(await screen.findByText("Chọn năm học và học kỳ để xem hoặc chạy đánh giá.")).toBeInTheDocument();
  await waitFor(() => expect(screen.getAllByTitle("2025-2026").length).toBeGreaterThan(0));
  expect(assessmentCalls(calls)).toEqual([]);
});

it("shows the only level below Loại yếu of consecutive weak terms in the run dialog", async () => {
  stubApi();
  mountPage();
  const dialog = await openRunDialog();
  expect(await within(dialog).findByText("— · — · 1 học kỳ dưới 50")).toBeInTheDocument();
});

it("says when the term has not been evaluated", async () => {
  stubApi({ runs: [] });
  mountPage();
  expect(await screen.findByText("Học kỳ này chưa được đánh giá. Bấm “Chạy đánh giá” để xếp mức cho sinh viên.")).toBeInTheDocument();
});

it("records a review from the list with its note", async () => {
  const calls = stubApi();
  mountPage();
  fireEvent.click(await screen.findByText("Sinh Viên Mẫu"));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByText("Xác nhận"));
  fireEvent.change(within(dialog).getByLabelText("Ghi chú xem xét"), { target: { value: "Đã nhắc" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Lưu xem xét" }));
  await waitFor(() => expect(calls).toContainEqual({ method: "PATCH", url: "/api/v1/conduct-warnings/assessments/3", body: { review_status: "CONFIRMED", review_note: "Đã nhắc" } }));
});

it("opens the student with the way back to this filtered list", async () => {
  stubApi();
  mountPage("/canh-bao-ren-luyen?year=10&term=20&level=4");
  fireEvent.click(await screen.findByRole("link", { name: "900001" }));
  const [path, state] = JSON.parse((await screen.findByTestId("arrival")).textContent!) as [string, { back: { to: string } }];
  expect(path).toBe("/sinh-vien/900001/canh-bao?loai=ren-luyen");
  expect(state.back).toEqual({ to: "/canh-bao-ren-luyen?year=10&term=20&level=4", label: "Danh sách cảnh báo" });
});

it("preselects the set that applies to a term up to 2025-2026 and runs it", async () => {
  const calls = stubApi();
  mountPage();
  const dialog = await openRunDialog();
  expect(within(dialog).getByText("Chạy đánh giá cảnh báo rèn luyện")).toBeInTheDocument();
  expect(await within(dialog).findByText("QD-99-2016 — Theo Quyết định 99")).toBeInTheDocument();
  for (const label of ["Sinh viên sẽ được đánh giá", "Đã có điểm rèn luyện", "Không xét (nghỉ, thôi học)", "Loại yếu khi", "Điểm học kỳ dưới 50"]) {
    expect(await within(dialog).findByText(label)).toBeInTheDocument();
  }
  expect(within(dialog).getByText("Học kỳ đã có điểm rèn luyện cho mọi sinh viên được đánh giá.")).toBeInTheDocument();
  expect(within(dialog).queryByText(/không phải quy định áp dụng/)).not.toBeInTheDocument();
  expect(within(dialog).queryByText("Chép tiêu chí từ kỳ đã chốt")).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Chạy đánh giá" }));
  await waitFor(() => expect(posts(calls)).toEqual([{ method: "POST", url: "/api/v1/conduct-warnings/runs", body: { academic_term_id: 20, criteria_set_id: 2, cohort_ids: [], student_class_ids: [] } }]));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

it("preselects the default set from 2026-2027 and warns about the other rule", async () => {
  const calls = stubApi();
  mountPage();
  const dialog = await openRunDialog();
  await within(dialog).findByText("QD-99-2016 — Theo Quyết định 99");
  await choose(dialog, "Năm học đánh giá", "2026-2027");
  await choose(dialog, "Học kỳ đánh giá", "HK01");
  expect(await within(dialog).findByText("TT-40-2026 — Theo Thông tư 40 (mặc định)")).toBeInTheDocument();
  await choose(dialog, "Bộ tiêu chí", "QD-99-2016 — Theo Quyết định 99");
  expect(await within(dialog).findByText("Bộ tiêu chí này không phải quy định áp dụng cho học kỳ đã chọn.")).toBeInTheDocument();
  await choose(dialog, "Bộ tiêu chí", "TT-40-2026 — Theo Thông tư 40 (mặc định)");
  await waitFor(() => expect(within(dialog).queryByText(/không phải quy định áp dụng/)).not.toBeInTheDocument());
  await waitFor(() => expect(within(dialog).getByRole("button", { name: "Chạy đánh giá" })).toBeEnabled());
  fireEvent.click(within(dialog).getByRole("button", { name: "Chạy đánh giá" }));
  await waitFor(() => expect(posts(calls).at(-1)!.body).toMatchObject({ academic_term_id: 30, criteria_set_id: 1 }));
});

it("does not run a term without conduct scores", async () => {
  stubApi({ preview: { student_count: 38, scored_students: 0, excluded_students: 0 } });
  mountPage();
  const dialog = await openRunDialog();
  expect(await within(dialog).findByText("Kỳ chưa có điểm rèn luyện. Nhập điểm ở trang Điểm rèn luyện rồi chạy lại.")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Chạy đánh giá" })).toBeDisabled();
});

it("says how many students have no score yet", async () => {
  stubApi({ preview: { student_count: 38, scored_students: 36, excluded_students: 0 } });
  mountPage();
  const dialog = await openRunDialog();
  expect(await within(dialog).findByText("2 sinh viên chưa có điểm kỳ này, sẽ ghi “Chưa đủ dữ liệu”.")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Chạy đánh giá" })).toBeEnabled();
});

it("offers no run without the permission to run", async () => {
  stubApi();
  mountPage("/canh-bao-ren-luyen", nonAdminSession);
  expect(await screen.findByText("Sinh Viên Mẫu")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Chạy đánh giá" })).not.toBeInTheDocument();
});
