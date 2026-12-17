import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import RegistrationProgressPage from "./RegistrationProgressPage";

const student = (overrides = {}) => ({
  student_id: "900001", name: "Đúng Tiến Độ", class_code: "CTK46A", study_status: "Còn học", active: true, study_program_code: "CQ22CT-PM",
  plan_status: "OK", plan_code: "KH-HK01", registered: true, course_count: 5, credits: 16, plan_credits: 16, out_of_plan: 0, out_of_plan_courses: [],
  missing_mandatory: [], completed_earlier: [], short_groups: [], outstanding_debts: [], program_ended: false, curriculum_short_groups: [], status: "ON_TRACK", ...overrides,
});
const report = (overrides = {}) => ({
  student_class_id: 30, class_code: "CTK46A", academic_term_id: 20, year_study: "2026-2027", term_code: "HK01",
  term_has_data: true, completed: 0,
  counts: { NOT_REGISTERED: 1, NEEDS_ATTENTION: 1, ON_TRACK: 1 },
  items: [
    student({ student_id: "900002", name: "Chưa Đăng Ký", registered: false, course_count: 0, credits: 0, status: "NOT_REGISTERED" }),
    student({
      student_id: "900003", name: "Thiếu Môn", credits: 10, out_of_plan: 1, status: "NEEDS_ATTENTION",
      missing_mandatory: [{ course_code: "20CT3001", course_name: "Cơ sở dữ liệu", credits: 4, registered_in: [] }],
      short_groups: [{ code: "GENERAL", name: "Tự chọn", minimum_credits: 6, registered_credits: 3, status: "SHORT", passed_earlier: [] }],
      outstanding_debts: [{ course_code: "20CT2001", course_name: "Lập trình", credits: 3, plan_rule: "MANDATORY", retaking: false, attempts: [{ year_study: "2025-2026", term_code: "HK02", result_status: "FAILED" }] }],
    }),
    student(),
  ],
  ...overrides,
});
const response = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

function api(body: unknown) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const path = new URL(url, "http://localhost").pathname;
    const catalog = (items: unknown[]) => response({ items, pagination: { page: 1, page_size: 100, total_count: items.length } });
    if (path.endsWith("/academic-terms/current")) return response({ item: { id: 20, academic_year_id: 10, code: "HK01" } });
    if (path.endsWith("/academic-years")) return catalog([{ id: 10, code: "2026-2027" }]);
    if (path.endsWith("/academic-terms")) return catalog([{ id: 20, academic_year_id: 10, code: "HK01" }]);
    if (path.endsWith("/student-classes")) return catalog([{ id: 30, code: "CTK46A" }]);
    return response(body);
  });
  return calls;
}
function Arrival() {
  return <output data-testid="arrival">{JSON.stringify(useLocation().state)}</output>;
}
function mount(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><ConfigProvider theme={{ token: { motion: false } }}><MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/tien-do-dang-ky" element={<RegistrationProgressPage />} />
    <Route path="/dang-ky-hoc-phan/:studentId/:termId?" element={<Arrival />} />
  </Routes></MemoryRouter></ConfigProvider></QueryClientProvider>);
}
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

it("checks every class until one is picked, and names each student's class", async () => {
  const calls = api(report({ student_class_id: 0, class_code: "" }));
  mount("/tien-do-dang-ky");
  expect(await screen.findByText("Chưa Đăng Ký")).toBeInTheDocument();
  const request = new URL(calls.find((url) => url.includes("/progress"))!, "http://localhost");
  expect(Object.fromEntries(request.searchParams)).toEqual({ academic_term_id: "20" });
  expect(screen.getByRole("columnheader", { name: "Lớp" })).toBeInTheDocument();
  expect(screen.getAllByRole("cell", { name: "CTK46A" })).toHaveLength(3);
});

it("checks the class in the current term and filters by status", async () => {
  const calls = api(report());
  mount("/tien-do-dang-ky?class=30");
  expect(await screen.findByText("Chưa Đăng Ký")).toBeInTheDocument();
  const request = new URL(calls.find((url) => url.includes("/progress"))!, "http://localhost");
  expect(Object.fromEntries(request.searchParams)).toEqual({ student_class_id: "30", academic_term_id: "20" });
  expect(screen.getByText("1 môn bắt buộc")).toBeInTheDocument();
  expect(screen.getByText("1 nhóm tự chọn")).toBeInTheDocument();
  expect(screen.getByText("1 ngoài kế hoạch")).toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: "Lớp" })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "900002" })).toHaveAttribute("href", "/dang-ky-hoc-phan/900002");
  expect(screen.getByRole("link", { name: "900003" })).toHaveAttribute("href", "/dang-ky-hoc-phan/900003/20");

  fireEvent.click(screen.getByText("Cần xem (1)"));
  await waitFor(() => expect(screen.queryByText("Chưa Đăng Ký")).not.toBeInTheDocument());
  expect(screen.getByText("Thiếu Môn")).toBeInTheDocument();
  expect(screen.queryByText("Đúng Tiến Độ")).not.toBeInTheDocument();
});

it("warns that a term without imported registrations concludes nothing", async () => {
  api(report({ term_has_data: false, counts: { NO_DATA: 1 }, items: [student({ registered: false, status: "NO_DATA" })] }));
  mount("/tien-do-dang-ky?class=30");
  expect(await screen.findByText(/chưa có dữ liệu đăng ký nào được nhập/)).toBeInTheDocument();
});

it("sends a student's page the way back to this filtered list", async () => {
  api(report());
  mount("/tien-do-dang-ky?class=30");
  fireEvent.click(await screen.findByRole("link", { name: "900003" }));
  expect(JSON.parse(screen.getByTestId("arrival").textContent!)).toEqual({ back: { to: "/tien-do-dang-ky?class=30", label: "Tiến độ đăng ký" } });
});

it("says there is no plan instead of an unexplained dash", async () => {
  api(report({ counts: { UNDETERMINED: 1 }, items: [student({ plan_credits: null, plan_status: "NO_PLAN", status: "UNDETERMINED" })] }));
  mount("/tien-do-dang-ky?class=30");
  expect(await screen.findByText("Chưa có kế hoạch")).toBeInTheDocument();
  expect(screen.queryByText(/ \/ —/)).not.toBeInTheDocument();
});

it("keeps how the list is checked behind an icon instead of under the table", async () => {
  api(report());
  mount("/tien-do-dang-ky?class=30");
  await screen.findByText("Chưa Đăng Ký");
  expect(screen.queryByText(/Danh sách gồm sinh viên hiện thuộc lớp/)).not.toBeInTheDocument();
  fireEvent.focus(screen.getByRole("button", { name: "Giải thích" }));
  expect(await screen.findByText(/Danh sách gồm sinh viên hiện thuộc lớp/)).toBeInTheDocument();
});

it("says what a student past the last semester still lacks and how many are not listed", async () => {
  api(report({ completed: 39, counts: { NOT_REGISTERED: 1 }, items: [student({
    registered: false, course_count: 0, credits: 0, plan_credits: null, plan_status: "NO_PLAN", status: "NOT_REGISTERED", program_ended: true,
    curriculum_short_groups: [{ code: "B2", name: "Kiến thức chuyên ngành", credits: 24, minimum_credits: 25 }],
  })] }));
  mount("/tien-do-dang-ky?class=30");
  expect(await screen.findByText("Chưa có kế hoạch")).toBeInTheDocument();
  expect(screen.queryByText("Quá thời gian chuẩn")).not.toBeInTheDocument();
  expect(screen.getByText("1 nhóm tự chọn")).toBeInTheDocument();
  expect(screen.getByText(/39 sinh viên đã đủ môn và tín chỉ/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /expand row|mở rộng/i }));
  expect(await screen.findByText(/Kiến thức chuyên ngành: 24\/25 TC/)).toBeInTheDocument();
});

it("judges a student past the standard time by debts and elective credits", async () => {
  const late = { plan_credits: null, plan_status: "NO_PLAN", program_ended: true };
  api(report({ counts: { ON_TRACK: 1 }, items: [student({ ...late, student_id: "900009", status: "ON_TRACK" })] }));
  mount("/tien-do-dang-ky?class=30");
  expect(await screen.findByText("Không nợ môn")).toBeInTheDocument();
  expect(screen.getByText("Không nợ môn (1)")).toBeInTheDocument();
  expect(screen.queryByText("Đúng tiến độ")).not.toBeInTheDocument();
});

it("lists for a student past the standard time the courses taken, not passed and not registered again", async () => {
  const debt = (course_code: string, course_name: string) => ({ course_code, course_name, credits: 1, plan_rule: "MANDATORY", retaking: false, attempts: [] });
  api(report({ counts: { NOT_REGISTERED: 1 }, items: [student({
    registered: false, course_count: 0, credits: 0, plan_credits: null, plan_status: "NO_PLAN", status: "NOT_REGISTERED", program_ended: true,
    outstanding_debts: [debt("TC1001D", "Thể chất 1 (Thực hành)"), debt("20CT3106D", "Lập trình Python")],
  })] }));
  mount("/tien-do-dang-ky?class=30");
  expect(await screen.findByText("2 môn")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /expand row|mở rộng/i }));
  expect(await screen.findByText(/TC1001D — Thể chất 1/)).toBeInTheDocument();
  expect(screen.getByText(/20CT3106D — Lập trình Python/)).toBeInTheDocument();
  expect(screen.queryByText(/bắt buộc còn thiếu/)).not.toBeInTheDocument();
  expect(screen.queryByText(/sau học kỳ cuối của CTĐT/)).not.toBeInTheDocument();
});

it("says the school registers the first term instead of calling it optional", async () => {
  api(report({ term_code: "HK01", counts: { NOT_REQUIRED: 1 }, items: [student({ registered: false, course_count: 0, credits: 0, status: "NOT_REQUIRED" })] }));
  mount("/tien-do-dang-ky?class=30");
  expect(await screen.findByText("Trường đăng ký")).toBeInTheDocument();
  expect(screen.getByText("Trường đăng ký (1)")).toBeInTheDocument();
  expect(screen.queryByText(/kỳ hè/)).not.toBeInTheDocument();
});
