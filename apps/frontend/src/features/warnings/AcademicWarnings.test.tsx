import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAdminPage } from "../../app/navigation";
import AcademicWarningsPage from "./AcademicWarningsPage";
import CriteriaSetsPage from "./CriteriaSetsPage";
import CriteriaSetDetailPage from "./CriteriaSetDetailPage";

const types = [
  { criterion_type: "TERM_GPA", name: "TB học kỳ", description: "TB kỳ dưới ngưỡng.", default_params: { first_term_min: 0.8, min: 1, level_margins: [1, 0.5, 0.2] } },
  { criterion_type: "CUMULATIVE_GPA_BY_YEAR", name: "TB tích lũy theo trình độ năm", description: "TB tích lũy dưới ngưỡng.", default_params: { credit_milestones: [35, 70, 105], min_by_year: [1.2, 1.4, 1.6, 1.8], level_margins: [1, 0.5, 0.2] } },
];
const criteria = types.map((type, index) => ({ criterion_type: type.criterion_type, params: type.default_params, is_enabled: true, sort_order: index + 1 }));
const set = { id: 1, code: "QC-08-2021", name: "Theo quy chế", description: "", is_default: true, criteria, created_at: "2026-11-06T00:00:00Z", updated_at: "2026-11-06T00:00:00Z" };
const run = { id: 7, academic_year_id: 10, academic_term_id: 20, year_code: "2026-2027", term_code: "HK01", criteria_set_id: 1, criteria_set_code: "QC-08-2021", criteria_set_name: "Theo quy chế",
  criteria_snapshot: { criteria }, cohort_ids: [], student_class_ids: [], cohort_codes: [], class_codes: [], student_count: 38, scores_finalized: true, level_counts: [30, 5, 1, 1, 1], copy_source: null, created_at: "2026-11-06T08:00:00Z" };
// An early run on HK01 that copied the cumulative GPA from the finalized HK02 of the year before (SPEC 09 §5.1).
const earlyRun = { ...run, scores_finalized: false, copy_source: { academic_term_id: 19, academic_year_id: 9, year_code: "2025-2026", term_code: "HK02", criteria: ["CUMULATIVE_GPA_BY_YEAR"] } };
const copySources = [
  { academic_term_id: 18, academic_year_id: 9, year_code: "2025-2026", term_code: "HK03", student_count: 12 },
  { academic_term_id: 19, academic_year_id: 9, year_code: "2025-2026", term_code: "HK02", student_count: 700 },
];
const result = {
  id: 3, student_id: "900001", student_name: "Sinh Viên Mẫu", class_code: "CTK46A", level: 4, score: 0.86, at_risk_count: 1,
  evidence: [
    { criterion_type: "TERM_GPA", status: "MET", level: 0, value: 2, threshold: 1, detail: "TB học kỳ 2, ngưỡng dưới 1." },
    { criterion_type: "CUMULATIVE_GPA_BY_YEAR", status: "VIOLATED", level: 4, value: 1.3, threshold: 1.4, detail: "TB tích lũy 1.3, trình độ năm thứ 2 (40 TC tích lũy), ngưỡng dưới 1.4." },
    { criterion_type: "OUTSTANDING_FAILED_CREDITS", status: "MET", level: 1, value: 3, threshold: 24, detail: "Nợ đọng 3 TC, ngưỡng trên 24 TC.", courses: [
      { course_code: "CT101", course_name: "Lập trình", credits: 3, status: "OUTSTANDING" },
      { course_code: "CT202", course_name: "Đồ họa", credits: 3, status: "REPLACED", note: "Thay bằng CT203 Thị giác máy tính (đạt), cùng nhóm tự chọn Tự chọn 1." },
    ] },
  ],
  has_official_warning: true, review_status: "PENDING", review_note: "", reviewed_at: null, run_id: 7, scores_finalized: true, updated_at: "2026-11-06T08:00:00Z",
  conduct_score: 72, conduct_term: { term_code: "HK01", year_code: "2026-2027" }, review_priority: false,
  conduct_priority: false, activity_held: 0, activity_joined: 0, activity_priority: false,
};
const earlyResult = {
  ...result, scores_finalized: false,
  evidence: [
    { criterion_type: "TERM_GPA", status: "PENDING_SCORES", level: null, value: null, threshold: null, detail: "Kỳ chưa chốt điểm; tiêu chí này được đánh giá sau khi chốt điểm kỳ." },
    { ...result.evidence[1], copied_from: { academic_term_id: 19, year_code: "2025-2026", term_code: "HK02", assessment_id: 501, run_id: 6 } },
  ],
};
const response = (body: unknown, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function api({ early = false, hidden = false, reopened = false, runs, sets = [set], items }: { early?: boolean; hidden?: boolean; reopened?: boolean; runs?: object[]; sets?: object[]; items?: object[] } = {}) {
  const calls: { method: string; url: string; body?: unknown }[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const path = new URL(url, "http://localhost").pathname;
    const catalog = (items: unknown[]) => response({ items, pagination: { page: 1, page_size: 100, total_count: items.length } });
    if (path.endsWith("/academic-terms/current")) return response({ item: { id: 20, academic_year_id: 10, code: "HK01" } });
    if (path.endsWith("/academic-years")) return catalog([{ id: 10, code: "2026-2027" }]);
    if (path.endsWith("/academic-terms")) return catalog([{ id: 20, academic_year_id: 10, code: "HK01" }]);
    if (path.endsWith("/student-classes")) return catalog([{ id: 30, code: "CTK46A", cohort_id: 40 }, { id: 31, code: "CTK47A", cohort_id: 41 }]);
    if (path.endsWith("/cohorts")) return catalog([{ id: 40, code: "DHCQ2022", name: "K46" }, { id: 41, code: "DHCQ2023", name: "K47" }]);
    if (path.endsWith("/finalization")) return response({ academic_term_id: 20, academic_year_id: 10, year_study: "2026-2027", term_code: "HK01", is_current: true,
      finalized: !early && !reopened, finalized_at: null, finalized_by: "", check: null, latest_finalized: null });
    if (path.endsWith("/run-preview")) return response(early || reopened
      ? { scores_finalized: false, student_count: 38, registered_students: 38, pending_students: 38, term_result_students: 0, copy_sources: copySources, copy_source_students: url.includes("copy_source_term_id=19") ? 35 : 0 }
      : { scores_finalized: true, student_count: 38, registered_students: 38, pending_students: 5, term_result_students: 30, copy_sources: [], copy_source_students: 0 });
    if (path.startsWith("/api/v1/students/900001/activities")) return response({
      term: { academic_term_id: 20, term_code: "HK01", year_code: "2026-2027" }, terms: [{ academic_term_id: 20, term_code: "HK01", year_code: "2026-2027" }],
      items: [{ activity_id: 1, name: "Hội thảo", ended_at: "2026-09-10T03:00:00Z", registration_status: null, attendance_status: null, evidence_status: null, attendance_recorded: true, joined: false }],
    });
    if (path.endsWith("/criteria-types")) return response(types);
    if (path.endsWith("/criteria-sets") && method === "GET") return response(sets);
    if (path.endsWith("/criteria-sets") && method === "POST") return response({ ...set, id: 2, is_default: false }, 201);
    if (path.startsWith("/api/v1/academic-warnings/criteria-sets/") && method === "PUT") return response(set);
    if (path.endsWith("/runs") && method === "GET") return response(runs ?? [hidden ? { ...run, totals_hidden: true, student_count: 0, level_counts: [] } : early ? earlyRun : run]);
    if (path.endsWith("/runs") && method === "POST") return response({ ...run, id: 8 }, 201);
    if (path.endsWith("/assessments")) return response({ items: items ?? [early ? earlyResult : result], level_counts: [30, 5, 1, 1, 1], unleveled: 0, pagination: { page: 1, page_size: 20, total_count: 1 } });
    if (path.startsWith("/api/v1/academic-warnings/assessments/")) return response({ id: 3, review_status: "DISMISSED", review_note: "Đã bảo lưu", reviewed_at: "2026-11-06T09:00:00Z" });
    return response({ error: { code: "not_found", message: "?", request_id: "x" } }, 404);
  });
  return calls;
}
function Arrival() {
  const location = useLocation();
  return <output data-testid="arrival">{JSON.stringify([location.pathname, location.state])}</output>;
}
function mount(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><ConfigProvider theme={{ token: { motion: false } }}><MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/canh-bao-hoc-tap" element={<AcademicWarningsPage />} />
    <Route path="/sinh-vien/:studentId/:tab?" element={<Arrival />} />
    <Route path="/bo-tieu-chi-canh-bao" element={<CriteriaSetsPage />} />
    <Route path="/bo-tieu-chi-canh-bao/:setId" element={<CriteriaSetDetailPage />} />
  </Routes></MemoryRouter></ConfigProvider></QueryClientProvider>);
}
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

const assessmentCalls = (calls: { url: string }[]) => calls.filter((call) => call.url.includes("/assessments?"));

it("opens the stored results of the current term with each criterion's level", async () => {
  const calls = api();
  mount("/canh-bao-hoc-tap");
  expect(await screen.findByText("Sinh Viên Mẫu")).toBeInTheDocument();
  expect(screen.getByText(/Lần chạy gần nhất lúc .*, bộ QC-08-2021, Tất cả sinh viên, 38 sinh viên/)).toBeInTheDocument();
  expect(screen.getByText("TB tích lũy theo trình độ năm: Vi phạm")).toBeInTheDocument();
  expect(screen.getByText("TC nợ đọng: Theo dõi")).toBeInTheDocument();
  expect(screen.getByText("86%")).toBeInTheDocument();
  // A criterion at the safe level is not listed.
  expect(screen.queryByText(/TB học kỳ:/)).not.toBeInTheDocument();
  expect(screen.getByText("Tất cả (38)")).toBeInTheDocument();
  expect(screen.getByText("Đã có QĐ")).toBeInTheDocument();
  expect(screen.queryByText(/Kỳ đã được mở lại/)).not.toBeInTheDocument();
  expect(assessmentCalls(calls).every((call) => call.url.includes("academic_term_id=20") && call.url.includes("level=&"))).toBe(true);
  expect(calls.some((call) => call.url.endsWith("/runs?academic_term_id=20"))).toBe(true);
  fireEvent.click(screen.getByText("Vi phạm (1)"));
  await waitFor(() => expect(assessmentCalls(calls).some((call) => call.url.includes("level=4"))).toBe(true));
  expect(getAdminPage("/bo-tieu-chi-canh-bao")).toMatchObject({ key: "/bo-tieu-chi-canh-bao", title: "Bộ tiêu chí cảnh báo", group: "Theo dõi & báo cáo" });
});

it("narrows the results to one criterion at one level, and clears it", async () => {
  const calls = api();
  mount("/canh-bao-hoc-tap");
  await screen.findByText("Sinh Viên Mẫu");
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Tiêu chí" }));
  fireEvent.click(await screen.findByTitle("TC không đạt trong kỳ: Nguy cơ"));
  await waitFor(() => expect(assessmentCalls(calls).at(-1)!.url).toContain("criterion=TERM_FAILED_CREDIT_RATIO%3A3"));
  fireEvent.click(screen.getByRole("button", { name: "Xóa lọc" }));
  await waitFor(() => expect(assessmentCalls(calls).at(-1)!.url).toContain("criterion=&"));
});
it("leaves the faculty total out of the last run for an advisor and asks only for the assigned classes", async () => {
  const calls = api({ hidden: true });
  mount("/canh-bao-hoc-tap");
  expect(await screen.findByText(/Lần chạy gần nhất/)).toHaveTextContent(/Tất cả sinh viên$/);
  await waitFor(() => expect(calls.some((call) => call.url.includes("/catalog/student-classes?") && call.url.includes("assigned=1"))).toBe(true));
});

it("asks for a review only from Chú ý upwards", async () => {
  api({ items: [
    { ...result, id: 4, level: 1, student_name: "Sinh Viên Theo Dõi" },
    { ...result, id: 5, level: 0, student_name: "Sinh Viên An Toàn" },
    { ...result, id: 6, level: 2, student_name: "Sinh Viên Chú Ý" },
  ] });
  mount("/canh-bao-hoc-tap");
  const row = (name: string) => within(screen.getByText(name).closest("tr")!);
  await screen.findByText("Sinh Viên Chú Ý");
  expect(row("Sinh Viên Chú Ý").getByText("Chờ xem xét")).toBeInTheDocument();
  expect(row("Sinh Viên Theo Dõi").queryByText("Chờ xem xét")).not.toBeInTheDocument();
  expect(row("Sinh Viên An Toàn").queryByText("Chờ xem xét")).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("Sinh Viên Theo Dõi"));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Mức Theo dõi không cần xem xét.")).toBeInTheDocument();
  expect(within(dialog).queryByRole("button", { name: "Lưu xem xét" })).not.toBeInTheDocument();
  expect(within(dialog).queryByLabelText("Ghi chú xem xét")).not.toBeInTheDocument();
});

it("records a review and runs the term again with the default set", async () => {
  const calls = api();
  mount("/canh-bao-hoc-tap");
  fireEvent.click(await screen.findByText("Sinh Viên Mẫu"));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("TB tích lũy 1.3, trình độ năm thứ 2 (40 TC tích lũy), ngưỡng dưới 1.4.")).toBeInTheDocument();
  expect(within(dialog).getByText("Theo dõi")).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: /expand row/i }));
  expect(await within(dialog).findByText("Thay bằng CT203 Thị giác máy tính (đạt), cùng nhóm tự chọn Tự chọn 1.")).toBeInTheDocument();
  expect(within(dialog).getByText("Còn nợ")).toBeInTheDocument();
  fireEvent.click(within(dialog).getByText("Bỏ qua"));
  fireEvent.change(within(dialog).getByLabelText("Ghi chú xem xét"), { target: { value: "Đã bảo lưu" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Lưu xem xét" }));
  await waitFor(() => expect(calls.find((call) => call.method === "PATCH")).toMatchObject({ url: "/api/v1/academic-warnings/assessments/3", body: { review_status: "DISMISSED", review_note: "Đã bảo lưu" } }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

  fireEvent.click(screen.getByRole("button", { name: "Chạy đánh giá" }));
  const runDialog = await screen.findByRole("dialog");
  await within(runDialog).findByText("QC-08-2021 — Theo quy chế (mặc định)");
  // The dialog states each criterion's rule and level ranges and warns that scores are still pending.
  expect(within(runDialog).getByText("TB học kỳ dưới 0.8 ở học kỳ đầu, dưới 1 ở các kỳ sau")).toBeInTheDocument();
  expect(within(runDialog).getAllByText("dưới ngưỡng + 1 · dưới ngưỡng + 0.5 · dưới ngưỡng + 0.2")).toHaveLength(2);
  expect(within(runDialog).getByText("Dữ liệu đến hết học kỳ 2026-2027/HK01")).toBeInTheDocument();
  expect(await within(runDialog).findByText("5 sinh viên còn học phần chờ điểm trong kỳ.")).toBeInTheDocument();
  fireEvent.mouseDown(within(runDialog).getByLabelText("Khóa đánh giá"));
  fireEvent.click(await screen.findByText("DHCQ2022 — K46"));
  fireEvent.mouseDown(within(runDialog).getByLabelText("Lớp đánh giá"));
  expect(screen.queryByTitle("CTK47A")).not.toBeInTheDocument();
  fireEvent.click(await screen.findByTitle("CTK46A"));
  await waitFor(() => expect(calls.some((call) => call.url.includes("/run-preview?academic_term_id=20&cohort_ids=40&student_class_ids=30"))).toBe(true));
  const before = assessmentCalls(calls).length;
  fireEvent.click(within(runDialog).getByRole("button", { name: "Chạy đánh giá" }));
  await waitFor(() => expect(calls.find((call) => call.method === "POST")?.body).toEqual({ academic_term_id: 20, criteria_set_id: 1, cohort_ids: [40], student_class_ids: [30] }));
  // The term's stored results are read again after the run.
  await waitFor(() => expect(assessmentCalls(calls).length).toBeGreaterThan(before));
});

it("opens a set and edits the level margins of a criterion in a drawer", async () => {
  const calls = api();
  mount("/bo-tieu-chi-canh-bao");
  expect(await screen.findByText("2/2")).toBeInTheDocument();
  expect(screen.queryByText("Tổng trọng số")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "QC-08-2021" }));
  // The set's page shows each criterion's rule and level ranges without opening a form.
  expect(await screen.findByText("TB học kỳ dưới 0.8 ở học kỳ đầu, dưới 1 ở các kỳ sau")).toBeInTheDocument();
  expect(screen.getAllByText("dưới ngưỡng + 0.2")).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Cấu hình TB học kỳ" }));
  const drawer = await screen.findByRole("dialog");
  // How a margin is read waits behind the icon of its heading.
  expect(within(drawer).queryByText(/^Biên cộng thêm vào ngưỡng/)).not.toBeInTheDocument();
  fireEvent.focus(within(drawer).getByRole("button", { name: "Giải thích" }));
  expect(await screen.findByText(/^Biên cộng thêm vào ngưỡng/)).toBeInTheDocument();
  fireEvent.change(within(drawer).getByLabelText("TB học kỳ mức 3"), { target: { value: "0.3" } });
  // The preview follows the draft before it is saved.
  expect(within(drawer).getByText("dưới ngưỡng + 0.3")).toBeInTheDocument();
  fireEvent.click(within(drawer).getByRole("button", { name: "Lưu tiêu chí" }));
  await waitFor(() => expect(calls.find((call) => call.method === "PUT")).toBeDefined());
  const put = calls.find((call) => call.method === "PUT")!;
  expect(put.url).toBe("/api/v1/academic-warnings/criteria-sets/1");
  expect(put.body).toEqual({ code: "QC-08-2021", name: "Theo quy chế", description: "", conduct_score_threshold: 65, criteria: [
    { criterion_type: "TERM_GPA", params: { first_term_min: 0.8, min: 1, level_margins: [1, 0.5, 0.3] }, is_enabled: true },
    { criterion_type: "CUMULATIVE_GPA_BY_YEAR", params: types[1].default_params, is_enabled: true },
  ] });
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

it("turns a criterion off from the set's page", async () => {
  const calls = api();
  mount("/bo-tieu-chi-canh-bao/1");
  fireEvent.click(await screen.findByRole("switch", { name: "Bật TB tích lũy theo trình độ năm" }));
  await waitFor(() => expect(calls.find((call) => call.method === "PUT")?.body).toMatchObject({ criteria: [
    { criterion_type: "TERM_GPA", is_enabled: true },
    { criterion_type: "CUMULATIVE_GPA_BY_YEAR", is_enabled: false },
  ] }));
});

it("saves a new conduct threshold and keeps it when a criterion changes", async () => {
  const calls = api({ sets: [{ ...set, conduct_score_threshold: 70 }] });
  mount("/bo-tieu-chi-canh-bao/1");
  const input = await screen.findByLabelText("Ngưỡng điểm rèn luyện");
  const save = screen.getByRole("button", { name: "Lưu ngưỡng" });
  expect(input).toHaveValue("70");
  expect(save).toBeDisabled();
  fireEvent.click(screen.getByRole("switch", { name: "Bật TB học kỳ" }));
  await waitFor(() => expect(calls.find((call) => call.method === "PUT")?.body).toMatchObject({ conduct_score_threshold: 70 }));
  fireEvent.change(input, { target: { value: "80" } });
  fireEvent.click(save);
  await waitFor(() => expect(calls.filter((call) => call.method === "PUT")).toHaveLength(2));
  expect(calls.filter((call) => call.method === "PUT")[1]!.body).toMatchObject({ code: "QC-08-2021", conduct_score_threshold: 80, criteria: [{ is_enabled: true }, { is_enabled: true }] });
});

it("creates a set with every criterion at its defaults and opens it", async () => {
  const calls = api();
  mount("/bo-tieu-chi-canh-bao");
  const add = await screen.findByRole("button", { name: "Thêm bộ tiêu chí" });
  await waitFor(() => expect(add).toBeEnabled());
  fireEvent.click(add);
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Mã bộ"), { target: { value: "THU-NGHIEM" } });
  fireEvent.change(within(dialog).getByLabelText("Tên bộ"), { target: { value: "Thử nghiệm" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Tạo bộ tiêu chí" }));
  await waitFor(() => expect(calls.find((call) => call.method === "POST")?.body).toEqual({ code: "THU-NGHIEM", name: "Thử nghiệm", description: "", conduct_score_threshold: 65, criteria: [
    { criterion_type: "TERM_GPA", params: types[0].default_params, is_enabled: true },
    { criterion_type: "CUMULATIVE_GPA_BY_YEAR", params: types[1].default_params, is_enabled: true },
  ] }));
  // The mock lists only set 1, so the new set's page reports it missing.
  expect(await screen.findByText("Không tìm thấy bộ tiêu chí.")).toBeInTheDocument();
});

it("copies the score criteria of an early run from the latest finalized main term and notes the source", async () => {
  const calls = api({ early: true });
  mount("/canh-bao-hoc-tap");
  // A tag marks the early run; what it means is told when asked.
  fireEvent.focus(await screen.findByRole("button", { name: "Đầu kỳ" }));
  expect(await screen.findByText("Kết quả của kỳ là sàng lọc đầu kỳ: dữ liệu tiêu chí TB tích lũy theo trình độ năm lấy từ kết quả đã chốt của kỳ HK02 2025-2026; các tiêu chí khác đánh giá trên kỳ hiện tại. Chạy lại sau khi chốt điểm kỳ.")).toBeInTheDocument();
  expect(screen.getByText("TB tích lũy theo trình độ năm: Vi phạm")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "Lấy từ kỳ HK02 2025-2026" })).toBeInTheDocument();
  // An early run of a term never closed has nothing official to lose.
  expect(screen.queryByText(/Kỳ đã được mở lại/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("Sinh Viên Mẫu"));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Chép từ kỳ HK02 2025-2026")).toBeInTheDocument();
  expect(within(dialog).getByText("Kỳ hiện tại")).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Đóng" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

  fireEvent.click(screen.getByRole("button", { name: "Chạy đánh giá" }));
  const runDialog = await screen.findByRole("dialog");
  // The summer term is newer, but the latest main term is the default source.
  expect(await within(runDialog).findByText("HK02 2025-2026 — 700 kết quả")).toBeInTheDocument();
  expect(await within(runDialog).findByText(/^35\/38 sinh viên trong phạm vi có kết quả ở kỳ HK02 2025-2026/)).toBeInTheDocument();
  await within(runDialog).findByText("QC-08-2021 — Theo quy chế (mặc định)");
  // Only the enabled score criteria of the set can be copied; the last run left TB học kỳ to wait for the scores.
  expect(within(runDialog).getByRole("checkbox", { name: "TC không đạt trong kỳ" })).toBeDisabled();
  expect(within(runDialog).getByRole("checkbox", { name: "TC nợ đọng" })).not.toBeChecked();
  expect(within(runDialog).getByRole("checkbox", { name: "TB học kỳ" })).not.toBeChecked();
  fireEvent.click(within(runDialog).getByRole("button", { name: "Chạy đánh giá" }));
  await waitFor(() => expect(calls.find((call) => call.method === "POST")?.body).toEqual({
    academic_term_id: 20, criteria_set_id: 1, cohort_ids: [], student_class_ids: [], copy_source_term_id: 19, copied_criteria: ["CUMULATIVE_GPA_BY_YEAR"],
  }));
});

const withOutstanding = { ...set, criteria: [...criteria, { criterion_type: "OUTSTANDING_FAILED_CREDITS", params: { max_credits: 24, level_cuts: [0, 8, 16] }, is_enabled: true, sort_order: 3 }] };
const openRunDialog = async () => {
  mount("/canh-bao-hoc-tap");
  fireEvent.click(await screen.findByRole("button", { name: "Chạy đánh giá" }));
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByText("QC-08-2021 — Theo quy chế (mặc định)");
  return dialog;
};

it("starts the run dialog with what the term's last early run copied", async () => {
  api({ early: true, sets: [withOutstanding], runs: [{ ...earlyRun, copy_source: { ...earlyRun.copy_source, academic_term_id: 18, term_code: "HK03", criteria: ["TERM_GPA", "OUTSTANDING_FAILED_CREDITS"] } }] });
  const dialog = await openRunDialog();
  expect(await within(dialog).findByText("HK03 2025-2026 — 12 kết quả")).toBeInTheDocument();
  expect(within(dialog).getByRole("checkbox", { name: "TB học kỳ" })).toBeChecked();
  expect(within(dialog).getByRole("checkbox", { name: "TC nợ đọng" })).toBeChecked();
  expect(within(dialog).getByRole("checkbox", { name: "TB tích lũy theo trình độ năm" })).not.toBeChecked();
});

it("leaves copying off when the term's last early run copied nothing", async () => {
  api({ early: true, runs: [{ ...earlyRun, copy_source: null }] });
  const dialog = await openRunDialog();
  expect(await within(dialog).findByRole("checkbox", { name: "Chép dữ liệu tiêu chí từ kết quả đã lưu của kỳ đã chốt" })).not.toBeChecked();
});

it("copies every score criterion but outstanding credits when the term has not been run", async () => {
  api({ early: true, sets: [withOutstanding], runs: [] });
  const dialog = await openRunDialog();
  expect(await within(dialog).findByText("HK02 2025-2026 — 700 kết quả")).toBeInTheDocument();
  expect(within(dialog).getByRole("checkbox", { name: "TB học kỳ" })).toBeChecked();
  expect(within(dialog).getByRole("checkbox", { name: "TB tích lũy theo trình độ năm" })).toBeChecked();
  expect(within(dialog).getByRole("checkbox", { name: "TC nợ đọng" })).not.toBeChecked();
});

it("says the results are from before the term was reopened and asks before overwriting them", async () => {
  const calls = api({ reopened: true });
  mount("/canh-bao-hoc-tap");
  expect(await screen.findByText("Kỳ đã được mở lại: kết quả dưới đây được tính khi kỳ còn chốt điểm.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Chạy đánh giá" }));
  const runDialog = await screen.findByRole("dialog");
  await within(runDialog).findByText("HK02 2025-2026 — 700 kết quả");
  const submit = within(runDialog).getByRole("button", { name: "Chạy đánh giá" });
  await waitFor(() => expect(submit).toBeEnabled());
  fireEvent.click(submit);
  expect(await screen.findByText("Ghi đè kết quả đã tính lúc chốt điểm?")).toBeInTheDocument();
  expect(calls.some((call) => call.method === "POST")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Ghi đè" }));
  await waitFor(() => expect(calls.find((call) => call.method === "POST")).toBeDefined());
});

it("opens the student on the warning tab with the way back to this filtered list", async () => {
  api();
  mount("/canh-bao-hoc-tap?year=10&term=20&level=4");
  fireEvent.click(await screen.findByRole("link", { name: "900001" }));
  expect(JSON.parse(screen.getByTestId("arrival").textContent!)).toEqual(["/sinh-vien/900001/canh-bao", { back: { to: "/canh-bao-hoc-tap?year=10&term=20&level=4", label: "Danh sách cảnh báo" } }]);
});

it("explains the index and the levels only when asked", async () => {
  api();
  mount("/canh-bao-hoc-tap");
  await screen.findByText("Sinh Viên Mẫu");
  expect(screen.queryByText(/không phải xác suất/)).not.toBeInTheDocument();
  expect(screen.queryByText(/không phải quyết định cảnh báo học vụ/)).not.toBeInTheDocument();
  fireEvent.focus(screen.getByRole("button", { name: "Mức rủi ro là gì" }));
  expect(await screen.findByText(/không phải xác suất/)).toBeInTheDocument();
  fireEvent.focus(screen.getByRole("button", { name: "Cách xếp mức" }));
  expect(await screen.findByText(/không phải quyết định cảnh báo học vụ/)).toBeInTheDocument();
});

const lowConduct = { ...result, id: 4, level: 1, student_name: "Sinh Viên Theo Dõi", conduct_score: 58, review_priority: true, conduct_priority: true };

it("shows the conduct score and labels the students to review first", async () => {
  api({ items: [lowConduct, { ...result, id: 5, level: 2, student_name: "Sinh Viên Thiếu Điểm", conduct_score: null }] });
  mount("/canh-bao-hoc-tap");
  const row = (name: string) => within(screen.getByText(name).closest("tr")!);
  await screen.findByText("Sinh Viên Theo Dõi");
  const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
  expect(headers.findIndex((text) => text?.startsWith("Rèn luyện"))).toBe(headers.findIndex((text) => text?.startsWith("Mức rủi ro")) + 1);
  // The term's own scores need no term in the heading.
  expect(screen.queryByRole("columnheader", { name: /2026-2027/ })).not.toBeInTheDocument();
  expect(row("Sinh Viên Theo Dõi").getByText("58")).toBeInTheDocument();
  expect(row("Sinh Viên Theo Dõi").getByText("Ưu tiên rà soát")).toBeInTheDocument();
  expect(row("Sinh Viên Theo Dõi").getByText("Chờ xem xét")).toBeInTheDocument();
  expect(row("Sinh Viên Thiếu Điểm").getByText("Chưa có điểm rèn luyện")).toBeInTheDocument();
  expect(row("Sinh Viên Thiếu Điểm").queryByText("Ưu tiên rà soát")).not.toBeInTheDocument();
  fireEvent.click(screen.getByText("Sinh Viên Theo Dõi"));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Điểm rèn luyện")).toBeInTheDocument();
  expect(within(dialog).getByText("HK01 2026-2027")).toBeInTheDocument();
  expect(within(dialog).getByRole("button", { name: "Lưu xem xét" })).toBeInTheDocument();
});

it("names the term of the scores when the assessed term has none", async () => {
  api({ items: [{ ...result, conduct_term: { term_code: "HK02", year_code: "2025-2026" } }] });
  mount("/canh-bao-hoc-tap");
  expect(await screen.findByRole("columnheader", { name: /Rèn luyện HK02 2025-2026/ })).toBeInTheDocument();
});

it("filters to the students labelled for review, and clears it", async () => {
  const calls = api();
  mount("/canh-bao-hoc-tap");
  await screen.findByText("Sinh Viên Mẫu");
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Rèn luyện" }));
  fireEvent.click(await screen.findByTitle("Ưu tiên rà soát"));
  await waitFor(() => expect(assessmentCalls(calls).at(-1)!.url).toContain("priority=1"));
  fireEvent.click(screen.getByRole("button", { name: "Xóa lọc" }));
  await waitFor(() => expect(assessmentCalls(calls).at(-1)!.url).toContain("priority=&"));
});

it("says what to do in one column, leaving the level and the conduct score bare", async () => {
  const student = (id: number, level: number, conduct_score: number | null, review_priority = false) => ({ ...result, id, level, conduct_score, review_priority, conduct_priority: review_priority, student_name: `SV ${id}` });
  api({ items: [student(11, 4, 40), student(12, 3, 90), student(13, 4, null), student(15, 2, 40, true), student(16, 0, 40)] });
  mount("/canh-bao-hoc-tap");
  await screen.findByText("SV 11");
  const headers = screen.getAllByRole("columnheader").map((h) => h.textContent ?? "");
  const cell = (name: string, column: string) => screen.getByText(name).closest("tr")!.cells[headers.findIndex((text) => text.startsWith(column))].textContent;
  expect(["SV 11", "SV 12", "SV 13", "SV 15", "SV 16"].map((name) => cell(name, "Việc cần làm")))
    .toEqual(["Cần xử lý ngay", "Cần xử lý ngay", "Cần xử lý ngay", "Ưu tiên rà soát", "—"]);
  expect([cell("SV 11", "Mức cảnh báo"), cell("SV 15", "Rèn luyện")]).toEqual(["Vi phạm", "40"]);
  fireEvent.click(screen.getByText("SV 13"));
  expect(within(await screen.findByRole("dialog")).getByText("Cần xử lý ngay")).toBeInTheDocument();
});

it("opens the review from the row itself, with no button in the table", async () => {
  api({ items: [{ ...result, id: 21, level: 2, student_name: "SV cần xem xét" }, { ...result, id: 22, level: 0, student_name: "SV an toàn" }] });
  mount("/canh-bao-hoc-tap");
  const row = (await screen.findByText("SV cần xem xét")).closest("tr")!;
  expect(screen.queryByRole("button", { name: /^(Ghi nhận|Xem)$/ })).not.toBeInTheDocument();
  fireEvent.click(within(row).getByText("Chờ xem xét"));
  expect(within(await screen.findByRole("dialog")).getByRole("button", { name: "Lưu xem xét" })).toBeInTheDocument();
});

it("names no term when the student has no conduct score", async () => {
  api({ items: [{ ...result, conduct_score: null, conduct_term: { term_code: "HK02", year_code: "2025-2026" } }] });
  mount("/canh-bao-hoc-tap");
  fireEvent.click(await screen.findByText("Sinh Viên Mẫu"));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText("Chưa có điểm rèn luyện")).toBeInTheDocument();
  expect(dialog.queryByText("HK02 2025-2026")).not.toBeInTheDocument();
});

it("closes the review on an outside click only while nothing was changed", async () => {
  api({ items: [{ ...result, id: 31, level: 2, student_name: "SV gõ ghi chú" }] });
  mount("/canh-bao-hoc-tap");
  const clickBeside = () => {
    const beside = document.querySelector<HTMLElement>(".ant-modal-wrap")!;
    fireEvent.mouseDown(beside);
    fireEvent.mouseUp(beside);
    fireEvent.click(beside);
  };
  const row = (await screen.findByText("SV gõ ghi chú")).closest("tr")!;
  fireEvent.click(within(row).getByText("Chờ xem xét"));
  await screen.findByRole("dialog");
  clickBeside();
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  fireEvent.click(within(row).getByText("Chờ xem xét"));
  fireEvent.change(await screen.findByLabelText("Ghi chú xem xét"), { target: { value: "Đã gọi" } });
  clickBeside();
  expect(screen.getByLabelText("Ghi chú xem xét")).toHaveValue("Đã gọi");
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});

it("shows why a student is put first for review: the score is marked and the label tells the rule", async () => {
  const student = (id: number, conduct_score: number, review_priority: boolean) => ({ ...result, id, level: 2, conduct_score, review_priority, conduct_priority: review_priority, student_name: `SV ${id}` });
  api({ items: [student(41, 64, true), student(42, 65, false)] });
  mount("/canh-bao-hoc-tap");
  await screen.findByText("SV 41");
  expect(screen.getByText("64")).toHaveClass("conduct-priority");
  expect(screen.getByText("65")).not.toHaveClass("conduct-priority");
  expect(screen.queryByText("Điểm rèn luyện 64, dưới 65")).not.toBeInTheDocument();
  fireEvent.focus(screen.getByText("Ưu tiên rà soát"));
  expect(await screen.findByText("Điểm rèn luyện 64, dưới 65")).toBeInTheDocument();
});

it("names the threshold in use on the list, on the label and before a run", async () => {
  api({ sets: [{ ...set, conduct_score_threshold: 70 }],
    items: [{ ...result, id: 43, level: 2, conduct_score: 72, conduct_score_threshold: 80, conduct_priority: true, review_priority: true }] });
  mount("/canh-bao-hoc-tap");
  fireEvent.focus(await screen.findByText("Ưu tiên rà soát"));
  expect(await screen.findByText("Điểm rèn luyện 72, dưới 80")).toBeInTheDocument();
  fireEvent.focus(screen.getByRole("button", { name: "Điểm rèn luyện dùng thế nào" }));
  expect(await screen.findByText(/Điểm dưới 80: sinh viên Theo dõi, Chú ý/)).toBeInTheDocument();
  // The stored results used 80; the next run will use the set's 70.
  fireEvent.click(screen.getByRole("button", { name: "Chạy đánh giá" }));
  expect(await screen.findByText("Ưu tiên rà soát: sinh viên Theo dõi, Chú ý có điểm rèn luyện dưới 70.")).toBeInTheDocument();
});

const absent = { ...result, id: 51, level: 1, student_name: "SV Vắng", conduct_score: 80, review_priority: true, activity_held: 8, activity_joined: 0, activity_priority: true };

it("shows how many activities each student joined, beside the conduct score", async () => {
  api({ items: [absent,
    { ...absent, id: 53, level: 3, student_name: "SV Nguy Cơ", review_priority: false, activity_priority: false },
    { ...result, id: 54, level: 2, student_name: "SV Chưa Có" }] });
  mount("/canh-bao-hoc-tap");
  await screen.findByText("SV Vắng");
  const headers = screen.getAllByRole("columnheader").map((header) => header.textContent ?? "");
  const column = (name: string) => headers.findIndex((text) => text.startsWith(name));
  const cell = (student: string, name: string) => screen.getByText(student).closest("tr")!.cells[column(name)];
  expect(column("Hoạt động")).toBe(column("Rèn luyện") + 1);
  expect([cell("SV Vắng", "Hoạt động"), cell("SV Nguy Cơ", "Hoạt động"), cell("SV Chưa Có", "Hoạt động")].map((c) => c.textContent))
    .toEqual(["0/8", "0/8", "Chưa có dữ liệu hoạt động"]);
  expect(cell("SV Nguy Cơ", "Việc cần làm").textContent).toBe("Cần xử lý ngay");
  // The colour marks the number behind the label: the activities here, not the conduct score.
  expect(within(cell("SV Vắng", "Hoạt động")).getByText("0/8")).toHaveClass("conduct-priority");
  expect(within(cell("SV Vắng", "Rèn luyện")).queryByText("80")?.className ?? "").not.toContain("conduct-priority");
  expect(cell("SV Vắng", "Rèn luyện").querySelector(".conduct-priority")).toBeNull();
  expect(cell("SV Nguy Cơ", "Hoạt động").querySelector(".conduct-priority")).toBeNull();
  fireEvent.click(screen.getByText("SV Vắng"));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText("Hoạt động")).toBeInTheDocument();
  expect(dialog.getByText("0/8")).toBeInTheDocument();
});

it("tells every reason of the label, one to a line", async () => {
  api({ items: [absent, { ...absent, id: 52, student_name: "SV Hai Lý Do", conduct_score: 58, conduct_priority: true }] });
  mount("/canh-bao-hoc-tap");
  const label = async (student: string) => within((await screen.findByText(student)).closest("tr")!).getByText("Ưu tiên rà soát");
  const absence = "Không tham gia hoạt động nào trong 8 hoạt động đã diễn ra";
  fireEvent.focus(await label("SV Vắng"));
  expect(await screen.findByText(absence)).toBeInTheDocument();
  expect(screen.queryByText(/dưới 65$/)).not.toBeInTheDocument();
  fireEvent.blur(await label("SV Vắng"));
  fireEvent.focus(await label("SV Hai Lý Do"));
  const conduct = await screen.findByText("Điểm rèn luyện 58, dưới 65");
  expect([...conduct.parentElement!.children].map((line) => line.textContent)).toEqual(["Điểm rèn luyện 58, dưới 65", absence]);
});

it("filters to the students labelled for missing every activity, and clears it", async () => {
  const calls = api();
  mount("/canh-bao-hoc-tap");
  await screen.findByText("Sinh Viên Mẫu");
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Hoạt động" }));
  fireEvent.click(await screen.findByTitle("Ưu tiên rà soát"));
  await waitFor(() => expect(assessmentCalls(calls).at(-1)!.url).toContain("activity=1"));
  expect(assessmentCalls(calls).at(-1)!.url).toContain("priority=&");
  fireEvent.click(screen.getByRole("button", { name: "Xóa lọc" }));
  await waitFor(() => expect(assessmentCalls(calls).at(-1)!.url).toContain("activity=&"));
});

it("shows the student's activities inside the review dialog, keeping what was typed", async () => {
  const calls = api();
  mount("/canh-bao-hoc-tap");
  await screen.findByText("Sinh Viên Mẫu");
  fireEvent.click(screen.getByText("Chờ xem xét"));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Ghi chú xem xét"), { target: { value: "Đang gõ dở" } });
  expect(calls.some((call) => call.url.includes("/activities"))).toBe(false);
  fireEvent.click(within(dialog).getByRole("button", { name: "Xem các hoạt động" }));
  const cell = await within(dialog).findByText("Hội thảo");
  expect(calls.at(-1)!.url).toBe("/api/v1/students/900001/activities?academic_term_id=20");
  const headers = within(cell.closest<HTMLElement>(".ant-table")!).getAllByRole("columnheader").map((header) => header.textContent?.trim()).filter(Boolean);
  expect(headers).toEqual(["Hoạt động", "Ngày", "Đăng ký", "Có mặt", "Minh chứng", "Kết quả"]);
  expect(within(cell.closest("tr")!).getAllByRole("cell").map((item) => item.textContent)).toEqual(["Hội thảo", "10/9/2026", "Không đăng ký", "—", "—", "Không tham gia"]);
  expect(screen.queryByTestId("arrival")).not.toBeInTheDocument();
  expect(within(dialog).getByLabelText("Ghi chú xem xét")).toHaveValue("Đang gõ dở");
  fireEvent.click(within(dialog).getByRole("button", { name: "Ẩn các hoạt động" }));
  expect(within(dialog).queryByText("Hội thảo")).not.toBeInTheDocument();
});

it("opens the profile from the review dialog in a new tab, leaving the dialog open", async () => {
  api();
  mount("/canh-bao-hoc-tap");
  await screen.findByText("Sinh Viên Mẫu");
  fireEvent.click(screen.getByText("Chờ xem xét"));
  const link = within(await screen.findByRole("dialog")).getByRole("link", { name: "Mở hồ sơ 360" });
  expect(link).toHaveAttribute("href", "/sinh-vien/900001");
  expect(link).toHaveAttribute("target", "_blank");
});
