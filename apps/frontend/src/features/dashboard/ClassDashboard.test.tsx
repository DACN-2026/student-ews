import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ClassDashboard from "./ClassDashboard";

const bucket = (metric: string, label: string, students: number) => ({ key: metric.split(":")[1] ?? metric, label, metric, students });
const snapshot = {
  academic_term_id: 13, year_study: "2026-2027", term_code: "HK01", cohort_id: 0, cohort_code: "", student_class_id: 31, class_code: "CTK47A",
  specialization_id: 0, specialization_code: "", program_code: "", generated_at: "2026-11-07T02:00:00Z", scores_finalized: true, latest_finalized_term: null,
  sources: { students: null, course_registrations: "2026-11-01T08:00:00Z", term_results: null, conduct_scores: null, student_decisions: null, warning_run: "2026-11-06T08:00:00Z" },
  enrollment: { total: bucket("enrollment:all", "Tổng sinh viên", 3), active: bucket("enrollment:active", "Đang học", 2), inactive: bucket("enrollment:inactive", "Không còn học", 1), statuses: [], specializations: [] },
  academic: { with_result: 0, average_term_gpa_4: null, average_cumulative_gpa_4: null, classifications: [], term_gpa_bands: [], cumulative_gpa_bands: [], credit_bands: [] },
  conduct: { with_score: 0, average_score: null, ranks: [] },
  registration: { registered_credits: 0, passed_credits: 0, unfinished_credits: 0, statuses: [], top_unfinished: [] },
  warning: { run: { id: 1, created_at: "2026-11-06T08:00:00Z", criteria_set_code: "QC", criteria_set_name: "QC", scores_finalized: true }, levels: [], reviews: [], official_warnings: bucket("official_warning", "Có quyết định cảnh báo học vụ", 0), criteria: [], decisions: [] },
  data_issues: [], by_class: [],
};
const report = (term: number, year: string, code: string, extra: Record<string, unknown> = {}) => ({ ...snapshot, academic_term_id: term, year_study: year, term_code: code, ...extra });
const results = report(11, "2025-2026", "HK02", {
  academic: { with_result: 2, average_term_gpa_4: 2.4, average_cumulative_gpa_4: 2.2, classifications: [], term_gpa_bands: [],
    cumulative_gpa_bands: [bucket("cumulative_gpa:FAIR", "Khá", 1), bucket("cumulative_gpa:WEAK", "Yếu", 1), bucket("cumulative_gpa:NONE", "Chưa có GPA tích lũy", 0)],
    credit_bands: [bucket("credits:Y2", "Năm hai (35–69 TC)", 2), bucket("credits:NONE", "Chưa có TC tích lũy", 0)] },
  conduct: { with_score: 2, average_score: 71.5, ranks: [] },
});
const warnings = report(13, "2026-2027", "HK01", {
  warning: { ...snapshot.warning, run: { ...snapshot.warning.run, scores_finalized: false }, levels: [bucket("warning:4", "Vi phạm", 1), bucket("warning:3", "Nguy cơ", 0), bucket("warning:0", "An toàn", 1)], reviews: [bucket("review:PENDING", "Chờ xem xét", 1)] },
});
const student = (id: string, name: string, tier: string, reasons: { key: string; label: string; detail: string }[]) => ({
  student_id: id, name, tier, term_gpa_4: 1.5, cumulative_gpa_4: 1.9, cumulative_credits: 40, conduct_score: 70, registered_credits: 15,
  plan_status: "NEEDS_ATTENTION", curriculum_status: "", warning_level: 4, warning_review_status: "PENDING", reasons,
});
const term = (id: number, year: number, code: string) => ({ academic_term_id: id, academic_year_id: year, year_study: year === 4 ? "2025-2026" : "2026-2027", term_code: code });
const dashboard = {
  academic_year_id: 5, snapshot: { ...snapshot, scores_finalized: false }, result_term: term(11, 4, "HK02"), results, warning_term: term(13, 5, "HK01"), warnings,
  plan: { term_has_data: true, checked: 3, short: 1, counts: { NEEDS_ATTENTION: 1, ON_TRACK: 2 } },
  reasons: { missing_mandatory: 1, short_groups: 0, outstanding_debts: 1, out_of_plan: 0 },
  curriculum: { active: 3, evaluated: 0, completed: 0, statuses: [] },
  students: [
    student("2312001", "Cần Gặp", "URGENT", [{ key: "WARNING", label: "Mức cảnh báo học tập từ Nguy cơ", detail: "mức vi phạm, chờ xem xét" }, { key: "OUTSTANDING_DEBT", label: "Nợ học phần bắt buộc chưa đăng ký lại", detail: "20CT1201, 20CT2202, 20CT2203, 20CT3106D" }]),
    student("2312003", "Cần Nhắc", "REMIND", [{ key: "WEAK_ACADEMIC", label: "GPA tích lũy dưới 2,0", detail: "GPA TL 1,9" }]),
    { ...student("2312002", "Ổn Định", "", []), warning_level: 0 },
  ],
  trends: [],
};
const assignment = (classId: number, code: string, yearId: number) => ({
  id: classId, account_id: 2, student_class_id: classId, academic_year_id: yearId, created_at: "2026-09-01T00:00:00Z", username: "gv", full_name: "GV",
  is_active: true, has_advisor_role: true, class_code: code, class_name: code, academic_year_code: "2026-2027",
});
const response = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

const listed = (id: string) => ({
  student_id: id, name: "Cần Gặp", class_code: "CTK47A", specialization_code: "PM", active: true, status: "Đang học", classification: "Yếu",
  term_gpa_4: 1.5, cumulative_gpa_4: 1.9, conduct_score: 70, registered_credits: 15, unfinished_credits: 0, warning_level: 4, detail: "", warning_criteria: ["TERM_GPA:4"],
});
const planned = (id: string, status: string) => ({
  student_id: id, class_code: "CTK47A", name: `SV ${id}`, study_status: "Đang học", active: true, study_program_code: "CQ22CT-PM",
  plan_status: "FOUND", plan_code: "KH", registered: true, course_count: 0, credits: 0, plan_credits: 15, out_of_plan: 0, out_of_plan_courses: [],
  missing_mandatory: [], completed_earlier: [], short_groups: [], outstanding_debts: [], status,
});
function api(assigned = [assignment(32, "CTK47B", 5), assignment(31, "CTK47A", 5), assignment(20, "CTK46A", 4)]) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const path = new URL(url, "http://localhost").pathname;
    const catalog = (items: unknown[]) => response({ items, pagination: { page: 1, page_size: 100, total_count: items.length } });
    if (path.endsWith("/academic-terms/current")) return response({ item: { id: 13, academic_year_id: 5, code: "HK01" } });
    if (path.endsWith("/academic-years")) return catalog([{ id: 5, code: "2026-2027" }]);
    if (path.endsWith("/academic-terms")) return catalog([{ id: 13, academic_year_id: 5, code: "HK01" }]);
    if (path.endsWith("/assignments")) return response(assigned);
    const metric = new URL(url, "http://localhost").searchParams.get("metric");
    if (path.endsWith("/reports/statistics/students")) return response({ metric, items: metric === "warning:3" ? [] : [listed("2312001")] });
    if (path.endsWith("/course-registrations/progress")) return response({
      student_class_id: 31, class_code: "CTK47A", academic_term_id: 13, year_study: "2026-2027", term_code: "HK01", term_has_data: true, counts: {},
      items: [planned("2312001", "NEEDS_ATTENTION"), planned("2312002", "NOT_REGISTERED"), planned("2312003", "ON_TRACK")],
    });
    return response(dashboard);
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
    <Route path="/" element={<ClassDashboard />} />
    <Route path="*" element={<Location />} />
  </Routes></MemoryRouter></ConfigProvider></QueryClientProvider>);
}
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

it("opens the first class assigned in the year and names the result and warning terms of a term not finalized", async () => {
  const calls = api();
  mount();
  expect(await screen.findByText("Cần Gặp")).toBeInTheDocument();
  expect(calls).toContain("/api/v1/dashboard/class?student_class_id=31&academic_term_id=13");
  expect(screen.getByText("Kỳ chốt gần nhất")).toBeInTheDocument();
  expect(screen.getByText("Đầu kỳ")).toBeInTheDocument();
  expect(screen.queryByText("Theo số TC tích lũy · HK02 2025-2026")).not.toBeInTheDocument();
  expect(screen.getByText("Sinh viên cần quan tâm (2)")).toBeInTheDocument();
  expect(screen.getByText("66,7% SV hiện còn học · 1 cần xử lý ngay · 1 cần nhắc nhở · 0 theo dõi")).toBeInTheDocument();
  // Short details read in the tag; a long course list waits in the tooltip.
  expect(screen.getByText("Mức cảnh báo học tập từ Nguy cơ: mức vi phạm, chờ xem xét")).toBeInTheDocument();
  expect(screen.getByText("Nợ học phần bắt buộc chưa đăng ký lại")).toBeInTheDocument();
  expect(screen.getByText("GPA tích lũy dưới 2,0: GPA TL 1,9")).toBeInTheDocument();
  expect(screen.queryByText("Ổn Định")).not.toBeInTheDocument();
});

it("centres short values and keeps names and reasons on the left", async () => {
  api();
  mount();
  const row = (await screen.findByText("Cần Gặp")).closest("tr")!;
  const cells = within(row).getAllByRole("cell");
  // MSSV, name, group, reasons, GPA, credits, warning level, conduct score.
  expect(cells[4]).toHaveTextContent("1.90");
  for (const index of [2, 4, 5, 6, 7]) expect(cells[index]).toHaveStyle({ textAlign: "center" });
  for (const index of [0, 1, 3]) expect(cells[index]).not.toHaveStyle({ textAlign: "center" });
  expect(cells[5]).toHaveClass("col-nowrap");
});

it("filters a priority group and every student, keeping the choice in the URL", async () => {
  const calls = api();
  mount("/?year=5&term=13&class=32&group=URGENT");
  expect(await screen.findByText("Sinh viên cần quan tâm (1)")).toBeInTheDocument();
  expect(calls).toContain("/api/v1/dashboard/class?student_class_id=32&academic_term_id=13");
  expect(screen.queryByText("Cần Nhắc")).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("Tất cả SV (3)"));
  expect(await screen.findByText("Ổn Định")).toBeInTheDocument();
  expect(screen.getByText("Sinh viên hiện còn học (3)")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sinh viên hiện còn học: mở danh sách" })).not.toHaveTextContent(/trạng thái mới nhất/);
});

it("opens a GPA band of the class beside the dashboard, at the result term", async () => {
  const calls = api();
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Yếu: 1 SV, mở danh sách" }));
  const panel = await screen.findByRole("dialog");
  expect(await within(panel).findByText("1 / 2 SV có GPA tích lũy = 50%")).toBeInTheDocument();
  expect(within(panel).getByText("HK02 2025-2026 · Lớp CTK47A")).toBeInTheDocument();
  expect(within(panel).getByRole("link", { name: "Mở trong Báo cáo" })).toHaveAttribute("href", "/bao-cao?year=4&term=11&class=31&metric=cumulative_gpa%3AWEAK");
  expect(calls).toContain("/api/v1/reports/statistics/students?academic_term_id=11&student_class_id=31&metric=cumulative_gpa%3AWEAK");
});

it("lists the students behind the registration shortfall of the class", async () => {
  api();
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Đăng ký thiếu theo kế hoạch: mở danh sách" }));
  const panel = await screen.findByRole("dialog");
  expect(await within(panel).findByText("2 / 3 SV đã có dữ liệu đăng ký = 66,7%")).toBeInTheDocument();
  expect(within(panel).queryByRole("link", { name: "2312003" })).not.toBeInTheDocument();
});

it("opens the pending warning reviews of the term being viewed", async () => {
  api();
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "SV cảnh báo (từ mức Nguy cơ): mở danh sách" }));
  const panel = await screen.findByRole("dialog");
  expect(await within(panel).findByText("1 / 2 SV được đánh giá = 50%")).toBeInTheDocument();
  expect(within(panel).getByRole("link", { name: "Mở trang Cảnh báo học tập" })).toHaveAttribute("href", "/canh-bao-hoc-tap?year=5&term=13&class=CTK47A&review=PENDING");
});

it("lays out the class like the faculty dashboard: both GPA bands and the warning section", async () => {
  const calls = api();
  mount();
  expect(await screen.findByText("Phân bố học lực · HK02 2025-2026")).toBeInTheDocument();
  expect(screen.getByText("Theo GPA học kỳ")).toBeInTheDocument();
  expect(screen.queryByText(/Hoàn thành khung CTĐT CDIO/)).not.toBeInTheDocument();
  expect(calls.some((url) => url.includes("/dashboard/curriculum"))).toBe(false);
  expect(screen.getByText("Cảnh báo học tập · HK01 2026-2027")).toBeInTheDocument();
  expect(screen.getByText("Tiêu chí đưa sinh viên lên từng mức")).toBeInTheDocument();
  expect(screen.getByText("Tỷ lệ các mức cảnh báo theo học kỳ")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Mở kết quả đánh giá" }));
  expect(screen.getByTestId("location")).toHaveTextContent("/canh-bao-hoc-tap?year=5&term=13&class=CTK47A");
});

it("offers the assigned classes in every academic year", async () => {
  const calls = api();
  mount("/?year=3&term=99");
  await waitFor(() => expect(calls).toContain("/api/v1/dashboard/class?student_class_id=20&academic_term_id=99"));
  expect(screen.queryByText(/Chưa được phân công lớp/)).not.toBeInTheDocument();
});

it("tells an advisor without any class", async () => {
  api([]);
  mount();
  expect(await screen.findByText("Chưa được phân công lớp. Liên hệ Quản trị hệ thống để được phân công.")).toBeInTheDocument();
});
