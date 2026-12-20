import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SessionContext } from "../auth/session";
import { nonAdminSession } from "../auth/testSession";
import type { AdminSession } from "../../shared/api/client";
import { getAdminPage } from "../../app/navigation";
import CourseScoreDetailPage from "./CourseScoreDetailPage";
import CourseScoreImport from "./CourseScoreImport";
import CourseScoresPage from "./CourseScoresPage";

const result = (overrides = {}) => ({
  student_id: "900001", name: "Sinh Viên Mẫu", academic_year_id: 10, academic_term_id: 20, year_study: "2026-2027", term_code: "HK01", class_code: "CTK46A",
  term_gpa_4: 2.2, term_gpa_10: 6.46, term_passed_credits: 30, cumulative_gpa_4: 2.08, cumulative_gpa_10: 6.24, cumulative_passed_credits: 106, cumulative_studied_credits: 131,
  classification: "Trung bình", ...overrides,
});
const course = (overrides = {}) => ({
  id: 1, course_code: "20CT1203", course_name: "Đồ họa ứng dụng", credits: 3, is_non_accumulating: false, is_civic_activity: false, result_status: "FAILED",
  score_imported: true, score_10: 2.3, score_4: 0, letter_grade: "F", attempt: 2, attempt_total: 2, ...overrides,
});
const response = (body: unknown) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });

function api(handler: (url: string, init?: RequestInit) => unknown, finalization: object = {}) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    const path = new URL(url, "http://localhost").pathname;
    const catalog = (items: unknown[]) => response({ items, pagination: { page: 1, page_size: 100, total_count: items.length } });
    if (path.endsWith("/academic-terms/current")) return response({ item: { id: 20, academic_year_id: 10, code: "HK01" } });
    if (path.endsWith("/academic-years")) return catalog([{ id: 10, code: "2026-2027" }]);
    if (path.endsWith("/academic-terms")) return catalog([{ id: 20, academic_year_id: 10, code: "HK01" }]);
    if (path.endsWith("/student-classes")) return catalog([{ id: 30, code: "CTK46A" }]);
    if (path.endsWith("/finalization")) return response({ academic_term_id: 20, academic_year_id: 10, year_study: "2026-2027", term_code: "HK01", is_current: true, finalized: false, finalized_at: null, finalized_by: "",
      check: { registered_students: 714, pending_students: 714, term_results: 714, zero_gpa_students: 130, without_term_result: 0 }, latest_finalized: null, ...finalization });
    return response(handler(url, init));
  });
  return calls;
}
function mount(path: string, session: AdminSession | null = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<SessionContext.Provider value={session}><QueryClientProvider client={client}><ConfigProvider theme={{ token: { motion: false } }}><MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/diem-so" element={<CourseScoresPage />} />
    <Route path="/diem-so/:studentId/:termId?" element={<CourseScoreDetailPage />} />
    <Route path="/import" element={<CourseScoreImport onClose={() => {}} />} />
  </Routes></MemoryRouter></ConfigProvider></QueryClientProvider></SessionContext.Provider>);
}
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

it("shows no faculty counts when the finalization comes without them", async () => {
  api(() => ({ items: [result({})], pagination: { page: 1, page_size: 20, total_count: 1 } }), { check: null });
  mount("/diem-so");
  expect(await screen.findByText(/chưa chốt điểm\./)).toBeInTheDocument();
  expect(screen.queryByText("SV có đăng ký")).not.toBeInTheDocument();
});

it("lists source term results for the current term and shows empty values as a dash", async () => {
  const calls = api(() => ({ items: [result({ term_gpa_4: null, term_gpa_10: null, term_passed_credits: null })], pagination: { page: 1, page_size: 20, total_count: 1 } }));
  mount("/diem-so");
  expect(await screen.findByText("Sinh Viên Mẫu")).toBeInTheDocument();
  expect(screen.getByText("2.08")).toBeInTheDocument();
  expect(screen.getAllByText("—")).toHaveLength(3);
  expect(calls.filter((url) => url.includes("/term-results")).every((url) => url.includes("academic_term_id=20"))).toBe(true);
  expect(getAdminPage("/diem-so/900001/20")?.section).toBe("Điểm học phần");
});

it("opens on the current term, not the latest one with finalized scores", async () => {
  const calls = api(() => ({ items: [result({})], pagination: { page: 1, page_size: 20, total_count: 1 } }),
    { latest_finalized: { academic_term_id: 19, academic_year_id: 9, year_study: "2025-2026", term_code: "HK02" } });
  mount("/diem-so");
  expect(await screen.findByText("Sinh Viên Mẫu")).toBeInTheDocument();
  expect(await screen.findByText(/chưa chốt điểm\./)).toBeInTheDocument();
  const lists = calls.filter((url) => url.includes("/term-results"));
  expect(lists.length).toBeGreaterThan(0);
  expect(lists.every((url) => url.includes("academic_year_id=10&academic_term_id=20"))).toBe(true);
});

it("shows a term's source summary, absences and attempts without imported scores", async () => {
  api(() => ({
    student_id: "900001", name: "Sinh Viên Mẫu", class_code: "CTK46A", program_code: "CQ22CT-PM",
    recognitions: [
      { id: 1, kind: "TRANSFER", year_study: "", term_code: "", course_code: "20CT1101", course_name: "Nhập môn ngành CNTT", credits: 3, is_non_accumulating: false, score_10: 7.7, score_4: 3, letter_grade: "B" },
      { id: 2, kind: "EXEMPT", year_study: "", term_code: "", course_code: "QP2103D", course_name: "Giáo dục quốc phòng và an ninh", credits: 2, is_non_accumulating: true, score_10: null, score_4: null, letter_grade: "M" },
    ],
    terms: [
      { academic_term_id: 20, year_study: "2026-2027", term_code: "HK01", scores_finalized: false, result: null, courses: [course({ id: 4, score_imported: false, score_10: null, score_4: null, letter_grade: "", result_status: "PENDING", attempt: 1, attempt_total: 1 })] },
      { academic_term_id: 19, year_study: "2025-2026", term_code: "HK02", scores_finalized: true, result: result({ academic_term_id: 19 }), courses: [
        course(),
        course({ id: 2, course_code: "20CT3103D", course_name: "Phát triển ứng dụng Web", score_10: null, score_4: null, letter_grade: "VT", result_status: "ABSENT", attempt: 1, attempt_total: 1 }),
        course({ id: 3, course_code: "SHCD-CK2", course_name: "Sinh hoạt công dân 2", credits: 0, is_civic_activity: true, result_status: "PENDING", score_10: null, score_4: null, letter_grade: "", attempt: 0, attempt_total: 0 }),
      ] },
    ],
  }));
  mount("/diem-so/900001");
  expect(await screen.findByText(/Chưa nhập điểm của kỳ này/)).toBeInTheDocument();
  expect(screen.getByText("Miễn / chuyển điểm")).toBeInTheDocument();
  expect(screen.getByText("Chuyển điểm")).toBeInTheDocument();
  expect(screen.getByText("7.7")).toBeInTheDocument();
  expect(screen.getByText("Miễn")).toBeInTheDocument();
  fireEvent.click(screen.getAllByText("2025-2026 / HK02")[0]!);
  expect(await screen.findByText("Trung bình")).toBeInTheDocument();
  expect(screen.getByText("Lượt 2/2")).toBeInTheDocument();
  expect(screen.getByText("VT")).toBeInTheDocument();
  expect(screen.getByText("Vắng thi")).toBeInTheDocument();
  expect(screen.queryByText("Sinh hoạt công dân 2")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("switch", { name: "Hiện sinh hoạt công dân" }));
  expect(screen.getByText("Sinh hoạt công dân 2")).toBeInTheDocument();
});

const civicTerm = (id: number, code: string) => ({
  academic_term_id: id, year_study: "2025-2026", term_code: code, scores_finalized: true, result: result({ academic_term_id: id, term_gpa_4: null }),
  courses: [course({ id, course_code: `SHCD-${id}`, is_civic_activity: true, result_status: "PENDING", attempt: 0, attempt_total: 0 })],
});
const profileOf = (terms: object[]) => ({ student_id: "900001", name: "Sinh Viên Mẫu", class_code: "CTK46A", program_code: "CQ22CT-PM", recognitions: [], terms });

it("lists only the terms the student took a course in", async () => {
  api(() => profileOf([
    civicTerm(19, "HK02"),
    // Registered and absent from every exam is still a term of study.
    { academic_term_id: 18, year_study: "2024-2025", term_code: "HK02", scores_finalized: true, result: result({ academic_term_id: 18 }), courses: [course({ id: 5, result_status: "ABSENT", attempt: 1, attempt_total: 1 })] },
  ]));
  mount("/diem-so/900001/19");
  const terms = await screen.findByRole("navigation", { name: "Các học kỳ" });
  expect(within(terms).getAllByRole("link").map((link) => link.querySelector("span")?.textContent)).toEqual(["2024-2025 / HK02"]);
  // A link to a hidden term falls back to the latest one listed.
  expect(within(terms).getByRole("link")).toHaveAttribute("aria-current", "page");
});

it("says so when the student has taken no course in any term", async () => {
  api(() => profileOf([civicTerm(19, "HK02"), civicTerm(17, "HK01")]));
  mount("/diem-so/900001");
  expect(await screen.findByText("Sinh viên chưa có học kỳ nào có học phần, ngoài sinh hoạt công dân.")).toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "Các học kỳ" })).not.toBeInTheDocument();
});

it("blocks confirmation while the preview has errors and sends the unmodified file", async () => {
  const contents = JSON.stringify([{ NamHoc: "2026-2027", DanhSachDiem: [] }]);
  const bodies: string[] = [];
  const preview = { student_id: "900001", total: 2, create: 0, update: 0, unchanged: 0, missing_from_file: 0, terms_create: 0, terms_update: 0, terms_unchanged: 0, terms: [], preview_token: "", needs_confirmation: false, confirmed: false };
  let blocked = true;
  api((url, init) => {
    if (init?.body) bodies.push(String(init.body));
    if (url.includes("/imports/preview")) return blocked
      ? { ...preview, errors: [{ row: 1, message: "StudyUnitID 22120CT1101 chưa có đăng ký; cần nhập đăng ký học phần của file này trước." }] }
      : { ...preview, create: 2, terms_create: 1, errors: [], preview_token: "token", terms: [{ year_study: "2026-2027", term_code: "HK01", rows: 2, scored: 1, absent: 1, term_gpa_4: 1.5, cumulative_gpa_4: 2.5, classification: "Khá" }] };
    expect(url).toContain("preview_token=token");
    return { ...preview, errors: [], confirmed: true };
  });
  mount("/import");
  const file = new File([contents], "900001.json", { type: "application/json" });
  Object.defineProperty(file, "text", { value: async () => contents });
  fireEvent.change(screen.getByLabelText("File JSON điểm học phần"), { target: { files: [file] } });
  await screen.findByText("900001.json");
  const confirm = () => screen.getByRole("button", { name: "Xác nhận nhập" });
  fireEvent.click(screen.getByRole("button", { name: "Xem trước" }));
  expect(await screen.findByText(/chưa có đăng ký/)).toBeInTheDocument();
  expect(confirm()).toBeDisabled();
  expect(bodies[0]).toBe(contents);
  blocked = false;
  fireEvent.click(screen.getByRole("button", { name: "Xem trước" }));
  expect(await screen.findByText("Khá")).toBeInTheDocument();
  await waitFor(() => expect(confirm()).toBeEnabled());
  fireEvent.click(confirm());
  expect(await screen.findByText("Đã nhập điểm học phần thành công.")).toBeInTheDocument();
});

it("finalizes the scores of the selected term after confirming what is missing", async () => {
  const posts: string[] = [];
  const calls = api((url, init) => {
    if (init?.method === "POST") {
      posts.push(url);
      return { academic_term_id: 20, academic_year_id: 10, year_study: "2026-2027", term_code: "HK01", is_current: true, finalized: true, finalized_at: "2026-11-15T09:00:00Z", finalized_by: "Chuyên viên A",
        check: { registered_students: 714, pending_students: 714, term_results: 714, zero_gpa_students: 130, without_term_result: 0 }, latest_finalized: null };
    }
    return { items: [result()], pagination: { page: 1, page_size: 20, total_count: 1 } };
  });
  mount("/diem-so");
  expect(await screen.findByText("Kỳ 2026-2027/HK01 chưa chốt điểm.")).toBeInTheDocument();
  expect(calls.some((url) => url.endsWith("/course-scores/terms/20/finalization"))).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Chốt điểm kỳ" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Kỳ chưa đủ điểm.")).toBeInTheDocument();
  // Scores are still missing, so closing the term takes a second, deliberate step.
  const ok = () => within(dialog).getByRole("button", { name: "Chốt điểm" });
  expect(ok()).toBeDisabled();
  fireEvent.click(within(dialog).getByRole("checkbox", { name: "Vẫn chốt khi chưa đủ điểm" }));
  fireEvent.click(ok());
  await waitFor(() => expect(posts).toEqual(["/api/v1/course-scores/terms/20/finalize"]));
});

it("closes a term with every score in without an extra tick", async () => {
  api(() => ({ items: [result()], pagination: { page: 1, page_size: 20, total_count: 1 } }),
    { check: { registered_students: 714, pending_students: 0, term_results: 714, zero_gpa_students: 0, without_term_result: 0 } });
  mount("/diem-so");
  fireEvent.click(await screen.findByRole("button", { name: "Chốt điểm kỳ" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByRole("button", { name: "Chốt điểm" })).toBeEnabled();
  expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument();
});

it("says what stays and what is hidden before reopening a closed term", async () => {
  api(() => ({ items: [result({})], pagination: { page: 1, page_size: 20, total_count: 1 } }), { finalized: true, finalized_at: "2026-11-06T08:00:00Z" });
  mount("/diem-so");
  fireEvent.click(await screen.findByRole("button", { name: "Mở lại kỳ" }));
  expect(await screen.findByText("Cho tới khi chốt lại, điểm của kỳ không được dùng cho thống kê, trang Tổng quan và kết quả kiểm tra CTĐT của kỳ được ẩn. Kết quả cảnh báo học tập đã chạy vẫn được giữ và hiển thị.")).toBeInTheDocument();
});

// A dean or an advisor cannot finalize: no instruction to do it and none of the administrator's checks.
it("tells a reader who cannot finalize only what is not counted yet", async () => {
  api(() => ({ items: [result({})], pagination: { page: 1, page_size: 20, total_count: 1 } }));
  mount("/diem-so", nonAdminSession);
  expect(await screen.findByText(/chưa chốt điểm\./)).toBeInTheDocument();
  expect(screen.getByText(/chưa được dùng cho thống kê/)).toBeInTheDocument();
  expect(screen.queryByText(/Chốt điểm sau khi/)).not.toBeInTheDocument();
  expect(screen.queryByText("SV có đăng ký")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Chốt điểm kỳ" })).not.toBeInTheDocument();
});

it("does not tell a reader who cannot reopen a term to reopen it", async () => {
  api(() => ({ items: [result({})], pagination: { page: 1, page_size: 20, total_count: 1 } }), { finalized: true, finalized_at: "2026-11-06T08:00:00Z" });
  mount("/diem-so", nonAdminSession);
  expect(await screen.findByText(/đã chốt điểm/)).toBeInTheDocument();
  expect(screen.queryByText(/cần mở lại kỳ trước/)).not.toBeInTheDocument();
});
