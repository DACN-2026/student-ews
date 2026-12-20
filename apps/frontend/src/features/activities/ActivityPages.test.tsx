import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SessionContext } from "../auth/session";
import type { AdminSession } from "../../shared/api/client";
import ActivitiesPage from "./ActivitiesPage";
import ActivityDetailPage from "./ActivityDetailPage";

const term = { academic_term_id: 20, term_code: "HK01", year_code: "2026-2027" };
const other = { academic_term_id: 19, term_code: "HK02", year_code: "2025-2026" };
const activity = (id: number, name: string, extra: object = {}) => ({
  activity_id: id, name, ended_at: "2026-09-10T03:00:00Z", registered: 120, present: 90, attendance_recorded: true, ...extra,
});
const list = {
  term, terms: [term, other],
  items: [
    activity(1, "Hội thảo"),
    activity(2, "Bế giảng", { ended_at: "2999-01-01T00:00:00Z", present: 0, attendance_recorded: false }),
    activity(3, "Chào tân sinh viên", { present: 0, attendance_recorded: false }),
  ],
};
const person = (id: string, extra: object = {}) => ({
  student_id: id, name: `Sinh Viên ${id}`, class_code: "CTK47A", registration_status: "approved", attendance_status: "present", evidence_status: "approved", ...extra,
});
const detail = {
  activity_id: 1, name: "Hội thảo", ended_at: "2026-09-10T03:00:00Z", term, attendance_recorded: true,
  items: [
    person("001"),
    person("002", { evidence_status: null }),
    person("003", { attendance_status: "not_checked", evidence_status: null }),
    person("004", { registration_status: "pending", attendance_status: "not_checked", evidence_status: "rejected" }),
  ],
};

beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

function mount(path: string, body: object = list, permissions: string[] = ["activities.import"]) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
  });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ConfigProvider theme={{ token: { motion: false } }}>
    <SessionContext.Provider value={{ permissions } as unknown as AdminSession}><MemoryRouter initialEntries={[path]}><Routes>
      <Route path="/hoat-dong" element={<ActivitiesPage />} />
      <Route path="/hoat-dong/:activityId" element={<ActivityDetailPage />} />
    </Routes></MemoryRouter></SessionContext.Provider>
  </ConfigProvider></QueryClientProvider>);
  return calls;
}
const headers = () => screen.getAllByRole("columnheader").map((header) => header.textContent?.trim());
const cells = (name: string, from: number) => within(screen.getByText(name).closest("tr")!).getAllByRole("cell").slice(from).map((cell) => cell.textContent);

it("lists the activities of the term with how many registered and were present", async () => {
  const calls = mount("/hoat-dong");
  await screen.findByText("Hội thảo");
  expect(calls).toEqual(["/api/v1/activities"]);
  expect(headers()).toEqual(["Hoạt động", "Ngày", "Số đăng ký", "Số có mặt"]);
  expect(cells("Hội thảo", 1)).toEqual(["10/9/2026", "120", "90"]);
  // An activity that has not ended or has no attendance taken shows no figure of who came.
  expect(cells("Bế giảng", 3)).toEqual(["Chưa diễn ra"]);
  expect(cells("Chào tân sinh viên", 3)).toEqual(["Chưa điểm danh"]);
  expect(screen.getByRole("link", { name: "Hội thảo" })).toHaveAttribute("href", "/hoat-dong/1");
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Học kỳ hoạt động" }));
  fireEvent.click(await screen.findByTitle("HK02 2025-2026"));
  await waitFor(() => expect(calls.at(-1)).toBe("/api/v1/activities?academic_term_id=19"));
});

it("says when there is no activity data", async () => {
  mount("/hoat-dong?term=5", { term: null, terms: [], items: [] });
  expect(await screen.findByText("Chưa có dữ liệu hoạt động")).toBeInTheDocument();
});

it("offers the import only to a role that may import", async () => {
  mount("/hoat-dong");
  fireEvent.click(await screen.findByRole("button", { name: "Nhập dữ liệu" }));
  expect(await screen.findByRole("dialog")).toHaveTextContent("Nhập dữ liệu — Hoạt động");
});

it("hides the import without its own permission", async () => {
  // Importing conduct scores is a different permission.
  mount("/hoat-dong", list, ["conduct.import"]);
  await screen.findByText("Hội thảo");
  expect(screen.queryByRole("button", { name: "Nhập dữ liệu" })).not.toBeInTheDocument();
});

it("lists who registered for an activity and what each of them did", async () => {
  const calls = mount("/hoat-dong/1", detail);
  await screen.findByText("Sinh Viên 001");
  expect(calls).toEqual(["/api/v1/activities/1"]);
  expect(screen.getByRole("heading", { level: 4 })).toHaveTextContent("Hội thảo");
  expect(headers()).toEqual(["MSSV", "Họ tên", "Lớp", "Đăng ký", "Có mặt", "Minh chứng"]);
  expect(cells("Sinh Viên 001", 2)).toEqual(["CTK47A", "Đã duyệt", "Có mặt", "Đã duyệt"]);
  expect(cells("Sinh Viên 002", 3)).toEqual(["Đã duyệt", "Có mặt", "Chưa nộp"]);
  expect(cells("Sinh Viên 003", 3)).toEqual(["Đã duyệt", "Vắng", "—"]);
  expect(cells("Sinh Viên 004", 3)).toEqual(["Chờ duyệt", "—", "Bị từ chối"]);
  expect(screen.getByRole("link", { name: "001" })).toHaveAttribute("href", "/sinh-vien/001/hoat-dong?term=20");
  expect(screen.getByRole("link", { name: /Danh sách hoạt động/ })).toHaveAttribute("href", "/hoat-dong?term=20");
});

it("marks nobody absent while no attendance was taken", async () => {
  mount("/hoat-dong/1", { ...detail, attendance_recorded: false, items: [person("003", { attendance_status: "not_checked", evidence_status: null })] });
  await screen.findByText("Sinh Viên 003");
  expect(cells("Sinh Viên 003", 4)).toEqual(["—", "—"]);
  expect(screen.getByText("Chưa điểm danh")).toBeInTheDocument();
});
