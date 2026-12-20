import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import StudentActivities from "./StudentActivities";

const term = { academic_term_id: 20, term_code: "HK01", year_code: "2026-2027" };
const activity = (id: number, name: string, extra: object = {}) => ({
  activity_id: id, name, ended_at: "2026-09-10T03:00:00Z", registration_status: "approved", attendance_status: "present",
  evidence_status: "approved", attendance_recorded: true, joined: true, ...extra,
});
const none = { registration_status: null, attendance_status: null, evidence_status: null, joined: false };
const items = [
  activity(1, "Hội thảo"),
  activity(2, "Hiến máu", { evidence_status: null, joined: false }),
  activity(3, "Tình nguyện", { attendance_status: "not_checked", evidence_status: null, joined: false }),
  activity(4, "Văn nghệ", none),
  activity(5, "Bế giảng", { ended_at: "2999-01-01T00:00:00Z", attendance_status: "not_checked", evidence_status: null, joined: false }),
  activity(6, "Chào tân sinh viên", { attendance_status: "not_checked", evidence_status: null, attendance_recorded: false, joined: false }),
  activity(7, "Ngày hội việc làm", { registration_status: "pending", attendance_status: "not_checked", evidence_status: "rejected", joined: false }),
];

beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

function mount(body: object, termId?: number) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
  });
  const change = vi.fn();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ConfigProvider theme={{ token: { motion: false } }}>
    <StudentActivities studentId="001" termId={termId} onTermChange={change} />
  </ConfigProvider></QueryClientProvider>);
  return { calls, change };
}
// The cells of an activity's row after its name and date: registration, attendance, evidence, result.
const statuses = (name: string) => within(screen.getByText(name).closest("tr")!).getAllByRole("cell").slice(2).map((cell) => cell.textContent);

it("lists every activity of the term with what the student did in it", async () => {
  const { calls } = mount({ term, terms: [term], items }, 20);
  await screen.findByText("Hội thảo");
  expect(calls).toEqual(["/api/v1/students/001/activities?academic_term_id=20"]);
  expect(screen.getAllByRole("columnheader").map((header) => header.textContent?.trim())).toEqual(["Hoạt động", "Ngày", "Đăng ký", "Có mặt", "Minh chứng", "Kết quả"]);
  expect(within(screen.getByText("Hội thảo").closest("tr")!).getByText("10/9/2026")).toBeInTheDocument();
  expect(statuses("Hội thảo")).toEqual(["Đã duyệt", "Có mặt", "Đã duyệt", "Đã tham gia"]);
  expect(statuses("Hiến máu")).toEqual(["Đã duyệt", "Có mặt", "Chưa nộp", "Không tham gia"]);
  expect(statuses("Tình nguyện")).toEqual(["Đã duyệt", "Vắng", "—", "Không tham gia"]);
  expect(statuses("Văn nghệ")).toEqual(["Không đăng ký", "—", "—", "Không tham gia"]);
  // An activity that has not ended or has no attendance taken marks nobody as absent.
  expect(statuses("Bế giảng")).toEqual(["Đã duyệt", "—", "—", "Chưa diễn ra"]);
  expect(statuses("Chào tân sinh viên")).toEqual(["Đã duyệt", "—", "—", "Chưa điểm danh"]);
  expect(statuses("Ngày hội việc làm")).toEqual(["Chờ duyệt", "—", "Bị từ chối", "Không tham gia"]);
});

it("offers the terms that have activities and says when there is none", async () => {
  const other = { academic_term_id: 19, term_code: "HK02", year_code: "2025-2026" };
  const { calls, change } = mount({ term: null, terms: [term, other], items: [] });
  expect(await screen.findByText("Chưa có dữ liệu hoạt động")).toBeInTheDocument();
  expect(calls).toEqual(["/api/v1/students/001/activities"]);
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Học kỳ hoạt động" }));
  fireEvent.click(await screen.findByTitle("HK02 2025-2026"));
  expect(change).toHaveBeenCalledWith(19, expect.anything());
});
