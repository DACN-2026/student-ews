import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { ConfigProvider } from "antd";
import viVN from "antd/locale/vi_VN";
import { BrowserRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminSession } from "../../shared/api/client";
import { SessionContext } from "../auth/session";
import HomePage from "./HomePage";

function renderHomePage(session: AdminSession | null = null) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <ConfigProvider locale={viVN}>
      <QueryClientProvider client={queryClient}>
        <SessionContext.Provider value={session}>
          <BrowserRouter>
            <HomePage />
          </BrowserRouter>
        </SessionContext.Provider>
      </QueryClientProvider>
    </ConfigProvider>,
  );
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const session = (fullScope: boolean): AdminSession => ({
  id: 2, username: "u", full_name: "U", roles: [fullScope ? "FACULTY_BOARD" : "ADVISOR"], permissions: [], full_scope: fullScope,
  must_change_password: false, expires_at: "2026-11-08T00:00:00Z",
});

// Answers readiness and assignments; the dashboard request fails so only its frame renders.
function stubApi(ready = true) {
  const fetchMock = vi.fn((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/health/ready")) {
      return Promise.resolve(ready ? json({ status: "ready" }) : json({ error: { code: "database_unavailable", message: "Dịch vụ chưa sẵn sàng.", request_id: "test-request-id" } }, 503));
    }
    if (url.includes("/assignments")) return Promise.resolve(json([]));
    if (url.includes("/academic-terms/current")) return Promise.resolve(json({ item: { id: 13, academic_year_id: 5, code: "HK01" } }));
    return Promise.resolve(json({ error: { code: "service_unavailable", message: "Không thể lập báo cáo lúc này.", request_id: "r" } }, 503));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("HomePage", () => {
  it("shows the faculty dashboard to faculty-wide roles and no readiness card when the service is ready", async () => {
    const fetchMock = stubApi();
    renderHomePage(session(true));

    expect(await screen.findByText("Dashboard điều hành Khoa")).toBeInTheDocument();
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).startsWith("/api/v1/dashboard"))).toBe(true));
    expect(screen.queryByText("Dịch vụ chưa sẵn sàng")).not.toBeInTheDocument();
    expect(screen.queryByText("Lớp phụ trách")).not.toBeInTheDocument();
  });

  it("shows advisors their class dashboard without loading the faculty dashboard", async () => {
    const fetchMock = stubApi();
    renderHomePage(session(false));

    expect(await screen.findByText("Lớp phụ trách")).toBeInTheDocument();
    expect(await screen.findByText(/Chưa được phân công lớp trong năm học này/)).toBeInTheDocument();
    expect(screen.queryByText("Dashboard điều hành Khoa")).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => String(url).startsWith("/api/v1/dashboard"))).toBe(false);
  });

  it("shows a safe error state when readiness fails", async () => {
    stubApi(false);
    renderHomePage();

    await waitFor(() => {
      expect(screen.getByText("Dịch vụ chưa sẵn sàng")).toBeInTheDocument();
      expect(screen.getByText("Dịch vụ chưa sẵn sàng.")).toBeInTheDocument();
    });
  });
});
