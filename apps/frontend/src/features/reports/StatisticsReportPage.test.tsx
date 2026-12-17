import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import StatisticsReportPage from "./StatisticsReportPage";
import { SessionContext } from "../auth/session";
import { nonAdminSession } from "../auth/testSession";
import type { AdminSession } from "../../shared/api/client";

const bucket = (metric: string, label: string, students: number) => ({ key: metric.split(":")[1] ?? metric, label, metric, students });
const report = {
  academic_term_id: 11, year_study: "2025-2026", term_code: "HK02", cohort_id: 0, cohort_code: "", student_class_id: 0, class_code: "",
  specialization_id: 0, specialization_code: "", program_code: "", generated_at: "2026-11-07T02:00:00Z", scores_finalized: true, latest_finalized_term: null,
  sources: { students: "2026-11-01T08:00:00Z", course_registrations: "2026-11-06T02:47:31Z", term_results: null, conduct_scores: "2026-11-01T13:01:19Z", student_decisions: null, warning_run: null },
  enrollment: {
    total: bucket("enrollment:all", "Tổng sinh viên", 3), active: bucket("enrollment:active", "Đang học", 2), inactive: bucket("enrollment:inactive", "Không còn học", 1),
    statuses: [bucket("status:Còn học", "Còn học", 3)], specializations: [bucket("specialization:PM", "Kỹ thuật phần mềm", 2), bucket("specialization:NONE", "Chưa phân chuyên ngành", 0)],
  },
  academic: { with_result: 1, average_term_gpa_4: 3.32, average_cumulative_gpa_4: 3.02, classifications: [bucket("classification:Giỏi", "Giỏi", 1), bucket("classification:NONE", "Chưa có kết quả", 1)], term_gpa_bands: [], cumulative_gpa_bands: [], credit_bands: [] },
  conduct: { with_score: 1, average_score: 72, ranks: [bucket("conduct:FAIR", "Khá", 1), bucket("conduct:NONE", "Chưa có điểm", 1)] },
  registration: {
    registered_credits: 18, passed_credits: 12, unfinished_credits: 3,
    statuses: [bucket("registration:NOT_REGISTERED", "Chưa có đăng ký", 1), bucket("registration:UNFINISHED", "Có học phần chưa đạt", 1)],
    top_unfinished: [{ course_code: "20CT3103", course_name: "Mạng máy tính", metric: "course:20CT3103", students: 1, failed: 1, absent: 0, no_result: 0 }],
  },
  warning: { run: null, levels: [], reviews: [], official_warnings: bucket("official_warning", "Có quyết định cảnh báo học vụ", 0), criteria: [], decisions: [] },
  data_issues: [bucket("issue:NO_CONDUCT_SCORE", "Có đăng ký, chưa có điểm rèn luyện", 1)],
  by_class: [{ student_class_id: 30, class_code: "CTK46A", total: 3, active: 2, with_result: 1, average_term_gpa_4: 3.32, average_conduct_score: 72, not_registered: 1, unfinished: 1, violation: 5, at_risk: 7 }],
};
const student = {
  student_id: "9990007", name: "Rớt Môn", class_code: "CTK46A", specialization_code: "PM", active: true, status: "Còn học", classification: "Giỏi",
  term_gpa_4: 3.32, cumulative_gpa_4: 3.02, conduct_score: 72, registered_credits: 18, unfinished_credits: 3, warning_level: null, detail: "Không đạt", warning_criteria: [],
};
const curriculum = {
  academic_term_id: 13, year_study: "2026-2027", term_code: "HK01", cohort_id: 1, cohort_code: "DHCQ2022", student_class_id: 0, class_code: "",
  specialization_id: 0, specialization_code: "", generated_at: "2026-11-07T02:00:00Z",
  frameworks: [{ code: "CDIO-CNTT-2020", name: "Khung CDIO CNTT 2020", students: 4 }, { code: "CDIO-CNTT-2025", name: "Khung CDIO CNTT 2025", students: 1 }],
  framework_code: "CDIO-CNTT-2020", framework_name: "Khung CDIO CNTT 2020", graduation_credits: 150,
  active: 104, statuses: [bucket("progress:IN_PROGRESS", "Đang thực hiện", 4), bucket("progress:NO_DATA", "Chưa có dữ liệu", 100)],
  evaluated: 4, tracks: [bucket("track:SOFTWARE_ENGINEERING", "Kỹ thuật phần mềm", 3), bucket("track:NETWORK", "Mạng máy tính", 1)],
  average_counted_credits: 126.75, credit_bands: [bucket("credits:90", "90–<120 TC", 1), bucket("credits:120", "120–<150 TC", 3)],
  scopes: [bucket("scope:TRACK", "Phần chung + chuyên ngành", 4)],
  blocks: [{ code: "A1", parent: "A", name: "Lý luận chính trị", required_credits: 11, non_accumulating: false, students: 4, average_counted_credits: 9, completed: 0 }],
  requirements: [{ course_code: "20CT3103", course_name: "Mạng máy tính", block_code: "B2", credits: 4, non_accumulating: false, semester: 6, students: 4, statuses: { COMPLETED: 3, NOT_PASSED: 1 } }],
  groups: [{ code: "A6", name: "Toán học", block_code: "A6", minimum_credits: 9, students: 4, average_earned_credits: 8.25, met: 3, short: 1, choices: [{ course_code: "20TN1002", course_name: "Toán cao cấp B2", credits: 3, passed: 2, in_progress: 1 }] }],
  outside_program: [{ course_code: "ZZ001", course_name: "Ngoài CTĐT", framework_code: "", students: 4 }], outside_track: [],
  issues: [bucket("issue:OUTSIDE_PROGRAM", "Có học phần ngoài CTĐT áp dụng", 4)],
};
const progressStudent = {
  student_id: "9990007", name: "Chưa Đạt", class_code: "CTK46A", specialization_code: "PM", study_program_code: "CQ22CT-PM", track: "SOFTWARE_ENGINEERING",
  scope: "TRACK", status: "IN_PROGRESS", evaluation_semester: 9, counted_credits: 117, graduation_credits: 150, in_progress_credits: 9, detail: "20CT3103 2024-2025/HK01",
};
const response = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

function api() {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const path = new URL(url, "http://localhost").pathname;
    const catalog = (items: unknown[]) => response({ items, pagination: { page: 1, page_size: 100, total_count: items.length } });
    if (path.endsWith("/academic-terms/current")) return response({ item: { id: 11, academic_year_id: 4, code: "HK02" } });
    if (path.endsWith("/academic-years")) return catalog([{ id: 4, code: "2025-2026" }]);
    if (path.endsWith("/academic-terms")) return catalog([{ id: 11, academic_year_id: 4, code: "HK02" }]);
    if (path.endsWith("/cohorts")) return catalog([{ id: 1, code: "DHCQ2022", name: "Khóa 46" }]);
    if (path.endsWith("/student-classes")) return catalog([{ id: 30, code: "CTK46A" }]);
    if (path.endsWith("/specializations")) return catalog([{ id: 1, code: "PM", name: "Kỹ thuật phần mềm" }]);
    if (path.endsWith("/export")) return new Response("xlsx", { status: 200, headers: { "Content-Disposition": "attachment; filename*=utf-8''B%C3%A1o%20c%C3%A1o%20th%E1%BB%91ng%20k%C3%AA.xlsx" } });
    if (path.endsWith("/reports/curriculum/students")) return response({ metric: "", items: [progressStudent] });
    if (path.endsWith("/reports/curriculum")) return response(curriculum);
    if (path.endsWith("/reports/statistics/students")) return response({ metric: new URL(url, "http://localhost").searchParams.get("metric"), items: [student] });
    return response(report);
  });
  return calls;
}
function mount(path: string, session: AdminSession | null = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<SessionContext.Provider value={session}><QueryClientProvider client={client}><ConfigProvider theme={{ token: { motion: false } }}><MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/bao-cao" element={<StatisticsReportPage />} />
  </Routes></MemoryRouter></ConfigProvider></QueryClientProvider></SessionContext.Provider>);
}
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

it("reports the current term for the whole faculty with scope, sources and distributions", async () => {
  const calls = api();
  mount("/bao-cao");
  expect(await screen.findByText("HK02 · 2025-2026")).toBeInTheDocument();
  expect(calls.some((url) => url.endsWith("/api/v1/reports/statistics?academic_term_id=11"))).toBe(true);
  expect(screen.getAllByText("Toàn Khoa").length).toBe(2);
  expect(screen.getAllByText("Chưa có dữ liệu").length).toBeGreaterThan(0);
  expect(screen.getByText("Học kỳ này chưa được đánh giá cảnh báo.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Khá: 1/ })).toBeInTheDocument();
  expect(screen.getByText("Mạng máy tính")).toBeInTheDocument();
  expect(screen.getByText("CTK46A")).toBeInTheDocument();
  // Each warning column of the class table is one bar of the warning chart.
  const row = screen.getByText("CTK46A").closest("tr")!;
  const classes = within(row.closest("table")!);
  const headers = classes.getAllByRole("columnheader").map((header) => header.textContent);
  expect(headers).toEqual(expect.arrayContaining(["Cảnh báo học tập", "Vi phạm", "Nguy cơ"]));
  expect(headers).not.toContain("Cần quan tâm");
  expect(within(row).getAllByRole("cell").slice(-2).map((cell) => cell.textContent)).toEqual(["5", "7"]);
  // The class code and its figures are short values, so they sit in the middle.
  const [code, ...figures] = within(row).getAllByRole("cell");
  expect(code).toHaveStyle({ textAlign: "center" });
  for (const figure of figures) expect(figure).toHaveStyle({ textAlign: "center" });
  expect(screen.getByRole("button", { name: "Hiện còn học: mở danh sách" })).not.toHaveTextContent(/trạng thái mới nhất/i);
});

it.each(["/bao-cao?year=4&term=11", "/bao-cao?year=5&term=13&tab=framework"])("names the assigned classes, not the whole faculty, for an advisor at %s", async (path) => {
  api();
  mount(path, nonAdminSession);
  expect(await screen.findByText(/Lớp được phân công/)).toBeInTheDocument();
  expect(screen.queryByText("Toàn Khoa")).not.toBeInTheDocument();
});

it("goes from the wide filters to the narrow ones: cohort, major, programme, class", async () => {
  api();
  mount("/bao-cao");
  await screen.findByRole("combobox", { name: "Lớp" });
  const bar = within(document.querySelector<HTMLElement>(".filter-bar")!);
  expect(bar.getAllByRole("combobox").map((el) => el.getAttribute("aria-label")))
    .toEqual(["Năm học", "Học kỳ báo cáo", "Khóa", "Chuyên ngành", "Chương trình đào tạo", "Lớp"]);
});

it("passes the scope filters from the URL to the report", async () => {
  const calls = api();
  mount("/bao-cao?year=4&term=11&cohort=1&class=30&specialization=1");
  expect(await screen.findByText("HK02 · 2025-2026")).toBeInTheDocument();
  expect(calls.some((url) => url.endsWith("/api/v1/reports/statistics?academic_term_id=11&cohort_id=1&student_class_id=30&specialization_id=1"))).toBe(true);
});

it("opens the students of a metric, and of a class row", async () => {
  const calls = api();
  mount("/bao-cao?year=4&term=11");
  fireEvent.click(await screen.findByRole("button", { name: /Có học phần chưa đạt: 1/ }));
  const drawer = await screen.findByRole("dialog");
  expect(await within(drawer).findByText("Rớt Môn")).toBeInTheDocument();
  expect(within(drawer).getByText("Đăng ký: Có học phần chưa đạt (1)")).toBeInTheDocument();
  expect(within(drawer).getByRole("link", { name: "9990007" })).toHaveAttribute("href", "/doi-chieu-tien-do/9990007?term=11");
  expect(calls.some((url) => url.includes("/reports/statistics/students?academic_term_id=11&metric=registration%3AUNFINISHED"))).toBe(true);
  fireEvent.click(within(drawer).getByRole("button", { name: /close|đóng/i }));
  const row = screen.getByText("CTK46A").closest("tr")!;
  fireEvent.click(within(row).getAllByRole("button", { name: "1" })[0]);
  await waitFor(() => expect(calls.some((url) => url.includes("/reports/statistics/students?academic_term_id=11&student_class_id=30&metric=registration%3ANOT_REGISTERED"))).toBe(true));
});

it("exports the report and a metric list with the parameters on screen", async () => {
  const calls = api();
  const names: string[] = [];
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }));
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
  mount("/bao-cao?year=4&term=11&cohort=1");
  fireEvent.click(await screen.findByRole("button", { name: /Xuất Excel/ }));
  await waitFor(() => expect(names).toEqual(["Báo cáo thống kê.xlsx"]));
  expect(calls).toContain("/api/v1/reports/statistics/export?academic_term_id=11&cohort_id=1");
  fireEvent.click(screen.getByRole("button", { name: /Có học phần chưa đạt: 1/ }));
  const drawer = await screen.findByRole("dialog");
  await within(drawer).findByText("Rớt Môn");
  fireEvent.click(within(drawer).getByRole("button", { name: /Xuất danh sách/ }));
  await waitFor(() => expect(calls).toContain("/api/v1/reports/statistics/students/export?academic_term_id=11&cohort_id=1&metric=registration%3AUNFINISHED"));
  click.mockRestore();
});

it("aggregates the framework by component and opens the students of a requirement", async () => {
  const calls = api();
  mount("/bao-cao?year=5&term=13&cohort=1&tab=framework");
  expect(await screen.findByText("20CT3103 — Mạng máy tính")).toBeInTheDocument();
  expect(calls.some((url) => url.endsWith("/api/v1/reports/curriculum?academic_term_id=13&cohort_id=1"))).toBe(true);
  expect(calls.some((url) => url.includes("/reports/statistics?"))).toBe(false);
  expect(screen.getByText("A1 — Lý luận chính trị")).toBeInTheDocument();
  expect(screen.getByText("ZZ001")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Kỹ thuật phần mềm: 3/ })).toBeInTheDocument();
  const row = screen.getByText("20CT3103 — Mạng máy tính").closest("tr")!;
  fireEvent.click(within(row).getByRole("button", { name: "1" }));
  const drawer = await screen.findByRole("dialog");
  expect(await within(drawer).findByText("Chưa Đạt")).toBeInTheDocument();
  expect(within(drawer).getByText("20CT3103 — Mạng máy tính: chưa đạt (1)")).toBeInTheDocument();
  expect(calls.some((url) => url.includes("/reports/curriculum/students?academic_term_id=13&cohort_id=1&metric=requirement%3A20CT3103%3ANOT_PASSED"))).toBe(true);
});

it("switches the framework when the scope has several", async () => {
  const calls = api();
  mount("/bao-cao?year=5&term=13&tab=framework");
  fireEvent.mouseDown(await screen.findByRole("combobox", { name: "Khung chương trình" }));
  fireEvent.click(await screen.findByText("CDIO-CNTT-2025 — Khung CDIO CNTT 2025 (1 SV)"));
  await waitFor(() => expect(calls.some((url) => url.endsWith("/reports/curriculum?academic_term_id=13&framework_code=CDIO-CNTT-2025"))).toBe(true));
});

// Results, GPAs and classifications of a term not finalized are left out, so the report would open mostly blank.
it("opens on the latest finalized term when the current one has no scores yet", async () => {
  const calls = api();
  const answer = fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/academic-terms/current")) return response({ item: { id: 12, academic_year_id: 4, code: "HK03" } });
    if (!url.includes("/api/v1/reports/statistics?academic_term_id=12")) return answer(input);
    return response({ ...report, academic_term_id: 12, term_code: "HK03", scores_finalized: false,
      latest_finalized_term: { academic_year_id: 4, academic_term_id: 11, year_study: "2025-2026", term_code: "HK02" } });
  });
  mount("/bao-cao");
  expect(await screen.findByText("HK02 · 2025-2026")).toBeInTheDocument();
  expect(calls.some((url) => url.endsWith("/api/v1/reports/statistics?academic_term_id=11"))).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: /Kỳ gần nhất có dữ liệu/ }));
  expect(await screen.findByText("HK03 · 2025-2026")).toBeInTheDocument();
});
