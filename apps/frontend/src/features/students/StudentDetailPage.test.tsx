import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ConfigProvider } from "antd";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { getAdminPage } from "../../app/navigation";
import { SessionContext } from "../auth/session";
import { nonAdminSession } from "../auth/testSession";
import StudentDetailPage from "./StudentDetailPage";

const student = {
  student_id: "001",
  name: "Y-ba",
  class_code: "CTK47C",
  course_code: "DHCQ2023",
  status: "Còn học",
  status_code: "1",
  program_code: "CQ23CT-MMT",
  birthday: "16/02/2005",
  gender: "Nam",
  custom_student_phone: "0901234567",
  custom_temporary_address: "Nhà trọ",
  custom_parent_phone: "0912345678",
  imported_at: "2026-10-31T00:00:00Z",
  custom_updated_at: null,
  overview: { StudentID: "001", EthnicName: "Kinh" },
  detail: { MobilePhone: "0999999999", StudentName: "Y-ba", EthnicName: "Ê Đê" },
};
const term = (id: number, code: string, values: Record<string, unknown> = {}) => ({
  academic_term_id: id, year_study: "2025-2026", term_code: code, scores_finalized: true, term_gpa_4: null, cumulative_gpa_4: null,
  term_passed_credits: null, cumulative_passed_credits: null, classification: "", registered_credits: null,
  not_passed: null, conduct_score: null, conduct_rank: "", ...values,
});
const summary = {
  student_id: "001", name: "Y-ba", class_code: "CTK47C", cohort_code: "DHCQ2023", active: true, study_status: "Còn học", study_program_code: "CQ23CT-MMT",
  program_status: "OK", scope: "TRACK", track: "NETWORK", evaluation_semester: 2, counted_credits: 30, graduation_credits: 120,
  common_counted_credits: 30, common_required_credits: 81, track_counted_credits: 0, track_required_credits: 69,
  passed_credits: 30, in_progress_credits: 6, remaining_required: 20, remaining_groups: 3,
  data_issues: 0, status: "IN_PROGRESS",
};
const dashboard = {
  academic_term_id: 21, year_study: "2025-2026", term_code: "HK02", scores_finalized: true, latest_finalized_term: null,
  terms: [
    term(20, "HK01", { term_gpa_4: 3, cumulative_gpa_4: 3, registered_credits: 15, term_passed_credits: 15, not_passed: 0 }),
    term(21, "HK02", { term_gpa_4: 2, cumulative_gpa_4: 2.5, classification: "Khá", registered_credits: 18, term_passed_credits: 15, not_passed: 1, conduct_score: 40, conduct_rank: "WEAK" }),
  ],
  attention: {
    plan_status: "ON_TRACK", curriculum_status: "IN_PROGRESS", warning_level: 4, warning_review_status: "PENDING",
    reasons: [
      { key: "WARNING", label: "Mức cảnh báo học tập từ Nguy cơ", detail: "mức vi phạm, chờ xem xét" },
      { key: "UNFINISHED", label: "Có học phần chưa đạt trong kỳ", detail: "1 học phần, 3 TC" },
    ],
  },
  attention_note: "",
  curriculum: { ...summary, year_study: "2025-2026", term_code: "HK02", blocks: [{ code: "A", parent: "", name: "Giáo dục đại cương", required_credits: 40, counted_credits: 20, non_accumulating: false, completed: false }] },
  curriculum_note: "",
  not_passed: [{ course_code: "CT2", course_name: "Cấu trúc dữ liệu", credits: 3, plan_rule: "", retaking: false, attempts: [{ year_study: "2025-2026", term_code: "HK02", result_status: "FAILED" }] }],
  repeated_courses: 1,
  decisions: { total: 0, academic_warnings: 0, recent: [] },
  notes: { total: 1, latest: { id: 1, student_id: "001", content: "Đã gọi phụ huynh", created_by: 1, created_by_name: "admin", created_at: "2026-11-01T02:00:00Z", updated_at: null, deleted_at: null } },
  tuition_exemptions: { total: 2 },
};
const warningTerm = (id: number, term: string, level: number, score: number, extra: object = {}) => ({
  id, academic_term_id: id, academic_year_id: 9, year_study: "2024-2025", term_code: term, class_code: "CTK47C", level, score, at_risk_count: level >= 3 ? 1 : 0,
  evidence: [
    { criterion_type: "TERM_GPA", status: level === 4 ? "VIOLATED" : "MET", level, score, value: 1.1, threshold: 1, detail: `TB học kỳ ${term}.` },
    { criterion_type: "OUTSTANDING_FAILED_CREDITS", status: "NOT_APPLICABLE", level: null, value: null, threshold: null, detail: "Không có đăng ký trong kỳ." },
  ],
  has_official_warning: false, review_status: "PENDING", review_note: "", reviewed_at: null, updated_at: "2026-11-15T07:00:00Z",
  run_id: 5, run_created_at: "2026-11-15T07:00:00Z", criteria_set_code: "QC-08-2021", scores_finalized: true, term_gpa_4: 1.1, cumulative_gpa_4: 1.9, cumulative_passed_credits: 40, year_level: 2,
  conduct_score: 80, conduct_term: { term_code: term, year_code: "2024-2025" }, review_priority: false, conduct_priority: false, activity_held: 0, activity_joined: 0, activity_priority: false, ...extra,
});
const warningHistory = {
  terms: [warningTerm(31, "HK01", 1, 0.3), warningTerm(32, "HK02", 3, 0.7, { has_official_warning: true, review_note: "Đã gặp sinh viên" }), warningTerm(33, "HK03", 4, 0.9)],
  observations: [{ kind: "OFFICIAL_WARNING", tone: "WORSE", text: "Đã có quyết định cảnh báo học vụ cho kỳ HK02 2024-2025; cần theo dõi sát kỳ tiếp theo." }],
};
const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const catalog = (items: unknown[]) => response({ items, pagination: { page: 1, page_size: 100, total_count: items.length } });

function api(overrides: (path: string, init?: RequestInit) => Response | undefined = () => undefined) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    const custom = overrides(path, init);
    if (custom) return custom;
    if (path.startsWith("/api/v1/catalog/academic-years")) return catalog([{ id: 10, code: "2025-2026" }]);
    if (path.startsWith("/api/v1/catalog/academic-terms")) return catalog([{ id: 20, academic_year_id: 10, code: "HK01" }, { id: 21, academic_year_id: 10, code: "HK02" }]);
    if (path.includes("/contacts")) return response({ ...student, ...JSON.parse(String(init?.body)) });
    if (path.includes("/dashboard")) return response(dashboard);
    if (path.endsWith("/history")) return response({ items: [] });
    if (path.endsWith("/academic-warnings")) return response(warningHistory);
    if (path === "/api/v1/students/001") return response(student);
    return response({ error: { code: "not_found", message: "Không tìm thấy.", request_id: "r" } }, 404);
  });
}
function LocationProbe() {
  const location = useLocation();
  return <output aria-label="URL">{location.pathname + location.search}</output>;
}
function mount(path: string | { pathname: string; state: unknown }, session: typeof nonAdminSession | null = null) {
  return render(
    <SessionContext.Provider value={session}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/sinh-vien/:studentId/:tab?" element={<><StudentDetailPage /><LocationProbe /></>} />
          </Routes>
        </MemoryRouter>
      </ConfigProvider>
    </QueryClientProvider></SessionContext.Provider>,
  );
}
const header = () => within(screen.getByText("001 · Y-ba").closest<HTMLElement>(".student-profile-header")!);
const tile = (scope: HTMLElement, title: string) => within(scope).getByText(title).closest<HTMLElement>(".framework-summary-card")!;
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

it("opens the overview with the figures of the whole course and no term section", async () => {
  vi.stubGlobal("fetch", api());
  mount("/sinh-vien/001?term=21");
  const course = await screen.findByRole("region", { name: "Toàn khoá" });
  expect(tile(course, "TB tích lũy (hệ 4)")).toHaveTextContent("2.50Kỳ HK02 25-26 · Xếp loại: Khá");
  expect(tile(course, "Số học kỳ đã học")).toHaveTextContent("2Kỳ chính có đăng ký");
  expect(tile(course, "TC đã đăng ký")).toHaveTextContent("33");
  expect(tile(course, "Học phần chưa đạt")).toHaveTextContent("13 TC chưa đạt");
  expect(tile(course, "Học phần học nhiều lần")).toHaveTextContent("1");
  expect(tile(course, "Kỳ cảnh báo từ Nguy cơ")).toHaveTextContent("1Trên 2 kỳ chính đã chốt được đánh giá");
  expect(screen.getByText("Cấu trúc dữ liệu")).toBeInTheDocument();
  expect(screen.getByText("Đã gọi phụ huynh")).toBeInTheDocument();
  expect(screen.queryByText(/Chi tiết học kỳ \d/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Cần quan tâm trong kỳ/)).not.toBeInTheDocument();
  expect(screen.queryByText("Hoàn thành khung CTĐT")).not.toBeInTheDocument();
  expect(screen.queryByText("Tiến độ theo khối kiến thức")).not.toBeInTheDocument();
  // With no term section there is nothing for a term in the table to open.
  expect(screen.queryByRole("button", { name: "HK01 25-26" })).not.toBeInTheDocument();
  expect(getAdminPage("/sinh-vien/001/diem")).toMatchObject({ key: "/sinh-vien", title: "Điểm học phần" });
});

it("shows the warning level of the current term beside the name on every tab", async () => {
  vi.stubGlobal("fetch", api((path) => path.includes("/dashboard?academic_term_id=")
    ? response({ ...dashboard, attention: { ...dashboard.attention, warning_level: 1 } })
    : undefined));
  mount("/sinh-vien/001/ho-so?term=20");
  // Level 4 comes from the current term; a term picked on a tab does not change the header.
  expect(await screen.findByText("Vi phạm")).toBeInTheDocument();
  expect(header().getByText("Vi phạm")).toBeInTheDocument();
});

it("never reads an open term's cumulative figures", async () => {
  const terms = [dashboard.terms[0], term(21, "HK02", { scores_finalized: false, registered_credits: 18 })];
  vi.stubGlobal("fetch", api((path) => path.includes("/dashboard") ? response({ ...dashboard, terms }) : undefined));
  mount("/sinh-vien/001");
  const course = await screen.findByRole("region", { name: "Toàn khoá" });
  expect(tile(course, "TB tích lũy (hệ 4)")).toHaveTextContent("3.00Kỳ HK01 25-26 · Xếp loại: —");
});

it("draws the charts over the main terms only, and keeps the summer term in the table", async () => {
  const terms = [term(20, "HK01"), term(21, "HK02"), term(22, "HK03", { registered_credits: 7 })];
  vi.stubGlobal("fetch", api((path) => path.includes("/dashboard") ? response({ ...dashboard, terms }) : undefined));
  mount("/sinh-vien/001");
  await screen.findByRole("region", { name: "Toàn khoá" });
  // HK03 is the only term with figures, so charts that skip it have nothing to draw.
  expect(screen.getAllByText("Chưa có dữ liệu trong 2 học kỳ")).toHaveLength(3);
  expect(screen.getByRole("cell", { name: "HK03 25-26" })).toBeInTheDocument();
});

it("leaves the header without a level when the student is not assessed", async () => {
  vi.stubGlobal("fetch", api((path) => path.includes("/dashboard")
    ? response({ ...dashboard, terms: [], attention: null, not_passed: [], notes: { total: 0, latest: null } })
    : undefined));
  mount("/sinh-vien/001");
  expect(await screen.findByText("Không có học phần chưa đạt.")).toBeInTheDocument();
  expect(header().queryByText("Vi phạm")).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Thêm ghi chú" })).toHaveAttribute("href", "/sinh-vien/001/ghi-chu");
});

it("đánh dấu môn đã được thay thế để số nợ khớp với trang cảnh báo", async () => {
  const course = (code: string, name: string) => ({ course_code: code, course_name: name, credits: 3, plan_rule: "", retaking: false, attempts: [] });
  const debt = warningTerm(32, "HK02", 3, 0.7, { evidence: [{ criterion_type: "OUTSTANDING_FAILED_CREDITS", status: "MET", level: 3, score: 0.7, value: 3, threshold: 24, detail: "Nợ đọng 3 TC.", courses: [
    { course_code: "CT1", course_name: "Thiết kế giao diện", credits: 3, status: "REPLACED", note: "Thay bằng CT9 Phân tích phần mềm (đạt), cùng nhóm tự chọn Chuyên ngành." },
    { course_code: "CT2", course_name: "Cấu trúc dữ liệu", credits: 3, status: "OUTSTANDING" },
  ] }] });
  vi.stubGlobal("fetch", api((path) => path.includes("/dashboard")
    // The physical education course never counts as debt, so the check does not list it.
    ? response({ ...dashboard, not_passed: [course("CT1", "Thiết kế giao diện"), course("CT2", "Cấu trúc dữ liệu"), { ...course("TC1", "Bóng chuyền"), credits: 1, attempts: [{ year_study: "2024-2025", term_code: "HK01", result_status: "FAILED" }] }] })
    : path.endsWith("/academic-warnings") ? response({ terms: [debt], observations: [] }) : undefined));
  mount("/sinh-vien/001?term=21");
  const region = await screen.findByRole("region", { name: "Toàn khoá" });
  await waitFor(() => expect(tile(region, "Học phần chưa đạt")).toHaveTextContent("7 TC chưa đạt, còn nợ 3 TC"));
  expect(within(screen.getByRole("row", { name: /Bóng chuyền/ })).getByText("Không tính nợ")).toBeInTheDocument();
  const replaced = screen.getByRole("row", { name: /Thiết kế giao diện/ });
  // Which course replaced it is told when asked, so rows stay one line high.
  expect(screen.queryByText(/Thay bằng CT9/)).not.toBeInTheDocument();
  fireEvent.focus(within(replaced).getByText("Đã thay thế"));
  expect(await screen.findByText(/Thay bằng CT9/)).toBeInTheDocument();
  expect(within(screen.getByRole("row", { name: /Cấu trúc dữ liệu/ })).getByText("Còn nợ")).toBeInTheDocument();
});

it("keeps the tab in the URL and redirects an unknown tab to the overview", async () => {
  vi.stubGlobal("fetch", api());
  mount("/sinh-vien/001/khong-co");
  expect(await screen.findByLabelText("URL")).toHaveTextContent(/^\/sinh-vien\/001$/);
  fireEvent.click(await screen.findByRole("tab", { name: "Thông tin hồ sơ" }));
  expect(screen.getByLabelText("URL")).toHaveTextContent("/sinh-vien/001/ho-so");
  // Main attributes prefer S2, then S1.
  expect(await screen.findByText("Ê Đê")).toBeInTheDocument();
});

// A term is chosen for the tab on screen. Carrying it along would show another tab at a term nobody
// picked there.
it("does not take the term chosen on one tab to another tab", async () => {
  vi.stubGlobal("fetch", api());
  mount("/sinh-vien/001/diem?term=21");
  for (const [name, path] of [["Tiến độ CTĐT", "tien-do"], ["Tổng quan", ""], ["Điểm học phần", "diem"]]) {
    fireEvent.click(await screen.findByRole("tab", { name }));
    expect(screen.getByLabelText("URL").textContent).toBe(path ? `/sinh-vien/001/${path}` : "/sinh-vien/001");
  }
});

// The imported record stays in the database; only the profile tab shows it.
it("has no raw source tab and sends its old address to the overview", async () => {
  vi.stubGlobal("fetch", api());
  mount("/sinh-vien/001/nguon");
  expect(await screen.findByLabelText("URL")).toHaveTextContent(/^\/sinh-vien\/001$/);
  expect(await screen.findByRole("tab", { name: "Thông tin hồ sơ" })).toBeInTheDocument();
  expect(screen.queryByRole("tab", { name: "Dữ liệu nguồn" })).not.toBeInTheDocument();
});

it("keeps the change history for the administrator only", async () => {
  vi.stubGlobal("fetch", api());
  mount("/sinh-vien/001/lich-su", nonAdminSession);
  expect(await screen.findByLabelText("URL")).toHaveTextContent(/^\/sinh-vien\/001$/);
  expect(await screen.findByRole("tab", { name: "Thông tin hồ sơ" })).toBeInTheDocument();
  expect(screen.queryByRole("tab", { name: "Lịch sử thay đổi" })).not.toBeInTheDocument();
});

it("edits the updated contacts from the header without writing source fields", async () => {
  const mock = api();
  vi.stubGlobal("fetch", mock);
  mount("/sinh-vien/001/lich-su");
  fireEvent.click(await screen.findByRole("button", { name: "Cập nhật liên hệ" }));
  const editor = (await screen.findByText("Cập nhật liên hệ sinh viên")).closest<HTMLElement>('[role="dialog"]')!;
  expect(within(editor).getByLabelText("Số điện thoại sinh viên")).toHaveValue("0901234567");
  fireEvent.change(within(editor).getByLabelText("Số điện thoại sinh viên"), { target: { value: "" } });
  fireEvent.click(within(editor).getByRole("button", { name: "Lưu" }));
  await waitFor(() => expect(mock.mock.calls.some(([url]) => String(url).endsWith("/contacts"))).toBe(true));
  const patch = mock.mock.calls.find(([url]) => String(url).endsWith("/contacts"))!;
  expect(JSON.parse(String(patch[1]?.body))).toEqual({
    custom_student_phone: "",
    custom_temporary_address: "Nhà trọ",
    custom_parent_phone: "0912345678",
  });
});

it("reports a student outside the scope as not found", async () => {
  vi.stubGlobal("fetch", api((path) => path.startsWith("/api/v1/students/002")
    ? response({ error: { code: "not_found", message: "Không tìm thấy sinh viên.", request_id: "r" } }, 404)
    : undefined));
  mount("/sinh-vien/002");
  expect(await screen.findByText("Không tìm thấy sinh viên.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Danh sách sinh viên" })).toHaveAttribute("href", "/sinh-vien");
  expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  // Asking again cannot make a missing student appear.
  expect(screen.queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();
});

it("still offers the term choice when there is no current term", async () => {
  vi.stubGlobal("fetch", api((path) => path === "/api/v1/students/001/dashboard"
    ? response({ error: { code: "validation_error", message: "Chưa có học kỳ hiện tại; chọn học kỳ.", request_id: "r" } }, 400)
    : undefined));
  mount("/sinh-vien/001");
  expect(await screen.findByText("Chưa có học kỳ hiện tại; chọn học kỳ.")).toBeInTheDocument();
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Học kỳ" }));
  fireEvent.click(await screen.findByText("2025-2026 / HK02", { selector: ".ant-select-item-option-content" }));
  expect(screen.getByLabelText("URL")).toHaveTextContent("/sinh-vien/001?term=21");
  expect(await screen.findByRole("region", { name: "Toàn khoá" })).toBeInTheDocument();
});

it("shows the warning level of each term on the overview and its score in its own tab", async () => {
  vi.stubGlobal("fetch", api());
  mount("/sinh-vien/001?term=21");
  const strip = await screen.findByRole("list", { name: "Mức cảnh báo theo học kỳ" });
  expect(within(strip).getByText("HK02 24-25")).toBeInTheDocument();
  expect(within(strip).getByText("Nguy cơ")).toBeInTheDocument();
  // The summer term is left out of the overview.
  expect(within(strip).queryByText("HK03 24-25")).not.toBeInTheDocument();
  fireEvent.click(within(strip.closest(".ant-card") as HTMLElement).getByRole("link", { name: "Xem chi tiết" }));
  expect(await screen.findByText("Đã có quyết định cảnh báo học vụ cho kỳ HK02 2024-2025; cần theo dõi sát kỳ tiếp theo.")).toBeInTheDocument();
  expect(screen.getByLabelText("URL")).toHaveTextContent("/sinh-vien/001/canh-bao");
  // The score of the main terms rose from 30% to 70%; the criterion charts follow the overall one.
  expect(screen.getByText("Tăng 40 điểm %")).toBeInTheDocument();
  expect(screen.getByText("30% (Theo dõi) → 70% (Nguy cơ)")).toBeInTheDocument();
  expect(screen.getByText("1/2")).toBeInTheDocument();
  expect(screen.getByRole("figure", { name: "Mức rủi ro TB học kỳ theo học kỳ" })).toBeInTheDocument();
  const details = screen.getByText("Chi tiết theo học kỳ").closest(".ant-card") as HTMLElement;
  expect(within(details).queryByText("HK03 24-25")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("switch", { name: "Hiện kỳ hè" }));
  expect(within(details).getByText("HK03 24-25")).toBeInTheDocument();
  expect(within(details).getByText("90%")).toBeInTheDocument();
  fireEvent.click(within(details).getByText("HK02 24-25"));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("001 · Y-ba · HK02 24-25")).toBeInTheDocument();
  expect(within(dialog).getByText("TB học kỳ HK02.")).toBeInTheDocument();
  expect(within(dialog).getByDisplayValue("Đã gặp sinh viên")).toBeInTheDocument();
});

it("exports the profile as a Word report for the term in the URL", async () => {
  const names: string[] = [];
  const mock = api((path) => path.includes("/report") ? new Response("docx", { headers: { "Content-Disposition": "attachment; filename*=utf-8''B%C3%A1o%20c%C3%A1o%20sinh%20vi%C3%AAn%20-%20001.docx" } }) : undefined);
  vi.stubGlobal("fetch", mock);
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }));
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
  mount("/sinh-vien/001?term=21");
  fireEvent.click(await screen.findByRole("button", { name: /Xuất báo cáo \(Word\)/ }));
  await waitFor(() => expect(names).toEqual(["Báo cáo sinh viên - 001.docx"]));
  expect(mock.mock.calls.map(([url]) => String(url))).toContain("/api/v1/students/001/report?academic_term_id=21");
  click.mockRestore();
});

it("goes back to the list the profile was opened from, on every tab", async () => {
  vi.stubGlobal("fetch", api());
  mount({ pathname: "/sinh-vien/001/canh-bao", state: { back: { to: "/canh-bao-hoc-tap?level=4", label: "Danh sách cảnh báo" } } });
  fireEvent.click(await screen.findByRole("tab", { name: "Thông tin hồ sơ" }));
  expect(screen.getByRole("link", { name: "Danh sách cảnh báo" })).toHaveAttribute("href", "/canh-bao-hoc-tap?level=4");
});

it("reads the change history as actions and account names", async () => {
  vi.stubGlobal("fetch", api((path) => path.endsWith("/history")
    ? response({ items: [{ id: 1, action: "import_detail", admin_id: 1, occurred_at: "2026-11-10T09:39:45Z", before_data: null, after_data: {} }] })
    : path.startsWith("/api/v1/access/accounts")
      ? response([{ id: 1, username: "admin", full_name: "Quản trị Khoa", email: "", is_active: true, must_change_password: false, last_login_at: null, created_at: "2026-11-01T00:00:00Z", roles: ["ADMIN"] }])
      : undefined));
  mount("/sinh-vien/001/lich-su");
  expect(await screen.findByText("Nhập hồ sơ chi tiết")).toBeInTheDocument();
  expect(await screen.findByRole("cell", { name: "Quản trị Khoa" })).toBeInTheDocument();
  expect(screen.queryByText("import_detail")).not.toBeInTheDocument();
});

it("marks the early terms of the warning tab with a tag and keeps explanations behind icons", async () => {
  vi.stubGlobal("fetch", api((path) => path.endsWith("/academic-warnings")
    ? response({ ...warningHistory, terms: [...warningHistory.terms, warningTerm(34, "HK01", 2, 0.5, { year_study: "2026-2027", scores_finalized: false })] })
    : undefined));
  mount("/sinh-vien/001/canh-bao");
  const tag = await screen.findByRole("button", { name: /^Đầu kỳ:/ });
  expect(screen.queryByText(/không vào biểu đồ/)).not.toBeInTheDocument();
  expect(screen.queryByText(/không phải xác suất/)).not.toBeInTheDocument();
  fireEvent.focus(tag);
  expect(await screen.findByText(/không vào biểu đồ/)).toBeInTheDocument();
  fireEvent.focus(screen.getAllByRole("button", { name: "Mức rủi ro là gì" })[0]);
  expect((await screen.findAllByText(/không phải xác suất/)).length).toBeGreaterThan(0);
});

it("lets a Theo dõi term labelled for review be reviewed from the profile", async () => {
  vi.stubGlobal("fetch", api((path) => path.endsWith("/academic-warnings")
    ? response({ ...warningHistory, terms: [warningTerm(31, "HK01", 1, 0.3, { conduct_score: 58, review_priority: true, conduct_priority: true })] })
    : undefined));
  mount("/sinh-vien/001/canh-bao");
  const row = (await screen.findByText("Ưu tiên rà soát")).closest("tr")!;
  expect(within(row).getByText("58")).toHaveClass("conduct-priority");
  fireEvent.focus(within(row).getByText("Ưu tiên rà soát"));
  expect(await screen.findByText("Điểm rèn luyện 58, dưới 65")).toBeInTheDocument();
  expect(within(row).getByText("Chờ xem xét")).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "Việc cần làm" })).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "Mức cảnh báo" })).toBeInTheDocument();
  expect(within(row).queryByRole("button", { name: "Ghi nhận" })).not.toBeInTheDocument();
  fireEvent.click(within(row).getByText("58"));
  expect(within(await screen.findByRole("dialog")).getByRole("button", { name: "Lưu xem xét" })).toBeInTheDocument();
});

it("shows the activities of each term in the warning history", async () => {
  vi.stubGlobal("fetch", api((path) => path.endsWith("/academic-warnings")
    ? response({ ...warningHistory, terms: [warningTerm(31, "HK01", 1, 0.3, { review_priority: true, activity_held: 8, activity_priority: true })] })
    : undefined));
  mount("/sinh-vien/001/canh-bao");
  const row = (await screen.findByText("Ưu tiên rà soát")).closest("tr")!;
  const headers = screen.getAllByRole("columnheader").map((header) => header.textContent ?? "");
  const column = headers.indexOf("Hoạt động");
  expect(column).toBe(headers.indexOf("Rèn luyện") + 1);
  expect(row.cells[column].textContent).toBe("0/8");
});

it("names no borrowed term on the profile when the term has no conduct score for the student", async () => {
  vi.stubGlobal("fetch", api((path) => path.endsWith("/academic-warnings")
    ? response({ ...warningHistory, terms: [warningTerm(31, "HK01", 1, 0.3, { conduct_score: null, conduct_term: { term_code: "HK02", year_code: "2023-2024" } })] })
    : undefined));
  mount("/sinh-vien/001/canh-bao");
  const row = (await screen.findByText("Chưa có điểm rèn luyện")).closest("tr")!;
  expect(within(row).queryByText("Điểm HK02 2023-2024")).not.toBeInTheDocument();
});

it("marks the Nguy cơ and Vi phạm terms of the profile to be handled now, even with a good conduct score", async () => {
  vi.stubGlobal("fetch", api());
  mount("/sinh-vien/001/canh-bao");
  expect(await screen.findAllByText("Cần xử lý ngay")).toHaveLength(1);
  // The summer term, at Vi phạm, is hidden until asked for.
  fireEvent.click(screen.getByRole("switch", { name: "Hiện kỳ hè" }));
  expect(screen.getAllByText("Cần xử lý ngay")).toHaveLength(2);
});

it("opens the review of the term a note link asks for, at the note, and lets go of it on close", async () => {
  vi.stubGlobal("fetch", api((path) => path.endsWith("/academic-warnings")
    ? response({ ...warningHistory, terms: [warningTerm(31, "HK01", 1, 0.3),
      // A summer term: hidden from the table until asked for, still reachable by its link.
      warningTerm(32, "HK03", 2, 0.5, { academic_term_id: 77, review_status: "CONFIRMED", review_note: "Đã gặp sinh viên" })] })
    : undefined));
  mount("/sinh-vien/001/canh-bao?review=77");
  const dialog = await screen.findByRole("dialog");
  const box = within(dialog).getByLabelText("Ghi chú xem xét");
  expect(box).toHaveValue("Đã gặp sinh viên");
  await waitFor(() => expect(box).toHaveFocus());
  fireEvent.click(within(dialog).getByRole("button", { name: "Đóng" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(screen.getByLabelText("URL")).toHaveTextContent(/^\/sinh-vien\/001\/canh-bao$/);
});

it("shows the activities of a warning term inside its review, and the tab beside conduct scores", async () => {
  const fetch = api((path) => {
    if (path.endsWith("/academic-warnings")) return response({ ...warningHistory, terms: [warningTerm(31, "HK01", 1, 0.3, { review_priority: true, activity_held: 1, activity_priority: true })] });
    if (path.startsWith("/api/v1/students/001/activities")) return response({
      term: { academic_term_id: 31, term_code: "HK01", year_code: "2024-2025" }, terms: [{ academic_term_id: 31, term_code: "HK01", year_code: "2024-2025" }],
      items: [{ activity_id: 1, name: "Hội thảo", ended_at: "2024-10-10T03:00:00Z", registration_status: null, attendance_status: null, evidence_status: null, attendance_recorded: true, joined: false }],
    });
    return undefined;
  });
  vi.stubGlobal("fetch", fetch);
  mount("/sinh-vien/001/canh-bao");
  fireEvent.click(within((await screen.findByText("Ưu tiên rà soát")).closest("tr")!).getByText("Chờ xem xét"));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Xem các hoạt động" }));
  expect(await within(dialog).findByText("Hội thảo")).toBeInTheDocument();
  expect(fetch.mock.calls.some(([input]) => String(input) === "/api/v1/students/001/activities?academic_term_id=31")).toBe(true);
  expect(screen.getByLabelText("URL")).toHaveTextContent(/^\/sinh-vien\/001\/canh-bao/);
  const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
  expect(tabs.indexOf("Hoạt động")).toBe(tabs.indexOf("Điểm rèn luyện") + 1);
});
