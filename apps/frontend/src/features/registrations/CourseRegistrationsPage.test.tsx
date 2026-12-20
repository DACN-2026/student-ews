import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAdminPage } from "../../app/navigation";
import { SessionContext } from "../auth/session";
import { nonAdminSession } from "../auth/testSession";
import CourseRegistrationDetailPage from "./CourseRegistrationDetailPage";
import CourseRegistrationsPage from "./CourseRegistrationsPage";
import StudentRegistrationTerms from "./StudentRegistrationTerms";

const comparisonSummary = { status: "OK", out_of_plan: 0, missing_mandatory: 0, short_groups: 0, credits_differ: 0, review_count: 0 };
const summary = (overrides = {}) => ({
  student_id: "900001", name: "Sinh Viên Mẫu", academic_year_id: 10, academic_term_id: 20, year_study: "2026-2027", term_code: "HK01", class_code: "CTK46A", study_program_code: "CQ22CT-PM",
  course_count: 2, civic_activities: 2, accumulating_credits: 18, non_accumulating_credits: 0, without_score: 2, not_passed: 0, comparison: comparisonSummary, ...overrides,
});
const summaryPage = (items = [summary()]) => ({ items, pagination: { page: 1, page_size: 20, total_count: items.length }, study_programs: ["CQ22CT-PM"] });
const course = (overrides = {}) => ({
  id: 1, student_id: "900001", name: "", academic_year_id: 10, academic_term_id: 20, year_study: "2026-2027", term_code: "HK01", class_code: "CTK46A",
  study_unit_id: "26120CT4201D", schedule_study_unit_id: "26120CT4201D01", course_code: "20CT4201D", course_name: "Thực tập nghề nghiệp", credits: 8,
  curriculum_group_code: "NC", study_program_code: "CQ22CT-PM", is_non_accumulating: false, is_civic_activity: false, result_status: "PENDING",
  plan_status: "IN_PLAN", plan_credits: 8, credits_differ: false, attempt: 1, attempt_total: 1, attempt_kind: "", ...overrides,
});
const termRef = { academic_term_id: 20, year_study: "2026-2027", term_code: "HK01" };
const comparison = (overrides = {}) => ({
  student_id: "900001", status: "OK", terms: [termRef], term: termRef, study_program_code: "CQ22CT-PM", plan_version_id: 5, plan_code: "DHCQ2022-2026-2027-HK01-SOFTWARE",
  items: [
    course({ plan_credits: 6, credits_differ: true }),
    course({ id: 2, course_code: "20CT8888", course_name: "Môn ngoài", plan_status: "OUT_OF_PLAN", plan_credits: null }),
    course({ id: 3, course_code: "SHCD-CK2", course_name: "Sinh hoạt công dân 2", credits: 0, is_civic_activity: true, plan_status: "ACTIVITY", plan_credits: null }),
  ],
  missing_mandatory: [{ course_code: "20CT4202", course_name: "Đồ án tốt nghiệp", credits: 10, registered_in: ["2025-2026/HK02"] }],
  groups: [{ code: "GENERAL", name: "Tự chọn", minimum_credits: 12, registered_credits: 9, status: "SHORT" }],
  credits: { total: 16, accumulating: 16, non_accumulating: 0 }, ...overrides,
});
const studentTerms = (terms = [summary({ comparison: { ...comparisonSummary, review_count: 4 } }), summary({ academic_term_id: 19, year_study: "2025-2026", term_code: "HK02" })]) => ({ student_id: "900001", name: "Sinh Viên Mẫu", class_code: "CTK46A", program_code: "CQ22CT-PM", terms, not_passed: [] as unknown[], unrecorded_results: 0 });
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function api(handler: (url: string, init?: RequestInit) => unknown, currentTerm: unknown = { id: 20, academic_year_id: 10, code: "HK01" }) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    const path = new URL(url, "http://localhost").pathname;
    const catalog = (items: unknown[]) => response({ items, pagination: { page: 1, page_size: 100, total_count: items.length } });
    if (path.endsWith("/academic-terms/current")) return response({ item: currentTerm });
    if (path.endsWith("/academic-years")) return catalog([{ id: 10, code: "2026-2027" }]);
    if (path.endsWith("/academic-terms")) return catalog([{ id: 20, academic_year_id: 10, code: "HK01" }]);
    if (path.endsWith("/student-classes")) return catalog([{ id: 30, code: "CTK46A" }]);
    return response(handler(url, init));
  });
  return calls;
}
function mount(path: string | { pathname: string; state: unknown }, session: typeof nonAdminSession | null = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<SessionContext.Provider value={session}><QueryClientProvider client={client}><ConfigProvider theme={{ token: { motion: false } }}><MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/dang-ky-hoc-phan" element={<CourseRegistrationsPage />} />
    <Route path="/dang-ky-hoc-phan/:studentId/:termId?" element={<CourseRegistrationDetailPage />} />
    <Route path="/tab" element={<StudentRegistrationTerms studentId="900001" />} />
  </Routes></MemoryRouter></ConfigProvider></QueryClientProvider></SessionContext.Provider>);
}
// The page's own list requests; the one-row request only finds which term to open.
const listCalls = (calls: string[]) => calls.filter((url) => url.includes("/term-summaries") && url.includes("page_size=20"));
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

it("shows one row per student term and coverage", async () => {
  const calls = api(() => summaryPage());
  mount("/dang-ky-hoc-phan");
  expect(await screen.findByText("Sinh Viên Mẫu")).toBeInTheDocument();
  expect(screen.getByText("Khớp kế hoạch")).toBeInTheDocument();
  expect(listCalls(calls).every((url) => url.includes("academic_year_id=10") && url.includes("academic_term_id=20"))).toBe(true);
});

it("opens on the newest term that has registrations, even past the current one", async () => {
  const calls = api(() => summaryPage([summary({ academic_term_id: 21, term_code: "HK02" })]));
  mount("/dang-ky-hoc-phan");
  expect(await screen.findByText("Sinh Viên Mẫu")).toBeInTheDocument();
  await waitFor(() => expect(listCalls(calls).length).toBeGreaterThan(0));
  expect(listCalls(calls).every((url) => url.includes("academic_year_id=10&academic_term_id=21"))).toBe(true);
});

it("opens on the current term while nothing is registered", async () => {
  const calls = api(() => summaryPage([]));
  mount("/dang-ky-hoc-phan");
  await waitFor(() => expect(listCalls(calls).length).toBeGreaterThan(0));
  expect(listCalls(calls).every((url) => url.includes("academic_year_id=10&academic_term_id=20"))).toBe(true);
});

it("names each filter, searches first and clears what narrows the list but not the term", async () => {
  const calls = api(() => summaryPage());
  mount("/dang-ky-hoc-phan?year=10&term=20&class=CTK46A&search=900001");
  await screen.findByText("Sinh Viên Mẫu");
  const search = screen.getByLabelText("Tìm sinh viên");
  expect(search.compareDocumentPosition(screen.getByLabelText("Năm học")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  for (const name of ["Năm học", "Học kỳ", "Lớp", "CTĐT"]) expect(screen.getByText(name, { selector: ".ant-select-prefix" })).toBeInTheDocument();
  expect(screen.getByText("1 kết quả")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Xóa lọc" }));
  await waitFor(() => expect(listCalls(calls).at(-1)).toMatch(/search=&.*class_code=&.*academic_year_id=10&academic_term_id=20/));
  expect(search).toHaveValue("");
  expect(screen.queryByRole("button", { name: "Xóa lọc" })).not.toBeInTheDocument();
});

it("lists every term when nothing is registered and no current term is set", async () => {
  const calls = api(() => summaryPage([]), null);
  mount("/dang-ky-hoc-phan");
  await waitFor(() => expect(listCalls(calls).some((url) => !url.includes("academic_term_id"))).toBe(true));
});

it("keeps the all-terms choice from the URL instead of reapplying the current term", async () => {
  const calls = api(() => summaryPage());
  mount("/dang-ky-hoc-phan?year=all");
  await screen.findByText("Sinh Viên Mẫu");
  expect(listCalls(calls).every((url) => !url.includes("academic_term_id"))).toBe(true);
  expect(calls.some((url) => url.includes("/academic-terms/current"))).toBe(false);
});

it("filters by course and returns from a student with the filters kept", async () => {
  const calls = api((url) => url.includes("/terms") ? studentTerms() : url.includes("/comparison") ? comparison() : summaryPage());
  mount("/dang-ky-hoc-phan");
  await screen.findByText("Sinh Viên Mẫu");
  fireEvent.change(screen.getByLabelText("Có học phần"), { target: { value: "20CT4201" } });
  await waitFor(() => expect(listCalls(calls).some((url) => url.includes("course=20CT4201") && url.includes("academic_term_id=20"))).toBe(true));
  fireEvent.click(await screen.findByText("Sinh Viên Mẫu"));
  expect(await screen.findByText("DHCQ2022 · HK01 2026-2027 · Phần mềm", { exact: false })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "Danh sách đăng ký" }));
  expect(await screen.findByLabelText("Có học phần")).toHaveValue("20CT4201");
});

it("shows the term panel with review items and hides civic activities until asked", async () => {
  const calls = api((url) => url.includes("/terms") ? studentTerms() : comparison());
  mount("/dang-ky-hoc-phan/900001/20");
  expect(await screen.findByText("Thực tập nghề nghiệp")).toBeInTheDocument();
  expect(screen.getByText(/900001 · Sinh Viên Mẫu/)).toBeInTheDocument();
  expect(screen.getByText("8 (kế hoạch 6)")).toBeInTheDocument();
  expect(screen.getByText("Ngoài kế hoạch", { selector: ".ant-tag" })).toBeInTheDocument();
  expect(screen.getByText(/Đồ án tốt nghiệp.*Đã đăng ký ở 2025-2026\/HK02/)).toBeInTheDocument();
  expect(screen.getByText("Chưa đủ trong kỳ")).toBeInTheDocument();
  expect(screen.queryByText("Sinh hoạt công dân 2")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("switch", { name: "Hiện sinh hoạt công dân" }));
  expect(await screen.findByText("Sinh hoạt công dân 2")).toBeInTheDocument();
  expect(screen.getByText("Không áp dụng")).toBeInTheDocument();
  expect(calls.some((url) => url.includes("/comparison?academic_term_id=20"))).toBe(true);
});

it("offers the change history to the administrator only", async () => {
  api((url) => url.includes("/terms") ? studentTerms() : comparison());
  mount("/dang-ky-hoc-phan/900001/20", nonAdminSession);
  expect(await screen.findByText("Thực tập nghề nghiệp")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Lịch sử" })).not.toBeInTheDocument();
});

it("shows results, attempts and the courses not yet passed", async () => {
  api((url) => url.includes("/terms")
    ? { ...studentTerms(), not_passed: [
      { course_code: "20CT3103D", course_name: "Bắt buộc chưa đạt", credits: 4, plan_rule: "MANDATORY", retaking: false, attempts: [{ year_study: "2024-2025", term_code: "HK02", result_status: "ABSENT" }] },
      { course_code: "20CT3108D", course_name: "Tự chọn đang học lại", credits: 3, plan_rule: "GROUP_CHOICE", retaking: true, attempts: [{ year_study: "2024-2025", term_code: "HK01", result_status: "ABSENT" }, { year_study: "2026-2027", term_code: "HK01", result_status: "PENDING" }] },
    ] }
    : comparison({ missing_mandatory: [], groups: [], items: [
      course({ result_status: "FAILED", attempt: 1, attempt_total: 2 }),
      course({ id: 2, course_code: "20CT2203", course_name: "Môn học lại", result_status: "PASSED", plan_status: "REPEAT", plan_credits: null, attempt: 2, attempt_total: 2, attempt_kind: "RETAKE" }),
      course({ id: 3, course_code: "20CT2102", course_name: "Môn cải thiện", result_status: "PASSED", plan_status: "REPEAT", plan_credits: null, attempt: 2, attempt_total: 2, attempt_kind: "IMPROVEMENT" }),
    ] }));
  mount("/dang-ky-hoc-phan/900001/20");
  expect(await screen.findByText("Học phần chưa đạt (2)")).toBeInTheDocument();
  expect(screen.getByText("Bắt buộc", { selector: ".ant-tag" })).toBeInTheDocument();
  expect(screen.getByText("2024-2025/HK01: Vắng thi → 2026-2027/HK01: Chưa có điểm")).toBeInTheDocument();
  expect(screen.getByText("Đang học lại")).toBeInTheDocument();
  expect(await screen.findByText("Rớt", { selector: ".ant-tag" })).toBeInTheDocument();
  expect(screen.getByText("Học lại", { selector: ".ant-tag" })).toBeInTheDocument();
  expect(screen.getByText("Học cải thiện", { selector: ".ant-tag" })).toBeInTheDocument();
  expect(screen.getByText("Lượt 1/2")).toBeInTheDocument();
  expect(screen.queryByText("Ngoài kế hoạch", { selector: ".ant-tag" })).not.toBeInTheDocument();
});

it("asks to import again when results were not recorded", async () => {
  api((url) => url.includes("/terms") ? { ...studentTerms(), unrecorded_results: 3 } : comparison({ items: [course({ result_status: "UNRECORDED" })] }));
  mount("/dang-ky-hoc-phan/900001/20");
  expect(await screen.findByText(/3 dòng được nhập trước khi hệ thống lưu kết quả/)).toBeInTheDocument();
  expect(await screen.findByText("Cần nhập lại", { selector: ".ant-tag" })).toBeInTheDocument();
});

it("defaults to the newest term and switches term from the navigation", async () => {
  const calls = api((url) => url.includes("/terms") ? studentTerms() : comparison());
  mount("/dang-ky-hoc-phan/900001");
  await screen.findByText("Thực tập nghề nghiệp");
  expect(calls.some((url) => url.includes("/comparison?academic_term_id=20"))).toBe(true);
  expect(screen.getByRole("link", { name: /2026-2027 \/ HK01/ })).toHaveAttribute("aria-current", "page");
  fireEvent.click(screen.getByRole("link", { name: /2025-2026 \/ HK02/ }));
  await waitFor(() => expect(calls.some((url) => url.includes("/comparison?academic_term_id=19"))).toBe(true));
});

it("draws no conclusion when no published plan applies", async () => {
  api((url) => url.includes("/terms") ? studentTerms() : comparison({ status: "NO_PLAN", plan_code: "", plan_version_id: 0, missing_mandatory: [], groups: [], items: [course({ plan_status: "" })] }));
  mount("/dang-ky-hoc-phan/900001/20");
  expect(await screen.findByText(/không có kế hoạch đã công bố/)).toBeInTheDocument();
  expect(screen.queryByText("Trong kế hoạch")).not.toBeInTheDocument();
  expect(screen.queryByText("Nhóm tự chọn")).not.toBeInTheDocument();
});

it("explains a student without registrations", async () => {
  api(() => studentTerms([]));
  mount("/dang-ky-hoc-phan/900001");
  expect(await screen.findByText(/không có nghĩa là sinh viên chưa đăng ký/)).toBeInTheDocument();
});

it("summarizes terms in the student profile tab and links to the detail page", async () => {
  api(() => studentTerms());
  mount("/tab");
  expect(await screen.findByRole("link", { name: "2026-2027 / HK01" })).toHaveAttribute("href", "/dang-ky-hoc-phan/900001/20");
  expect(screen.getByRole("link", { name: "Xem chi tiết đăng ký học phần" })).toHaveAttribute("href", "/dang-ky-hoc-phan/900001");
  expect(screen.getByText("4 mục cần xem")).toBeInTheDocument();
});

it("keeps the module selected in navigation on the detail route", () => {
  expect(getAdminPage("/dang-ky-hoc-phan/9990006/13")).toMatchObject({ key: "/dang-ky-hoc-phan", section: "Đăng ký học phần", group: "Đăng ký & kết quả" });
  expect(getAdminPage("/dang-ky-hoc-phan/9990006")).toMatchObject({ key: "/dang-ky-hoc-phan" });
});

it("goes back to the list the student was picked from, also after another term is chosen", async () => {
  api((url) => url.includes("/comparison") ? comparison() : url.includes("/terms") ? studentTerms() : summaryPage());
  mount({ pathname: "/dang-ky-hoc-phan/900001", state: { back: { to: "/tien-do-dang-ky?class=30", label: "Tiến độ đăng ký" } } });
  fireEvent.click(await screen.findByRole("link", { name: /2025-2026/ }));
  expect(screen.getByRole("link", { name: "Tiến độ đăng ký" })).toHaveAttribute("href", "/tien-do-dang-ky?class=30");
});
