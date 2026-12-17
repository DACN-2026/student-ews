import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ConductScoresPage from "./conduct/ConductScoresPage";
import ClassDashboard from "./dashboard/ClassDashboard";
import DecisionsPage from "./decisions/DecisionsPage";
import CurriculumProgressPage from "./progress/CurriculumProgressPage";
import CourseRegistrationsPage from "./registrations/CourseRegistrationsPage";
import RegistrationProgressPage from "./registrations/RegistrationProgressPage";
import StatisticsReportPage from "./reports/StatisticsReportPage";
import CourseScoresPage from "./scores/CourseScoresPage";
import TuitionExemptionsPage from "./tuition/TuitionExemptionsPage";
import AcademicWarningsPage from "./warnings/AcademicWarningsPage";

// Every place that picks a school year and term: the term follows the year, and nothing after the
// current term is offered. The current term here is HK01 2026-2027.
const years = [{ id: 1, code: "2025-2026" }, { id: 2, code: "2026-2027" }, { id: 3, code: "2027-2028" }];
const terms = years.flatMap((year) => ["HK01", "HK02", "HK03"].map((code, i) => ({ id: year.id * 10 + i + 1, code, academic_year_id: year.id })));
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const paged = (items: unknown[]) => json({ items, pagination: { page: 1, page_size: 100, total_count: items.length } });

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "http://localhost");
    if (url.pathname.endsWith("/academic-years")) return paged(years);
    if (url.pathname.endsWith("/academic-terms/current")) return json({ item: terms.find((term) => term.id === 21) });
    if (url.pathname.endsWith("/academic-terms")) {
      const parent = Number(url.searchParams.get("parent_id"));
      return paged(parent ? terms.filter((term) => term.academic_year_id === parent) : terms);
    }
    if (url.pathname.includes("/catalog/")) return paged([]);
    return json({ error: { code: "not_found", message: "Không có", request_id: "test" } }, 404);
  }));
});
afterEach(() => vi.unstubAllGlobals());

const mount = (page: ReactElement, path: string) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ConfigProvider theme={{ token: { motion: false } }}><MemoryRouter initialEntries={[path]}>{page}</MemoryRouter></ConfigProvider>
  </QueryClientProvider>,
);

const box = (name: string) => screen.getByRole("combobox", { name });
const shown = (name: string) => box(name).closest(".ant-select")!;
// Select ids repeat under test, so the open list is found by what is showing, one at a time.
const lists = () => Array.from(document.querySelectorAll(".ant-select-dropdown:not(.ant-select-dropdown-hidden)"));
const labels = () => Array.from(lists()[0]?.querySelectorAll(".ant-select-item-option-content") ?? [], (node) => node as HTMLElement);
async function open(name: string) {
  await waitFor(() => expect(lists()).toHaveLength(0));
  fireEvent.mouseDown(box(name));
  await waitFor(() => expect(labels().length).toBeGreaterThan(0));
}
async function offered(name: string) {
  await open(name);
  const found = labels().map((node) => node.textContent);
  // Tab closes a searchable list too, and unlike Escape leaves a dialog open.
  fireEvent.keyDown(box(name), { key: "Tab", keyCode: 9, which: 9 });
  return found;
}
async function choose(name: string, value: string) {
  await open(name);
  await waitFor(() => expect(labels().map((node) => node.textContent)).toContain(value));
  fireEvent.click(labels().find((node) => node.textContent === value)!);
}

async function check(year: string, term: string) {
  await waitFor(() => expect(shown(year)).toHaveTextContent("2026-2027"));
  await waitFor(async () => expect(await offered(year)).toEqual(["2026-2027", "2025-2026"]));
  await waitFor(async () => expect(await offered(term)).toEqual(["HK01"]));
  await choose(year, "2025-2026");
  await waitFor(() => expect(shown(term)).toHaveTextContent("HK01"));
  await waitFor(async () => expect(await offered(term)).toEqual(["HK01", "HK02", "HK03"]));
}

it.each([
  ["Cảnh báo học tập", <AcademicWarningsPage />, "/canh-bao-hoc-tap?year=2&term=21"],
  ["Đối chiếu tiến độ", <CurriculumProgressPage />, "/doi-chieu-tien-do?year=2&term=21"],
  ["Báo cáo thống kê", <StatisticsReportPage />, "/bao-cao?year=2&term=21"],
  ["Trang chủ cố vấn", <ClassDashboard />, "/?year=2&term=21"],
  ["Đăng ký học phần", <CourseRegistrationsPage />, "/dang-ky-hoc-phan?year=2&term=21"],
  ["Tiến độ đăng ký", <RegistrationProgressPage />, "/tien-do-dang-ky?year=2&term=21"],
  ["Điểm học phần", <CourseScoresPage />, "/diem-so?year=2&term=21"],
  ["Điểm rèn luyện", <ConductScoresPage />, "/ren-luyen?year=2&term=21"],
  ["Quyết định sinh viên", <DecisionsPage />, "/quyet-dinh-sinh-vien?year_study=2026-2027&term_id=HK01"],
  ["Miễn giảm học phí", <TuitionExemptionsPage />, "/mien-giam-hoc-phi?year_study=2026-2027&term_id=HK01"],
])("%s: the term follows the year and stops at the current one", async (title, page, path) => {
  mount(page, path);
  await check("Năm học", title === "Báo cáo thống kê" ? "Học kỳ báo cáo" : "Học kỳ");
});

it.each([
  ["cảnh báo", <AcademicWarningsPage />, "Chạy đánh giá", "Năm học đánh giá", "Học kỳ đánh giá"],
  ["kiểm tra khung", <CurriculumProgressPage />, "Chạy kiểm tra", "Năm học kiểm tra", "Học kỳ kiểm tra"],
])("the run dialog of %s picks terms the same way", async (_, page, button, year, term) => {
  mount(page, "/?year=2&term=21");
  fireEvent.click(await screen.findByRole("button", { name: button }));
  await check(year, term);
});
