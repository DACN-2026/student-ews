import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import CurriculumProgressDetailPage from "./CurriculumProgressDetailPage";
import CurriculumProgressPage from "./CurriculumProgressPage";

const summary = (overrides = {}) => ({
  student_id: "900001", name: "Chuyên Ngành", class_code: "CTK46A", cohort_code: "DHCQ2022", active: true, study_status: "",
  study_program_code: "CQ22CT-PM", program_status: "OK", scope: "TRACK", track: "SOFTWARE_ENGINEERING", evaluation_semester: 8,
  counted_credits: 130, graduation_credits: 150, common_counted_credits: 79, common_required_credits: 81, track_counted_credits: 51, track_required_credits: 69,
  passed_credits: 147, in_progress_credits: 18, remaining_required: 2, remaining_groups: 0, data_issues: 0, status: "IN_PROGRESS", ...overrides,
});
const common = summary({
  student_id: "900002", name: "Phần Chung", class_code: "CTK48A", cohort_code: "DHCQ2024", study_program_code: "CQ24CT", scope: "COMMON", track: "", evaluation_semester: 4,
  counted_credits: 54, common_counted_credits: 54, track_counted_credits: 0, track_required_credits: 0, data_issues: 1,
});
const run = {
  id: 7, academic_year_id: 4, academic_term_id: 11, year_code: "2025-2026", term_code: "HK02", cohort_ids: [], student_class_ids: [], cohort_codes: [], class_codes: [],
  student_count: 2, status_counts: { IN_PROGRESS: 2 }, created_by: "Chuyên viên A", created_at: "2026-11-16T02:00:00Z",
};
const report = {
  academic_term_id: 11, year_study: "2025-2026", term_code: "HK02", scores_finalized: true, student_class_id: 0, class_code: "", cohort_id: 0, cohort_code: "",
  latest_run: run, latest_assessed_term: null, counts: { IN_PROGRESS: 1, COMPLETED: 1 }, items: [common, summary({ status: "COMPLETED" })],
};
const requirement = (overrides = {}) => ({
  course_code: "20CT1101", course_name: "Nhập môn", credits: 3, block_code: "A4", track: "", required: true, non_accumulating: false,
  semester: 1, status: "COMPLETED", attempts: [{ course_code: "20CT1101", course_name: "Nhập môn", credits: 3, year_study: "2022-2023", term_code: "HK01", result_status: "PASSED" }], ...overrides,
});
const block = (code: string, parent: string, name: string, required: number, counted: number, completed = false) =>
  ({ code, parent, name, required_credits: required, counted_credits: counted, non_accumulating: code === "A2", completed });
const detail = {
  ...common,
  academic_term_id: 11, year_study: "2025-2026", term_code: "HK02", framework_code: "CDIO-CNTT-2020", framework_name: "Khung CDIO CNTT 2020",
  program_parts: ["CQ24CT"],
  blocks: [
    block("A", "", "Đại cương", 46, 40), block("A2", "A", "Thể chất", 3, 3, true), block("A4", "A", "Nhập môn ngành", 3, 3, true),
    block("A6", "A", "Toán học", 20, 3), block("B1", "", "Cơ sở ngành", 25, 0),
  ],
  requirements: [
    requirement(),
    requirement({ course_code: "20CT2101", course_name: "Cấu trúc dữ liệu", block_code: "B1", semester: 3, status: "NOT_PASSED", attempts: [{ course_code: "20CT2101D", course_name: "Cấu trúc dữ liệu", credits: 4, year_study: "2024-2025", term_code: "HK02", result_status: "FAILED" }] }),
    requirement({ course_code: "TC1002", course_name: "Thể chất 2", block_code: "A2", non_accumulating: true }),
  ],
  groups: [{ code: "A6", name: "Toán học", block_code: "A6", track: "", minimum_credits: 9, earned_credits: 3, in_progress_credits: 3, offered_credits: 12, status: "SHORT", courses: [] }],
  outside_program: [{ course_code: "ZZ001", course_name: "Ngoài CTĐT", credits: 2, year_study: "2025-2026", term_code: "HK01", result_status: "PASSED", framework_code: "" }],
  outside_track: [],
  issues: [{ kind: "UNRECORDED", message: "1 lượt học được nhập trước khi lưu kết quả; cần nhập lại file đăng ký." }],
};
const term = (id: number, code: string, counted: number) => ({
  academic_term_id: id, year_study: "2025-2026", term_code: code, class_code: "CTK48A", study_program_code: "CQ24CT", scope: "COMMON", evaluation_semester: id - 7,
  counted_credits: counted, graduation_credits: 150, common_counted_credits: counted, common_required_credits: 81, track_counted_credits: 0, track_required_credits: 0,
  status: "IN_PROGRESS", updated_at: "2026-11-16T02:00:00Z",
});
const comparison = { rows: [
  { cohort_code: "DHCQ2022", semester: 1, students: 101, average_counted_credits: 12.2, average_framework_ratio: 0.081, average_common_ratio: 0.151, common_required_credits: 81, common_completed: 0, track_students: 101, blocks_completed: {}, framework_completed: 0, graduation_credits: 150 },
  { cohort_code: "DHCQ2024", semester: 1, students: 94, average_counted_credits: 12.6, average_framework_ratio: 0.084, average_common_ratio: 0.156, common_required_credits: 81, common_completed: 0, track_students: 0, blocks_completed: {}, framework_completed: 0, graduation_credits: 150 },
] };
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function api({ finalized = true, hidden = false, studying = 18 } = {}) {
  const calls: { url: string; body?: string }[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: init?.body as string | undefined });
    const path = new URL(url, "http://localhost").pathname;
    const catalog = (items: unknown[]) => response({ items, pagination: { page: 1, page_size: 100, total_count: items.length } });
    if (path.endsWith("/academic-terms/current")) return response({ item: { id: 11, academic_year_id: 4, code: "HK02" } });
    if (path.endsWith("/academic-years")) return catalog([{ id: 4, code: "2025-2026" }]);
    if (path.endsWith("/academic-terms")) return catalog([{ id: 11, academic_year_id: 4, code: "HK02" }]);
    if (path.endsWith("/cohorts")) return catalog([{ id: 1, code: "DHCQ2024", name: "Khóa 48" }]);
    if (path.endsWith("/student-classes")) return catalog([{ id: 30, code: "CTK48A", cohort_id: 1 }]);
    if (path.endsWith("/finalization")) return response({ academic_term_id: 11, academic_year_id: 4, year_study: "2025-2026", term_code: "HK02", is_current: false, finalized, finalized_at: null, finalized_by: "",
      check: { registered_students: 0, pending_students: 0, term_results: 0, zero_gpa_students: 0, without_term_result: 0 }, latest_finalized: null });
    if (path.endsWith("/curriculum-progress/runs")) return response(run, 201);
    if (path.endsWith("/curriculum-progress/cohort-comparison")) return response(comparison);
    if (path.endsWith("/curriculum-progress") && path.startsWith("/api/v1/students/")) return response({ assessed: true, progress: { ...detail, in_progress_credits: studying }, updated_at: "2026-11-16T02:00:00Z", terms: [term(10, "HK01", 40), term(11, "HK02", 54)] });
    return response(hidden ? { ...report, latest_run: { ...run, totals_hidden: true, student_count: 0, status_counts: {} } } : report);
  });
  return calls;
}
function mount(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><ConfigProvider theme={{ token: { motion: false } }}><MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/doi-chieu-tien-do" element={<CurriculumProgressPage />} />
    <Route path="/doi-chieu-tien-do/:studentId" element={<CurriculumProgressDetailPage />} />
  </Routes></MemoryRouter></ConfigProvider></QueryClientProvider>);
}
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

it("leaves the faculty total out of the last run for an advisor", async () => {
  api({ hidden: true });
  mount("/doi-chieu-tien-do");
  expect(await screen.findByText(/Lần chạy gần nhất: #7/)).toHaveTextContent(/toàn Khoa$/);
});

it("lists the stored results of the current term for the whole faculty", async () => {
  const calls = api();
  mount("/doi-chieu-tien-do");
  expect(await screen.findByText("Phần Chung")).toBeInTheDocument();
  expect(calls.some(({ url }) => url.endsWith("/api/v1/curriculum-progress?academic_term_id=11"))).toBe(true);
  expect(screen.getByText(/Lần chạy gần nhất: #7 .* bởi Chuyên viên A, toàn Khoa, 2 sinh viên/)).toBeInTheDocument();
  expect(screen.getByText("130 / 150 TC · 86.7%")).toBeInTheDocument();
  expect(screen.getByText("Chưa chọn chuyên ngành")).toBeInTheDocument();
  expect(screen.getByText("Hoàn thành khung")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "900002" })).toHaveAttribute("href", "/doi-chieu-tien-do/900002?term=11");
  fireEvent.click(screen.getByText("Hoàn thành (1)"));
  await waitFor(() => expect(screen.queryByText("Phần Chung")).not.toBeInTheDocument());
});

it("runs a check on a finalized term with the chosen scope", async () => {
  const calls = api();
  mount("/doi-chieu-tien-do?year=4&term=11");
  fireEvent.click(await screen.findByRole("button", { name: "Chạy kiểm tra" }));
  const dialog = await screen.findByRole("dialog");
  const button = within(dialog).getByRole("button", { name: "Chạy kiểm tra" });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  await waitFor(() => expect(calls.some(({ url, body }) => url.endsWith("/api/v1/curriculum-progress/runs") && body === JSON.stringify({ academic_term_id: 11, cohort_ids: [], student_class_ids: [] }))).toBe(true));
});

it("refuses a term whose scores are not finalized", async () => {
  api({ finalized: false });
  mount("/doi-chieu-tien-do?year=4&term=11");
  fireEvent.click(await screen.findByRole("button", { name: "Chạy kiểm tra" }));
  const dialog = await screen.findByRole("dialog");
  expect(await within(dialog).findByText("Học kỳ chưa chốt điểm.")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Chạy kiểm tra" })).toBeDisabled();
});

it("jumps from a term that was never checked to the latest one that was", async () => {
  const calls: string[] = [];
  api();
  const answer = fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    if (!url.endsWith("/api/v1/curriculum-progress?academic_term_id=12")) return answer(input, init);
    return response({ ...report, academic_term_id: 12, term_code: "HK03", scores_finalized: false, latest_run: null, counts: {}, items: [],
      latest_assessed_term: { academic_year_id: 4, academic_term_id: 11, year_study: "2025-2026", term_code: "HK02" } });
  });
  mount("/doi-chieu-tien-do?year=4&term=12");
  fireEvent.click(await screen.findByRole("button", { name: "Xem HK02 (2025-2026), kỳ gần nhất đã kiểm tra" }));
  expect(await screen.findByText("Phần Chung")).toBeInTheDocument();
  expect(calls.some((url) => url.endsWith("/api/v1/curriculum-progress?academic_term_id=11"))).toBe(true);
  expect(screen.queryByRole("button", { name: /kỳ gần nhất đã kiểm tra/ })).not.toBeInTheDocument();
});

it("compares the cohorts at the same semester", async () => {
  const calls = api();
  mount("/doi-chieu-tien-do?view=so-sanh");
  expect(await screen.findByText("12.6 TC")).toBeInTheDocument();
  expect(calls.some(({ url }) => url.endsWith("/api/v1/curriculum-progress/cohort-comparison"))).toBe(true);
  expect(screen.getByText("DHCQ2022")).toBeInTheDocument();
  fireEvent.click(screen.getByText("% hoàn thành khung TB"));
  expect(await screen.findByText("8.4 %")).toBeInTheDocument();
});

it("shows the latest checked term when the term carried over has no result", async () => {
  api();
  const answer = fetch;
  // A summer term picked on another tab of the profile: it has no stored result.
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => String(input).endsWith("?academic_term_id=12")
    ? response({ assessed: false, progress: null, updated_at: null, terms: [term(10, "HK01", 40), term(11, "HK02", 54)] })
    : answer(input, init));
  mount("/doi-chieu-tien-do/900002?term=12");
  expect(await screen.findByText("900002 · Phần Chung")).toBeInTheDocument();
  expect(screen.getByText("Học kỳ đang chọn chưa có kết quả kiểm tra, nên đang hiện kết quả gần nhất: HK02 2025-2026.")).toBeInTheDocument();
  // The picker names a term, never the internal number of the one asked for.
  expect(screen.getByRole("combobox", { name: "Học kỳ kiểm tra" }).closest(".ant-select")).toHaveTextContent("Học kỳ2025-2026 / HK02");
});

it("details a common-part student with requirements, issues and the term history", async () => {
  const calls = api();
  mount("/doi-chieu-tien-do/900002?term=11");
  expect(await screen.findByText("900002 · Phần Chung")).toBeInTheDocument();
  expect(calls.some(({ url }) => url.includes("/api/v1/students/900002/curriculum-progress?academic_term_id=11"))).toBe(true);
  expect(screen.getByText(/kỳ thứ 4 của CTĐT/)).toBeInTheDocument();
  fireEvent.focus(screen.getByRole("button", { name: "Chỉ đối chiếu phần chung" }));
  expect(await screen.findByText(/chỉ đối chiếu phần chung của khung/)).toBeInTheDocument();
  expect(screen.getByText(/cần nhập lại file đăng ký/)).toBeInTheDocument();
  expect(screen.getByText("Học phần ngoài CTĐT áp dụng (1)")).toBeInTheDocument();
  expect(screen.getByText("Lịch sử theo học kỳ")).toBeInTheDocument();
  expect(screen.getByText("40 / 150 TC · 26.7%")).toBeInTheDocument();
  // The split into common part and track is left to the knowledge blocks and the term history.
  const tiles = [...document.querySelectorAll(".ant-statistic-title")].map((title) => title.textContent);
  expect(tiles).toContain("TC đang học");
  // Passed credits are the school's figure, already on the overview and the scores tab.
  expect(tiles).not.toContain("TC đạt (tích lũy)");
  expect(tiles).not.toContain("Phần chung");
  expect(tiles).not.toContain("Phần chuyên ngành");
});

it("leaves out the credits being studied when there are none", async () => {
  api({ studying: 0 });
  mount("/doi-chieu-tien-do/900002?term=11");
  expect(await screen.findByText("40 / 150 TC · 26.7%")).toBeInTheDocument();
  expect(screen.queryByText("TC đang học")).not.toBeInTheDocument();
});

it("reads the courses of a knowledge block inside the block", async () => {
  api();
  mount("/doi-chieu-tien-do/900002?term=11");
  const line = async (name: string) => (await screen.findByText(name)).closest("tr")!;
  const toggle = async (name: string) => fireEvent.click(within(await line(name)).getByRole("button", { name: /row/i }));
  // No list of courses stands on its own; a block with electives says how far they are.
  expect(within(await line("A6 — Toán học")).getByText("Tự chọn: 3 / 9 TC")).toBeInTheDocument();
  for (const title of [/Học phần bắt buộc \(/, /^Nhóm tự chọn$/, /Điều kiện không tích lũy/]) expect(screen.queryByText(title)).not.toBeInTheDocument();
  expect(screen.queryByText("Nhập môn")).not.toBeInTheDocument();
  // A block without courses of its own does not open.
  expect(within(await line("A — Đại cương")).queryByRole("button", { name: /row/i })).not.toBeInTheDocument();
  await toggle("A4 — Nhập môn ngành");
  expect(await screen.findByText("Nhập môn")).toBeInTheDocument();
  await toggle("A2 — Thể chất");
  expect(await screen.findByText("Thể chất 2")).toBeInTheDocument();
  await toggle("A6 — Toán học");
  expect(await screen.findByText(/3 \(\+3 đang học\) \/ 9 TC tối thiểu/)).toBeInTheDocument();
});

it("opens the blocks that still miss something and lists only what is missing", async () => {
  api();
  mount("/doi-chieu-tien-do/900002?term=11");
  fireEvent.click(await screen.findByRole("switch", { name: "Chỉ hiện chưa hoàn thành" }));
  expect(await screen.findByText("20CT2101D 2024-2025/HK02: Rớt")).toBeInTheDocument();
  expect(screen.getByText(/3 \(\+3 đang học\) \/ 9 TC tối thiểu/)).toBeInTheDocument();
  expect(screen.queryByText("Nhập môn")).not.toBeInTheDocument();
  expect(screen.queryByText("Thể chất 2")).not.toBeInTheDocument();
});

it("lines up the columns of the course tables inside the blocks", async () => {
  api();
  mount("/doi-chieu-tien-do/900002?term=11");
  fireEvent.click(await screen.findByRole("switch", { name: "Chỉ hiện chưa hoàn thành" }));
  await screen.findByText("20CT2101D 2024-2025/HK02: Rớt");
  const tables = [...document.querySelectorAll<HTMLTableElement>(".ant-table-expanded-row table")];
  expect(tables.length).toBeGreaterThan(1);
  // Each table sizes itself by its text unless every column but the course name has its own width.
  const widths = tables.map((table) => [...table.querySelectorAll("col")].map((col) => col.style.width));
  expect(widths[0].filter(Boolean)).toHaveLength(5);
  // The course name is bounded too, so TC stays near it; the spare room goes to the last column.
  expect(widths[0][1]).toBeTruthy();
  for (const own of widths) expect(own).toEqual(widths[0]);
  for (const table of tables) expect(table.style.tableLayout).toBe("fixed");
});

// The current term cannot be checked before its scores are finalized, so it would open empty.
it("opens on the latest checked term when the current one cannot be checked yet", async () => {
  api();
  const answer = fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/academic-terms/current")) return response({ item: { id: 12, academic_year_id: 4, code: "HK03" } });
    if (!url.endsWith("/api/v1/curriculum-progress?academic_term_id=12")) return answer(input, init);
    return response({ ...report, academic_term_id: 12, term_code: "HK03", scores_finalized: false, latest_run: null, counts: {}, items: [],
      latest_assessed_term: { academic_year_id: 4, academic_term_id: 11, year_study: "2025-2026", term_code: "HK02" } });
  });
  mount("/doi-chieu-tien-do");
  expect(await screen.findByText("Phần Chung")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Kỳ gần nhất có dữ liệu/ }));
  expect(await screen.findByText("Học kỳ này chưa chốt điểm nên chưa chạy được kiểm tra.")).toBeInTheDocument();
});
