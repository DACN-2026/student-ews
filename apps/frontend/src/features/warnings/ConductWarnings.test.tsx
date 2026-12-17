import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { conductKind, WarningKindContext } from "./kind";
import LevelTag from "./LevelTag";
import StudentWarningHistory from "./StudentWarningHistory";

const evidence = (criterion_type: string, level: number, value: number, detail: string) =>
  ({ criterion_type, status: level === 4 ? "VIOLATED" : "MET", level, score: level * 0.2 + 0.05, value, threshold: 50, detail });
const term = {
  id: 41, academic_term_id: 20, academic_year_id: 10, year_study: "2025-2026", term_code: "HK01", class_code: "CTK48A",
  level: 4, score: 0.85, at_risk_count: 1, has_official_warning: false, review_status: "PENDING", review_note: "", reviewed_at: null,
  updated_at: "2026-12-17T08:00:00Z", run_id: 3, run_created_at: "2026-12-17T08:00:00Z", criteria_set_code: "QD-99-2016", scores_finalized: true,
  term_gpa_4: null, cumulative_gpa_4: null, cumulative_passed_credits: null, year_level: null,
  evidence: [
    evidence("TERM_CONDUCT_SCORE", 4, 45, "Điểm rèn luyện học kỳ 45, loại yếu khi dưới 50."),
    evidence("YEAR_CONDUCT_SCORE", 2, 58, "Điểm rèn luyện năm học 2025-2026 là 58."),
    evidence("CUMULATIVE_CONDUCT_SCORE", 0, 72, "Điểm rèn luyện toàn khóa 72."),
  ],
};

function stubApi() {
  const calls: { method: string; url: string }[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ method, url });
    const body = method === "PATCH"
      ? { id: 41, review_status: "DISMISSED", review_note: "", reviewed_at: "2026-12-17T09:00:00Z" }
      : { terms: [term], observations: [] };
    return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
  });
  return calls;
}

function mountHistory() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><ConfigProvider theme={{ token: { motion: false } }}><MemoryRouter>
    <WarningKindContext.Provider value={conductKind}><StudentWarningHistory studentId="900001" studentName="Sinh Viên Mẫu" /></WarningKindContext.Provider>
  </MemoryRouter></ConfigProvider></QueryClientProvider>);
}
beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

it("names level 4 by the kind of warning", () => {
  render(<><LevelTag level={4} /><WarningKindContext.Provider value={conductKind}><LevelTag level={4} /></WarningKindContext.Provider></>);
  expect(screen.getByText("Vi phạm")).toBeInTheDocument();
  expect(screen.getByText("Loại yếu")).toBeInTheDocument();
});

it("shows a student's conduct results without the academic-only parts", async () => {
  const calls = stubApi();
  mountHistory();
  expect(await screen.findByText("Chi tiết theo học kỳ")).toBeInTheDocument();
  expect(calls[0]!.url).toBe("/api/v1/students/900001/conduct-warnings");
  expect(screen.getByText("1 kỳ mức Loại yếu")).toBeInTheDocument();
  expect(screen.getByText("Điểm học kỳ: Loại yếu")).toBeInTheDocument();
  expect(screen.getByText("Điểm năm học: Chú ý")).toBeInTheDocument();
  expect(screen.getByText("Yếu, kém liên tiếp")).toBeInTheDocument();
  for (const absent of ["QĐ cảnh báo của Trường", "QĐ của Trường", "Nhận xét", "Có quyết định cảnh báo của Trường", "TB học kỳ"]) {
    expect(screen.queryByText(absent)).not.toBeInTheDocument();
  }
  fireEvent.click(screen.getByText("Giá trị thực tế so với ngưỡng quy chế"));
  for (const title of ["Điểm học kỳ so với ngưỡng", "Điểm năm học so với ngưỡng", "Điểm toàn khóa so với ngưỡng"]) {
    expect(await screen.findByText(title)).toBeInTheDocument();
  }
});

it("reviews a conduct result through the conduct API", async () => {
  const calls = stubApi();
  mountHistory();
  fireEvent.click((await screen.findByText("Điểm học kỳ: Loại yếu")).closest("tr")!);
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Điểm rèn luyện học kỳ 45, loại yếu khi dưới 50.")).toBeInTheDocument();
  expect(within(dialog).queryByText("QĐ cảnh báo học vụ cho kỳ này")).not.toBeInTheDocument();
  expect(within(dialog).queryByText("Lấy từ")).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByText("Bỏ qua"));
  fireEvent.click(within(dialog).getByRole("button", { name: "Lưu xem xét" }));
  await waitFor(() => expect(calls).toContainEqual({ method: "PATCH", url: "/api/v1/conduct-warnings/assessments/41" }));
  // The history is read again after the review.
  await waitFor(() => expect(calls.filter((call) => call.method === "GET").length).toBe(2));
});
