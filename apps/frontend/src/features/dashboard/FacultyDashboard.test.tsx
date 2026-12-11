import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
const listed = (id: string, extra: Record<string, unknown> = {}) => ({
  student_id: id, name: `Sinh Viên ${id}`, class_code: "CTK46A", specialization_code: "PM", active: true, status: "Đang học", classification: "Khá",
  term_gpa_4: 3.2, cumulative_gpa_4: 3, conduct_score: 80, registered_credits: 15, unfinished_credits: 0, warning_level: null, detail: "", warning_criteria: [], ...extra,
});
const studentsOf: Record<string, unknown[]> = {
  "term_gpa:GOOD": [listed("900001"), listed("900002")],
  "warning:4": [listed("900011", { warning_level: 4, warning_criteria: ["TERM_GPA:4", "NO_REGISTRATION:2"] }), listed("900012", { warning_level: 4 })],
  "warning:3": [listed("900013", { warning_level: 3, warning_criteria: ["TERM_GPA:3"] })],
  "enrollment:active": [listed("900021", { term_gpa_4: 3, cumulative_gpa_4: 2 }), listed("900022", { term_gpa_4: 2, cumulative_gpa_4: 2 }), listed("900023", { term_gpa_4: null, cumulative_gpa_4: 2 })],
};
const checked = (id: string) => ({
  student_id: id, name: `Sinh Viên ${id}`, class_code: "CTK47A", specialization_code: "", study_program_code: "CQ23CT", track: "", status: "IN_PROGRESS",
  evaluation_semester: 6, counted_credits: 90, graduation_credits: 150, scope: "TRACK", in_progress_credits: 0, detail: "17 / 20 TC",
});
const planned = (id: string, status: string, extra: Record<string, unknown> = {}) => ({
  student_id: id, class_code: "CTK46A", name: `Sinh Viên ${id}`, study_status: "Đang học", active: true, study_program_code: "CQ22CT-PM",
  plan_status: "FOUND", plan_code: "KH", registered: status !== "NOT_REGISTERED", course_count: 0, credits: 0, plan_credits: 15, out_of_plan: 0, out_of_plan_courses: [],
  missing_mandatory: [], completed_earlier: [], short_groups: [], outstanding_debts: [], status, ...extra,
});
const planList = {
  student_class_id: 0, class_code: "", academic_term_id: 13, year_study: "2026-2027", term_code: "HK01", term_has_data: true, counts: {},
  items: [
    planned("900031", "NOT_REGISTERED"),
    planned("900032", "NEEDS_ATTENTION", {
      missing_mandatory: [{ course_code: "CT101", course_name: "Lập trình", credits: 3, registered_in: [] }, { course_code: "CT102", course_name: "Cơ sở dữ liệu", credits: 3, registered_in: [] }],
      outstanding_debts: [{ course_code: "CT201", course_name: "Toán rời rạc", credits: 3, plan_rule: "", retaking: false, attempts: [] }],
    }),
    planned("900033", "ON_TRACK", { out_of_plan: 2, out_of_plan_courses: [{ course_code: "QP1", course_name: "Quốc phòng", credits: 3, registered_in: [] }, { course_code: "TC2", course_name: "Thể chất 2", credits: 1, registered_in: [] }] }),
    planned("900034", "NOT_REGISTERED", { active: false }),
  ],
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
    const query = new URL(url, "http://localhost").searchParams;
    if (path.endsWith("/reports/statistics/students")) return response({ metric: query.get("metric"), items: studentsOf[query.get("metric")!] ?? [] });
    if (path.endsWith("/reports/curriculum/students")) return response({ metric: query.get("metric"), items: query.get("metric")!.endsWith("INCOMPLETE") ? [checked("900041"), checked("900042")] : [checked("900043")] });
    if (path.endsWith("/course-registrations/progress")) return response(planList);
    if (path.endsWith("/cohort-comparison/students")) return response({ semester: 4, items: [
      { student_id: "900051", name: "Sinh Viên 900051", class_code: "CTK47A", cohort_code: "DHCQ2023", year_study: "2024-2025", term_code: "HK02", counted_credits: 50, graduation_credits: 150, common_counted_credits: 40, common_required_credits: 80, status: "IN_PROGRESS" },
      { student_id: "900052", name: "Sinh Viên 900052", class_code: "CTK47B", cohort_code: "DHCQ2023", year_study: "2024-2025", term_code: "HK02", counted_credits: 61, graduation_credits: 150, common_counted_credits: 60, common_required_credits: 80, status: "IN_PROGRESS" },
    ] });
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
const drawer = () => screen.findByRole("dialog");
const click = async (name: string | RegExp) => fireEvent.click((await screen.findAllByRole("button", { name }))[0]);
const columns = (panel: HTMLElement) => within(panel).getAllByRole("columnheader").map((cell) => cell.textContent);
const who = ["MSSV", "Họ tên", "Lớp"];
const stayed = () => expect(screen.queryByTestId("location")).not.toBeInTheDocument();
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

it("opens a GPA band beside the dashboard with the count it was clicked on", async () => {
  const calls = api();
  mount("/?program=CQ22CT-PM&class=30");
  await click("GOOD: 60 SV, mở danh sách");
  const panel = await drawer();
  expect(await within(panel).findByText("2 / 580 SV có GPA học kỳ = 0,3%")).toBeInTheDocument();
  expect(within(panel).getByText("HK02 2025-2026 · CTĐT CQ22CT-PM · Lớp CTK46A")).toBeInTheDocument();
  expect(within(panel).getByRole("link", { name: "900001" })).toBeInTheDocument();
  expect(columns(panel)).toEqual([...who, "GPA học kỳ"]);
  expect(within(panel).getByRole("link", { name: "Mở trong Báo cáo" })).toHaveAttribute("href", "/bao-cao?year=4&term=11&program=CQ22CT-PM&class=30&metric=term_gpa%3AGOOD");
  expect(calls).toContain("/api/v1/reports/statistics/students?academic_term_id=11&student_class_id=30&program_code=CQ22CT-PM&metric=term_gpa%3AGOOD");
  stayed();
  fireEvent.click(within(panel).getByRole("button", { name: /close/i }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(calls).toContain("/api/v1/dashboard?terms=6&program_code=CQ22CT-PM&student_class_id=30");
  expect(calls).toContain("/api/v1/dashboard/progress?program_code=CQ22CT-PM&student_class_id=30&academic_term_id=13");
});

it("shows the registration statuses with their reasons and leaves out the year levels by credits", async () => {
  api();
  mount();
  expect(await screen.findByText("Lý do cần xem · trên 713 SV đã đăng ký")).toBeInTheDocument();
  expect(screen.getByText("61,7%")).toBeInTheDocument();
  expect(screen.getByText("200 SV · 28,1%")).toBeInTheDocument();
  fireEvent.focus(within(screen.getByText(/^Lý do cần xem/).closest(".ant-card") as HTMLElement).getAllByRole("button", { name: "Giải thích" })[0]!);
  expect(await screen.findByText("Một SV có thể có nhiều lý do. SV chưa đăng ký học phần nào thì dữ liệu không ghi nhận lý do.")).toBeInTheDocument();
  expect(screen.queryByText("Năm nhất (dưới 35 TC)")).not.toBeInTheDocument();
});

it("lists who is behind a registration status or reason, for every class", async () => {
  const calls = api();
  mount();
  await click("Chưa đăng ký: 58 SV, mở danh sách");
  let panel = await drawer();
  expect(await within(panel).findByRole("link", { name: "900031" })).toBeInTheDocument();
  // Only the active students of that status are listed.
  expect(within(panel).queryByRole("link", { name: "900034" })).not.toBeInTheDocument();
  expect(within(panel).queryByRole("link", { name: "900033" })).not.toBeInTheDocument();
  expect(columns(panel)).toEqual(who);
  expect(calls).toContain("/api/v1/course-registrations/progress?academic_term_id=13");
  fireEvent.click(within(panel).getByRole("button", { name: /close/i }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await click(/^Thiếu học phần bắt buộc: 200 SV/);
  panel = await drawer();
  expect(await within(panel).findByRole("link", { name: "900032" })).toBeInTheDocument();
  expect(within(panel).getByText("CT101 Lập trình")).toBeInTheDocument();
  expect(columns(panel)).toEqual([...who, "Học phần chưa đăng ký"]);
  expect(within(panel).queryByRole("link", { name: "900031" })).not.toBeInTheDocument();
});

// One course a line against the right edge, the courses outside the plan named like the others.
it.each([
  [/^Thiếu học phần bắt buộc: 200 SV/, "Thiếu học phần bắt buộc", "Học phần chưa đăng ký", ["CT101 Lập trình", "CT102 Cơ sở dữ liệu"]],
  [/^Nợ bắt buộc chưa đăng ký lại: 12 SV/, "Nợ bắt buộc chưa đăng ký lại", "Học phần nợ chưa đăng ký lại", ["CT201 Toán rời rạc"]],
  [/^Có học phần ngoài kế hoạch kỳ: 90 SV/, "Có học phần ngoài kế hoạch kỳ", "Học phần ngoài kế hoạch", ["QP1 Quốc phòng", "TC2 Thể chất 2"]],
])("lists the courses behind %s one a line", async (button, title, header, courses) => {
  api();
  mount();
  await click(button);
  const panel = await drawer();
  expect(await within(panel).findByText(courses[0]!)).toBeInTheDocument();
  for (const course of courses) expect(within(panel).getByText(course)).toBeInTheDocument();
  expect(within(panel).getByText(title)).toBeInTheDocument();
  expect(within(panel).getByRole("columnheader", { name: header })).toHaveStyle({ textAlign: "right" });
});

it("reads the warnings of the term being viewed, an early screening included, and opens its lists", async () => {
  api();
  mount();
  expect(await screen.findByText("Cảnh báo học tập · HK01 2026-2027")).toBeInTheDocument();
  fireEvent.focus(screen.getByRole("button", { name: "Đánh giá đầu kỳ" }));
  expect(await screen.findByText(/Kỳ HK01 2026-2027 chưa chốt điểm khi chạy/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Vi phạm: 76 SV, mở danh sách" }));
  const panel = await drawer();
  // A list of one level shows that level.
  expect(await within(panel).findByRole("link", { name: "900011" })).toBeInTheDocument();
  expect(within(panel).getByText("2 / 771 SV được đánh giá = 0,3%")).toBeInTheDocument();
  expect(columns(panel)).toEqual([...who, "Mức cảnh báo"]);
  expect(within(panel).getAllByRole("cell", { name: "Vi phạm" })).toHaveLength(2);
  stayed();
});

it("adds up the two levels behind the warned students tile", async () => {
  api();
  mount();
  await click("SV cảnh báo (từ mức Nguy cơ): mở danh sách");
  const panel = await drawer();
  expect(await within(panel).findByText("3 / 771 SV được đánh giá = 0,4%")).toBeInTheDocument();
  expect(within(panel).getByText("Tất cả (3)")).toBeInTheDocument();
  expect(within(panel).getByText("Nguy cơ (1)")).toBeInTheDocument();
  expect(columns(panel)).toEqual([...who, "Mức cảnh báo", "Lý do"]);
  fireEvent.click(within(panel).getByText("Vi phạm (2)"));
  await waitFor(() => expect(within(panel).queryByRole("link", { name: "900013" })).not.toBeInTheDocument());
  expect(within(panel).getByRole("link", { name: "900011" })).toBeInTheDocument();
});

it("shows how an average was computed", async () => {
  const calls = api();
  mount();
  await click("GPA trung bình (hệ 4): mở danh sách");
  const panel = await drawer();
  expect(await within(panel).findByText("GPA học kỳ trung bình 2.5, tính trên 2 SV có số liệu")).toBeInTheDocument();
  expect(within(panel).getByText("GPA tích lũy trung bình 2, tính trên 3 SV có số liệu")).toBeInTheDocument();
  expect(calls).toContain("/api/v1/reports/statistics/students?academic_term_id=11&metric=enrollment%3Aactive");
});

it("opens the students behind an average of the trend table", async () => {
  api();
  mount();
  fireEvent.click(await screen.findByText("Bảng số liệu theo học kỳ"));
  await click("GPA học kỳ HK02 25-26: 2.18, mở danh sách");
  expect(await within(await drawer()).findByText("GPA học kỳ trung bình 2.5, tính trên 2 SV có số liệu")).toBeInTheDocument();
  stayed();
});



it("opens the students of a criterion level of the warning term", async () => {
  api();
  mount();
  fireEvent.click(await screen.findByText("Bảng số liệu theo tiêu chí"));
  fireEvent.click(await screen.findByRole("button", { name: "58" }));
  expect(await within(await drawer()).findByText("Không đăng ký học phần: mức 4")).toBeInTheDocument();
  expect(columns(await drawer())).toEqual([...who, "Lý do"]);
});

// The right chart goes by each criterion's own level, so the reason names that level, not the overall one.
it("lists a criterion level with that criterion as the reason", async () => {
  studentsOf["warning_criterion:TERM_GPA:3"] = [listed("900061", { warning_level: 4 })];
  api({ ...dashboard, warnings: results });
  mount();
  fireEvent.click(await screen.findByText("Bảng số liệu theo tiêu chí"));
  fireEvent.click(await screen.findByRole("button", { name: "11" }));
  const panel = await drawer();
  expect(await within(panel).findByRole("link", { name: "900061" })).toBeInTheDocument();
  expect(columns(panel)).toEqual([...who, "Lý do", "GPA học kỳ"]);
  expect(within(panel).getByRole("cell", { name: "TB học kỳ: Nguy cơ" })).toBeInTheDocument();
  expect(within(panel).queryByRole("cell", { name: /Vi phạm/ })).not.toBeInTheDocument();
  fireEvent.focus(within(screen.getByText("Tiêu chí đưa sinh viên lên từng mức").closest(".ant-card") as HTMLElement).getAllByRole("button", { name: "Giải thích" })[0]!);
  expect(await screen.findByText("Đếm theo mức của từng tiêu chí, không theo mức chung của SV; một SV có thể được đếm ở nhiều tiêu chí.")).toBeInTheDocument();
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
  // One bar a cohort: the students without a specialization are added to the rest.
  expect(screen.queryByText(/chung \+ chuyên ngành/)).not.toBeInTheDocument();
  expect(screen.getByText(/57,8% khung · 168 SV/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "DHCQ2023, 0–<30 TC: 2 SV, mở danh sách" })).toBeInTheDocument();
  const band = screen.getByRole("button", { name: "DHCQ2023, 90–<120 TC: 119 SV, mở danh sách" });
  fireEvent.mouseEnter(band);
  expect(await screen.findByRole("tooltip")).toHaveTextContent("90–<120 TC: 119 SV (70,8%)");
  fireEvent.click(band);
  const panel = await drawer();
  expect(await within(panel).findByText("1 / 168 SV của nhóm = 0,6%")).toBeInTheDocument();
  expect(calls).toContain("/api/v1/reports/curriculum/students?academic_term_id=11&program_code=CQ23CT-PM&cohort_id=3&metric=credits%3A90");
  expect(columns(panel)).toEqual([...who, "TC tính vào khung"]);
  stayed();
});

it("names the students of a cohort without a specialization and lists them", async () => {
  const calls = api();
  mount();
  // A cohort that has not split into specializations yet has nobody to single out.
  expect((await screen.findAllByLabelText(/chưa có chuyên ngành, mở danh sách/)).map((link) => link.textContent)).toEqual(["6 chưa có chuyên ngành"]);
  fireEvent.click(screen.getByLabelText("DHCQ2023: 6 SV chưa có chuyên ngành, mở danh sách"));
  const panel = await drawer();
  expect(await within(panel).findByRole("link", { name: "900043" })).toBeInTheDocument();
  expect(within(panel).getByText("DHCQ2023 · chưa có chuyên ngành")).toBeInTheDocument();
  expect(columns(panel)).toEqual([...who, "TC tính vào khung"]);
  expect(calls).toContain("/api/v1/reports/curriculum/students?academic_term_id=11&cohort_id=3&metric=scope%3ACOMMON");
});

it("opens a heatmap cell with the students who completed the block and who did not", async () => {
  api();
  mount();
  await click(/^Khối A6 .* 106\/168 SV hoàn thành/);
  const panel = await drawer();
  expect(await within(panel).findByText("106/168 SV hoàn thành · tiến độ TB 89% · TC trung bình 17,7/20")).toBeInTheDocument();
  expect(within(panel).getByText("Tất cả (3)")).toBeInTheDocument();
  expect(within(panel).getByText("Chưa hoàn thành (2)")).toBeInTheDocument();
  expect(within(panel).getByText("Hoàn thành (1)")).toBeInTheDocument();
  expect(columns(panel)).toEqual([...who, "Nhóm", "TC của khối"]);
  fireEvent.click(within(panel).getByText("Hoàn thành (1)"));
  await waitFor(() => expect(columns(panel)).toEqual([...who, "TC của khối"]));
});

it("lists the students behind a number of the cohort comparison", async () => {
  const calls = api();
  mount();
  await click("DHCQ2023, kỳ 4: 55.6 TC, 168 SV, mở danh sách");
  const panel = await drawer();
  expect(await within(panel).findByText("TC tính vào khung trung bình 55.5 · phần chung 62.5% · 2 SV")).toBeInTheDocument();
  expect(calls).toContain("/api/v1/curriculum-progress/cohort-comparison/students?semester=4&cohort_code=DHCQ2023");
  expect(columns(panel)).toEqual([...who, "Đọc ở kỳ", "TC tính vào khung", "TC phần chung"]);
});

it("compares cohorts by the average common-part completion and names the credits it requires", async () => {
  api();
  mount("/?program=CQ23CT-PM");
  fireEvent.click(await screen.findByText("% hoàn thành phần chung TB"));
  fireEvent.focus(within(screen.getByText("So sánh khóa tại cùng kỳ thứ N").closest(".ant-card") as HTMLElement).getAllByRole("button", { name: "Giải thích" })[0]!);
  expect(await screen.findByText(/Phần chung của khung gồm 81 TC; % là TC phần chung đã tích lũy trung bình trên 81 TC\./)).toBeInTheDocument();
  expect(screen.getByRole("cell", { name: /68 %/ })).toBeInTheDocument();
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
  // A row a cohort; a block of the specializations counts only the students it applies to.
  expect(within(table).getAllByRole("rowheader").map((cell) => cell.textContent)).toEqual(["DHCQ2023", "DHCQ2024"]);
  expect(within(table).getByText("89%")).toBeInTheDocument();
  expect(within(table).getByRole("button", { name: /Khối A6 .* 106\/168 SV hoàn thành · tiến độ TB 89%/ })).toBeInTheDocument();
  expect(within(table).getByRole("button", { name: /Khối B2 .* 0\/162 SV hoàn thành · tiến độ TB 21%/ })).toBeInTheDocument();
  fireEvent.click(screen.getByText("% SV hoàn thành"));
  expect(within(table).getByText("63%")).toBeInTheDocument();
  expect(within(table).queryByText("89%")).not.toBeInTheDocument();
  expect(within(table).getAllByText("—").length).toBe(1);
  fireEvent.click(screen.getByRole("button", { name: /20TN0002 — Toán rời rạc · kỳ 2 · 19 chưa học: 113 SV/ }));
  const panel = await drawer();
  expect(await within(panel).findByRole("link", { name: "900043" })).toBeInTheDocument();
  expect(within(panel).getByText("Chưa đạt 20TN0002 — Toán rời rạc")).toBeInTheDocument();
  expect(columns(panel)).toEqual([...who, "Đã học ở kỳ"]);
});

it("opens the warning results of the filtered class by its code", async () => {
  api();
  mount("/?class=30");
  await screen.findByText("Lớp CTK46A", { exact: false }).catch(() => undefined);
  await click("SV cảnh báo (từ mức Nguy cơ): mở danh sách");
  const panel = await drawer();
  await waitFor(() => expect(within(panel).getByRole("link", { name: "Mở trang Cảnh báo học tập" })).toHaveAttribute("href", "/canh-bao-hoc-tap?year=5&term=13&class=CTK46A"));
  fireEvent.click(within(panel).getByRole("button", { name: /close/i }));
  await click("Mở kết quả đánh giá");
  expect(screen.getByTestId("location")).toHaveTextContent("/canh-bao-hoc-tap?year=5&term=13&class=CTK46A");
});

it("returns to the spot a number was clicked on when its list is closed", async () => {
  // The app scrolls its main area; a visit to a student's page loses that position.
  const main = document.body.appendChild(Object.assign(document.createElement("main"), { className: "admin-main" }));
  Object.defineProperty(main, "scrollTop", { writable: true, value: 640 });
  api();
  mount();
  await click("Tổng số sinh viên: mở danh sách");
  const panel = await drawer();
  main.scrollTop = 0;
  fireEvent.click(within(panel).getByRole("button", { name: /close/i }));
  await waitFor(() => expect(main.scrollTop).toBe(640));
  main.remove();
});
it("keeps only who is on a headcount list, with the status where it differs", async () => {
  api();
  mount();
  await click("Sinh viên hiện còn học: mở danh sách");
  let panel = await drawer();
  expect(await within(panel).findByRole("link", { name: "900021" })).toBeInTheDocument();
  expect(columns(panel)).toEqual(who);
  // The title is the header of the panel, said once.
  expect(within(panel).getAllByText("Sinh viên hiện còn học")).toHaveLength(1);
  expect(within(panel).queryByText("Đối chiếu số liệu")).not.toBeInTheDocument();
  fireEvent.click(within(panel).getByRole("button", { name: /close/i }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await click("Tổng số sinh viên: mở danh sách");
  panel = await drawer();
  expect(columns(panel)).toEqual([...who, "Trạng thái"]);
});

it("leaves out the group column when everyone on the list is in the same group", async () => {
  api();
  const load = globalThis.fetch;
  vi.stubGlobal("fetch", (input: RequestInfo | URL) => String(input).includes("COMPLETED") && !String(input).includes("INCOMPLETE")
    ? Promise.resolve(response({ metric: "block:A6:COMPLETED", items: [] }))
    : load(input));
  mount();
  await click(/^Khối A6 .* 106\/168 SV hoàn thành/);
  const panel = await drawer();
  expect(await within(panel).findByText("Hoàn thành (0)")).toBeInTheDocument();
  expect(columns(panel)).toEqual([...who, "TC của khối"]);
});