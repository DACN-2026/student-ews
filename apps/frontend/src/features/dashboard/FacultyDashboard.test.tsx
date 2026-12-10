import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import FacultyDashboard from "./FacultyDashboard";

const bucket = (metric: string, label: string, students: number) => ({ key: metric.slice(metric.indexOf(":") + 1), label, metric, students });
const bands = (prefix: string, counts: number[]) => ["EXCELLENT", "GOOD", "FAIR", "AVERAGE", "WEAK", "POOR", "NONE"].map((key, i) => bucket(`${prefix}:${key}`, key, counts[i] ?? 0));
const report = (term: number, year: string, code: string, extra: Record<string, unknown> = {}) => ({
  academic_term_id: term, year_study: year, term_code: code, cohort_id: 0, cohort_code: "", student_class_id: 0, class_code: "",
  specialization_id: 0, specialization_code: "", program_code: "", generated_at: "2026-11-15T02:00:00Z", scores_finalized: true, latest_finalized_term: null,
  sources: { students: null, course_registrations: null, term_results: null, conduct_scores: null, student_decisions: null, warning_run: null },
  enrollment: { total: bucket("enrollment:all", "Tổng sinh viên", 795), active: bucket("enrollment:active", "Đang học", 771), inactive: bucket("enrollment:inactive", "Không còn học", 24), statuses: [], specializations: [] },
  academic: {
    with_result: 0, average_term_gpa_4: null, average_cumulative_gpa_4: null, classifications: [],
    term_gpa_bands: bands("term_gpa", []), cumulative_gpa_bands: bands("cumulative_gpa", []),
    credit_bands: ["Y1", "Y2", "Y3", "Y4", "NONE"].map((key) => bucket(`credits:${key}`, key, 0)),
  },
  conduct: { with_score: 0, average_score: null, ranks: [] },
  registration: { registered_credits: 0, passed_credits: 0, unfinished_credits: 0, statuses: [], top_unfinished: [] },
  warning: { run: null, levels: [], reviews: [], official_warnings: bucket("official_warning", "Có quyết định cảnh báo học vụ", 0), criteria: [], decisions: [] },
  data_issues: [],
  by_class: [
    { student_class_id: 30, class_code: "CTK46A", total: 104, active: 101, with_result: 0, average_term_gpa_4: null, average_conduct_score: null, not_registered: 0, unfinished: 0, violation: 0, at_risk: 0 },
    { student_class_id: 0, class_code: "", total: 2, active: 2, with_result: 0, average_term_gpa_4: null, average_conduct_score: null, not_registered: 0, unfinished: 0, violation: 0, at_risk: 0 },
  ],
  ...extra,
});
const criterion = (type: string, label: string, counts: number[]) => ({
  criterion_type: type, label, violated: bucket(`warning_criterion:${type}:4`, `${label}: Vi phạm`, counts[0]), at_risk: bucket(`warning_criterion:${type}:3`, `${label}: Nguy cơ`, counts[1]),
  levels: [4, 3, 2, 1].map((l, i) => bucket(`warning_criterion:${type}:${l}`, `${label}: mức ${l}`, counts[i])),
});
const screening = {
  run: { id: 22, created_at: "2026-11-15T08:49:25Z", criteria_set_code: "QC-08-2021", criteria_set_name: "Theo quy chế", scores_finalized: false },
  levels: [bucket("warning:4", "Vi phạm", 76), bucket("warning:3", "Nguy cơ", 27), bucket("warning:2", "Chú ý", 36), bucket("warning:1", "Theo dõi", 108), bucket("warning:0", "An toàn", 524), bucket("warning:NONE", "Chưa đủ dữ liệu", 0)],
  reviews: [], official_warnings: bucket("official_warning", "Có quyết định cảnh báo học vụ", 0), decisions: [],
  criteria: [criterion("NO_REGISTRATION", "Không đăng ký học phần", [58, 0, 0, 0]), criterion("TERM_GPA", "TB học kỳ", [0, 0, 0, 0])],
};
const evaluatedWarning = {
  run: { id: 6, created_at: "2026-11-15T07:23:26Z", criteria_set_code: "QC-08-2021", criteria_set_name: "Theo quy chế", scores_finalized: true },
  levels: [bucket("warning:4", "Vi phạm", 129), bucket("warning:3", "Nguy cơ", 34), bucket("warning:2", "Chú ý", 81), bucket("warning:1", "Theo dõi", 130), bucket("warning:0", "An toàn", 227), bucket("warning:NONE", "Chưa đủ dữ liệu", 1)],
  reviews: [], official_warnings: bucket("official_warning", "Có quyết định cảnh báo học vụ", 99), decisions: [],
  criteria: [criterion("TERM_GPA", "TB học kỳ", [95, 11, 20, 30]), criterion("NO_REGISTRATION", "Không đăng ký học phần", [21, 0, 0, 0])],
};
const snapshot = report(13, "2026-2027", "HK01", { scores_finalized: false, warning: screening });
const results = report(11, "2025-2026", "HK02", {
  enrollment: { total: bucket("enrollment:all", "Tổng sinh viên", 626), active: bucket("enrollment:active", "Đang học", 602), inactive: bucket("enrollment:inactive", "Không còn học", 24), statuses: [], specializations: [] },
  academic: {
    with_result: 580, average_term_gpa_4: 2.18, average_cumulative_gpa_4: 2.41, classifications: [],
    term_gpa_bands: bands("term_gpa", [20, 60, 200, 150, 100, 50, 22]), cumulative_gpa_bands: bands("cumulative_gpa", [10, 50, 220, 200, 80, 20, 22]),
    credit_bands: [bucket("credits:Y1", "Năm nhất (dưới 35 TC)", 230), bucket("credits:Y2", "Năm hai (35–69 TC)", 160), bucket("credits:Y3", "Năm ba (70–104 TC)", 110), bucket("credits:Y4", "Năm tư (từ 105 TC)", 80), bucket("credits:NONE", "Chưa có TC tích lũy", 22)],
  },
  conduct: { with_score: 599, average_score: 68.29, ranks: [] },
  warning: evaluatedWarning,
});
const point = (id: number, year: number, yearStudy: string, term: string, extra = {}) => ({
  academic_term_id: id, academic_year_id: year, year_study: yearStudy, term_code: term, students: 602, with_term_result: 580, average_term_gpa_4: 2.18, average_cumulative_gpa_4: 2.41,
  with_conduct_score: 599, average_conduct_score: 68.29, scores_finalized: true, warning_run: true, warning_scores_finalized: true, warning_levels: [227, 130, 81, 34, 129], flagged: 163, ...extra,
});
const dashboard = {
  academic_year_id: 5, snapshot, result_term: { academic_term_id: 11, academic_year_id: 4, year_study: "2025-2026", term_code: "HK02" }, results,
  warning_term: { academic_term_id: 13, academic_year_id: 5, year_study: "2026-2027", term_code: "HK01" }, warnings: snapshot,
  trends: [point(11, 4, "2025-2026", "HK02"), point(13, 5, "2026-2027", "HK01", { students: 771, with_term_result: 0, average_term_gpa_4: null, average_cumulative_gpa_4: null, scores_finalized: false, warning_scores_finalized: false })],
};
const progress = {
  academic_term_id: 13, plan: { term_has_data: true, checked: 771, short: 294, counts: { ON_TRACK: 476, NEEDS_ATTENTION: 236, NOT_REGISTERED: 58, UNDETERMINED: 1 } },
  reasons: { missing_mandatory: 200, short_groups: 40, outstanding_debts: 12, out_of_plan: 90 },
};
const hk02 = { academic_term_id: 11, academic_year_id: 4, year_study: "2025-2026", term_code: "HK02" };
const framework = {
  academic_term_id: 13, framework_term: hk02, framework_code: "CDIO-CNTT-2020", framework_name: "Khung CDIO", graduation_credits: 150,
  coverage: { active: 200, evaluated: 196, not_run: 4, no_data: 0, undetermined: 0, data_issue_students: 0 },
  bands: ["0", "30", "60", "90", "120"].map((key, i) => ({ key, label: i === 4 ? "≥ 120 TC" : `${key}–<${Number(key) + 30} TC`, metric: `credits:${key}`, students: 0 })),
  cohorts: [
    { cohort_id: 3, cohort_code: "DHCQ2023", scope: "TRACK", students: 162, average_counted_credits: 88, average_ratio: 0.589, bands: { "60": 43, "90": 119 } },
    { cohort_id: 3, cohort_code: "DHCQ2023", scope: "COMMON", students: 6, average_counted_credits: 40, average_ratio: 0.267, bands: { "0": 2, "30": 4 } },
    { cohort_id: 4, cohort_code: "DHCQ2024", scope: "COMMON", students: 28, average_counted_credits: 54, average_ratio: 0.364, bands: { "30": 28 } },
  ],
  blocks: [{ code: "A6", name: "Toán học", required_credits: 20 }, { code: "B2", name: "Chuyên ngành", required_credits: 69 }],
  heatmap: [
    { cohort_code: "DHCQ2023", scope: "TRACK", block_code: "A6", students: 162, completed: 105, average_counted_credits: 18, average_progress: 0.91 },
    { cohort_code: "DHCQ2023", scope: "TRACK", block_code: "B2", students: 162, completed: 0, average_counted_credits: 14, average_progress: 0.21 },
    { cohort_code: "DHCQ2023", scope: "COMMON", block_code: "A6", students: 6, completed: 1, average_counted_credits: 9, average_progress: 0.45 },
    { cohort_code: "DHCQ2024", scope: "COMMON", block_code: "A6", students: 28, completed: 10, average_counted_credits: 12, average_progress: 0.6 },
  ],
  top_not_passed: [{ course_code: "20TN0002", course_name: "Toán rời rạc", semester: 2, not_passed: 113, not_taken: 19 }],
  comparison: { rows: [{ cohort_code: "DHCQ2023", semester: 4, students: 168, average_counted_credits: 55.6, average_framework_ratio: 0.37, average_common_ratio: 0.68, common_required_credits: 81, common_completed: 0, track_students: 162, blocks_completed: {}, framework_completed: 0, graduation_credits: 150 }] },
};
const response = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

function api(body: unknown = dashboard) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const path = new URL(url, "http://localhost").pathname;
    const catalog = (items: unknown[]) => response({ items, pagination: { page: 1, page_size: 100, total_count: items.length } });
    if (path.endsWith("/academic-years")) return catalog([{ id: 5, code: "2026-2027" }]);
    if (path.endsWith("/academic-terms")) return catalog([{ id: 13, academic_year_id: 5, code: "HK01" }, { id: 15, academic_year_id: 5, code: "HK03" }]);
    if (path.endsWith("/student-classes")) return catalog([{ id: 30, code: "CTK46A" }]);
    if (path.endsWith("/reports/programs")) return response({ items: [{ code: "CQ22CT-PM", students: 84 }] });
    if (path.endsWith("/dashboard/progress")) return response(progress);
    if (path.endsWith("/dashboard/curriculum")) return response(framework);
    return response(body);
  });
  return calls;
}
function Location() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname + location.search}</output>;
}
function mount(path = "/") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><ConfigProvider theme={{ token: { motion: false } }}><MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/" element={<FacultyDashboard />} />
    <Route path="/bao-cao" element={<Location />} />
    <Route path="/canh-bao-hoc-tap" element={<Location />} />
    <Route path="/tien-do-dang-ky" element={<Location />} />
  </Routes></MemoryRouter></ConfigProvider></QueryClientProvider>);
}
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

it("names the result term of a term not finalized and reads the results there", async () => {
  const calls = api();
  mount();
  expect(await screen.findByText("Kỳ chốt gần nhất")).toBeInTheDocument();
  expect(screen.getByText("169 SV mới nhập học chưa có kết quả")).toBeInTheDocument();
  expect(calls.find((url) => url.includes("/api/v1/dashboard?"))).toBe("/api/v1/dashboard?terms=6");
  // Tiles: classes with active students, GPA and conduct of the result term, warnings of the term.
  expect(screen.getByText("2 SV hiện còn học chưa có lớp")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sinh viên hiện còn học: mở danh sách" })).not.toHaveTextContent(/trạng thái mới nhất/);
  const caption = (text: string) => screen.getByText((_, element) => element?.classList.contains("framework-summary-caption") === true && element.textContent === text);
  expect(caption("GPA học kỳ HK02 2025-2026 · TB tích lũy 2.41580/602 SV có kết quả")).toBeInTheDocument();
  expect(screen.getByText("HK02 2025-2026 · 599/602 SV có điểm")).toBeInTheDocument();
  // Warnings come from the term being viewed, here its early screening.
  expect(screen.getByText("103")).toBeInTheDocument();
  expect(caption("13,4% SV được đánh giá · 76 SV mức Vi phạmĐợt đánh giá HK01 2026-2027 (đầu kỳ)")).toBeInTheDocument();
});

it("opens a GPA band on the report of the result term with the filters", async () => {
  const calls = api();
  mount("/?program=CQ22CT-PM&class=30");
  fireEvent.click(await screen.findAllByRole("button", { name: "GOOD: 60 SV, mở danh sách" }).then((buttons) => buttons[0]));
  expect(screen.getByTestId("location")).toHaveTextContent("/bao-cao?year=4&term=11&program=CQ22CT-PM&class=30&metric=term_gpa%3AGOOD");
  expect(calls).toContain("/api/v1/dashboard?terms=6&program_code=CQ22CT-PM&student_class_id=30");
  expect(calls).toContain("/api/v1/dashboard/progress?program_code=CQ22CT-PM&student_class_id=30&academic_term_id=13");
});

it("shows the registration statuses with their reasons and leaves out the year levels by credits", async () => {
  api();
  mount();
  expect(await screen.findByText("Lý do cần xem · trên 713 SV đã đăng ký")).toBeInTheDocument();
  expect(screen.getByText("61,7%")).toBeInTheDocument();
  expect(screen.getByText("200 SV · 28,1%")).toBeInTheDocument();
  expect(screen.getByText("Một SV có thể có nhiều lý do. 58 SV chưa đăng ký học phần nào: dữ liệu không ghi nhận lý do không đăng ký.")).toBeInTheDocument();
  // Without a class there is no list to open.
  expect(screen.queryByRole("button", { name: "Chưa đăng ký: 58 SV, mở danh sách" })).not.toBeInTheDocument();
  expect(screen.queryByText("Năm nhất (dưới 35 TC)")).not.toBeInTheDocument();
});

it("opens a registration status on the progress list of the selected class", async () => {
  api();
  mount("/?class=30");
  fireEvent.click(await screen.findByRole("button", { name: "Chưa đăng ký: 58 SV, mở danh sách" }));
  expect(screen.getByTestId("location")).toHaveTextContent("/tien-do-dang-ky?year=5&term=13&class=30&status=NOT_REGISTERED");
});

it("reads the warnings of the term being viewed, an early screening included, and opens its lists", async () => {
  api();
  mount();
  expect(await screen.findByText("Cảnh báo học tập · HK01 2026-2027")).toBeInTheDocument();
  expect(screen.getByText(/Đợt đánh giá đầu kỳ: kỳ HK01 2026-2027 chưa chốt điểm khi chạy/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Vi phạm: 76 SV, mở danh sách" }));
  expect(screen.getByTestId("location")).toHaveTextContent("/bao-cao?year=5&term=13&metric=warning%3A4");
});

it("opens the students of a criterion level of the warning term", async () => {
  api();
  mount();
  fireEvent.click(await screen.findByText("Bảng số liệu theo tiêu chí"));
  fireEvent.click(await screen.findByRole("button", { name: "58" }));
  expect(screen.getByTestId("location")).toHaveTextContent("/bao-cao?year=5&term=13&metric=warning_criterion%3ANO_REGISTRATION%3A4");
});

it("says so when the term being viewed has no warning run", async () => {
  api({ ...dashboard, warning_term: null, warnings: null });
  mount();
  expect(await screen.findByText("Kỳ HK01 2026-2027 chưa được đánh giá cảnh báo. Chạy đánh giá ở trang Cảnh báo học tập.")).toBeInTheDocument();
  expect(screen.getByText("Kỳ HK01 2026-2027 chưa được đánh giá cảnh báo")).toBeInTheDocument();
});

it("says so when no term is finalized", async () => {
  api({ ...dashboard, result_term: null, results: null, warning_term: null, warnings: null });
  mount();
  expect(await screen.findByText("Chưa có học kỳ nào chốt điểm: học lực, TC tích lũy và rèn luyện chưa có dữ liệu.")).toBeInTheDocument();
  expect(screen.getAllByText("Chưa có dữ liệu").length).toBeGreaterThanOrEqual(2);
});

it("offers the main terms only", async () => {
  api();
  mount();
  await screen.findByText("HK01 · 2026-2027");
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Học kỳ" }));
  expect(await screen.findByRole("option", { name: "HK01" })).toBeInTheDocument();
  expect(screen.queryByRole("option", { name: "HK03" })).not.toBeInTheDocument();
});

it("keeps the selected term and window in the request and opens a term from the trend table", async () => {
  const calls = api();
  mount("/?term=13&terms=12");
  await screen.findByText("HK01 · 2026-2027");
  expect(calls).toContain("/api/v1/dashboard?terms=12&academic_term_id=13");
  fireEvent.click(screen.getByText("Bảng số liệu theo học kỳ"));
  fireEvent.click(await screen.findByRole("button", { name: "HK02 25-26" }));
  expect(screen.getByTestId("location")).toHaveTextContent("/bao-cao?year=4&term=11");
});

it("shows the framework completion of the latest checked term and opens its lists", async () => {
  const calls = api();
  mount("/?program=CQ23CT-PM");
  expect(await screen.findByText(/Kết quả kiểm tra HK02 2025-2026 · 196\/200 SV hiện còn học đã đối chiếu được/)).toBeInTheDocument();
  expect(calls).toContain("/api/v1/dashboard/curriculum?program_code=CQ23CT-PM&academic_term_id=13");
  expect(screen.getByText("4 SV chưa kiểm tra")).toBeInTheDocument();
  expect(screen.getAllByText("DHCQ2023 · chung + chuyên ngành").length).toBeGreaterThan(0);
  expect(screen.getByText("58,9% khung · 162 SV")).toBeInTheDocument();
  const band = screen.getByRole("button", { name: "DHCQ2023 · chung + chuyên ngành, 90–<120 TC: 119 SV, mở danh sách" });
  fireEvent.mouseEnter(band);
  expect(await screen.findByRole("tooltip")).toHaveTextContent("90–<120 TC: 119 SV (73,5%)");
  // A cohort split by the part compared with opens its list with that part.
  fireEvent.click(band);
  expect(screen.getByTestId("location")).toHaveTextContent("/bao-cao?year=4&term=11&program=CQ23CT-PM&tab=framework&metric=credits%3A90&cohort=3&scope=TRACK");
});

it("compares cohorts by the average common-part completion and names the credits it requires", async () => {
  api();
  mount("/?program=CQ23CT-PM");
  fireEvent.click(await screen.findByText("% hoàn thành phần chung TB"));
  expect(screen.getByText(/Phần chung của khung gồm 81 TC; % là TC phần chung đã tích lũy trung bình trên 81 TC\./)).toBeInTheDocument();
  expect(screen.getByRole("cell", { name: /^68 %/ })).toBeInTheDocument();
});

it("links the coverage line to the framework report of the checked term", async () => {
  api();
  mount("/?program=CQ23CT-PM");
  fireEvent.click(await screen.findByLabelText("Xem chi tiết báo cáo theo khung CTĐT"));
  expect(screen.getByTestId("location")).toHaveTextContent("/bao-cao?year=4&term=11&program=CQ23CT-PM&tab=framework");
});

it("maps the blocks by cohort and ranks the courses failed by most students", async () => {
  api();
  mount("/");
  await screen.findByText("Mức hoàn thành từng khối kiến thức");
  const table = screen.getAllByRole("table").find((item) => item.classList.contains("framework-heatmap"))!;
  expect(within(table).getByText("91%")).toBeInTheDocument();
  expect(within(table).getByRole("button", { name: /Khối A6 .* 105\/162 SV hoàn thành · tiến độ TB 91%/ })).toBeInTheDocument();
  fireEvent.click(screen.getByText("% SV hoàn thành"));
  expect(within(table).getByText("65%")).toBeInTheDocument();
  expect(within(table).queryByText("91%")).not.toBeInTheDocument();
  expect(within(table).getAllByText("—").length).toBe(2);
  fireEvent.click(screen.getByRole("button", { name: /20TN0002 — Toán rời rạc · kỳ 2 · 19 chưa học: 113 SV/ }));
  expect(screen.getByTestId("location")).toHaveTextContent("/bao-cao?year=4&term=11&tab=framework&metric=requirement%3A20TN0002%3ANOT_PASSED");
});
