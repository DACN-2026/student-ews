import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import CourseRegistrationImport from "./CourseRegistrationImport";

const response = (body: unknown) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
const preview = {
  student_id: "900001", study_program_code: "CQ22CT-PM", total: 2, create: 2, update: 0, unchanged: 0, missing_from_file: 1,
  terms: [{ year_study: "2026-2027", term_code: "HK01", rows: 2, credits: 8, non_accumulating_credits: 0, civic_activities: 1, without_score: 1 }],
  recognitions: [{ row: 1, kind: "EXEMPT", year_study: "", term_code: "", course_code: "QP2103D", course_name: "Giáo dục quốc phòng và an ninh", credits: 2, letter_grade: "M", action: "create" }],
  errors: [], warnings: ["Họ tên nguồn khác hồ sơ"], preview_token: "first", needs_confirmation: false, confirmed: false,
};
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><ConfigProvider theme={{ token: { motion: false } }}><CourseRegistrationImport onClose={() => {}} /></ConfigProvider></QueryClientProvider>);
}
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

it("sends the unmodified file, shows the term summary and re-previews a stale confirmation", async () => {
  let stale = true;
  const bodies: string[] = [];
  const contents = JSON.stringify([{ NamHoc: "2026-2027", DanhSachDiem: [] }]);
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (init?.body) bodies.push(String(init.body));
    if (url.includes("/imports/preview")) return response({ ...preview, preview_token: stale ? "first" : "fresh" });
    if (stale) { stale = false; return response({ ...preview, needs_confirmation: true }); }
    expect(url).toContain("preview_token=fresh");
    return response({ ...preview, confirmed: true });
  });
  mount();
  const confirmButton = () => screen.getByRole("button", { name: "Xác nhận nhập" });
  expect(confirmButton()).toBeDisabled();
  const file = new File([contents], "900001-CQ22CT-PM.json", { type: "application/json" });
  Object.defineProperty(file, "text", { value: async () => contents });
  fireEvent.change(screen.getByLabelText("File JSON đăng ký học phần"), { target: { files: [file] } });
  await screen.findByText("900001-CQ22CT-PM.json");
  fireEvent.click(screen.getByRole("button", { name: "Xem trước" }));
  expect(await screen.findByText(/Sinh viên 900001/)).toBeInTheDocument();
  expect(bodies[0]).toBe(contents);
  expect(screen.getByText("Họ tên nguồn khác hồ sơ")).toBeInTheDocument();
  expect(screen.getByText(/1 đăng ký hoặc miễn\/chuyển điểm đã lưu không có trong file/)).toBeInTheDocument();
  expect(screen.getByText("Miễn / chuyển điểm (1)")).toBeInTheDocument();
  expect(screen.getByText("QP2103D")).toBeInTheDocument();
  expect(screen.getByText("Miễn")).toBeInTheDocument();
  fireEvent.click(confirmButton());
  expect(await screen.findByText(/Dữ liệu đã thay đổi/)).toBeInTheDocument();
  expect(confirmButton()).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Xem trước" }));
  await waitFor(() => expect(confirmButton()).toBeEnabled());
  fireEvent.click(confirmButton());
  expect(await screen.findByText("Đã nhập đăng ký học phần thành công.")).toBeInTheDocument();
});

it("rejects an empty file before calling the API", async () => {
  const mock = vi.fn(async () => response({}));
  vi.stubGlobal("fetch", mock);
  mount();
  fireEvent.change(screen.getByLabelText("File JSON đăng ký học phần"), { target: { files: [new File([], "empty.json")] } });
  expect(await screen.findByText("File rỗng, không có dữ liệu đăng ký.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Xem trước" })).toBeDisabled();
  expect(mock).not.toHaveBeenCalled();
});
