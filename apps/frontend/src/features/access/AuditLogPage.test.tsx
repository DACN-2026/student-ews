import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuditLogPage from "./AuditLogPage";

const response = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
const page = (items: unknown[]) => ({ items, pagination: { page: 1, page_size: 20, total_count: items.length } });
const change = {
  id: 7, entity_type: "account", entity_id: 2, action: "update", admin_id: 1, actor_username: "admin", actor_full_name: "",
  request_id: "req-7", occurred_at: "2026-11-07T03:00:00Z",
};

function api() {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const path = url.split("?")[0];
    if (path.endsWith("/accounts")) return response([]);
    if (path.endsWith("/auth-events")) return response(page([
      { id: 2, event_type: "login_failure", admin_id: null, request_id: "req-2", occurred_at: "2026-11-07T02:00:00Z", username: "", full_name: "" },
      { id: 1, event_type: "login_success", admin_id: 2, request_id: "req-1", occurred_at: "2026-11-07T01:00:00Z", username: "gv1", full_name: "Nguyễn Văn A" },
    ]));
    if (path.endsWith("/audit-events/kinds")) return response([{ entity_type: "account", action: "update", events: 1 }, { entity_type: "catalog.cohorts", action: "create", events: 5 }]);
    if (path.endsWith("/audit-events/7")) return response({ ...change, before_data: { full_name: "A", email: "" }, after_data: { full_name: "Nguyễn Văn A", email: "" } });
    if (path.endsWith("/audit-events")) return response(page([change]));
    return response([]);
  });
  return calls;
}
function renderPage(path = "/he-thong/nhat-ky") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><AuditLogPage /></MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

describe("AuditLogPage", () => {
  it("lists sign-in events and sends the day range in faculty time", async () => {
    const calls = api();
    renderPage("/he-thong/nhat-ky?from=2026-11-01&to=2026-11-07&event=login_failure");
    expect(await screen.findByText("Nguyễn Văn A (gv1)")).toBeInTheDocument();
    expect(screen.getAllByText("Đăng nhập thất bại").length).toBeGreaterThan(0);
    expect(screen.getByText("Tên đăng nhập không tồn tại")).toBeInTheDocument();
    expect(calls).toContain("/api/v1/access/auth-events?page_size=20&page=1&event_type=login_failure&from=2026-10-31T17%3A00%3A00.000Z&to=2026-11-07T17%3A00%3A00.000Z");
  });

  it("shows changed fields of a change and filters by its request", async () => {
    const calls = api();
    renderPage("/he-thong/nhat-ky?tab=changes");
    const row = (await screen.findByRole("cell", { name: "Tài khoản" })).closest("tr")!;
    expect(within(row).getByText("Sửa")).toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button", { name: /mở rộng|expand/i }));
    expect(await screen.findByText("Nguyễn Văn A")).toBeInTheDocument();
    expect(screen.getByText("full_name")).toBeInTheDocument();
    expect(screen.queryByText("email")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Xem các thay đổi cùng yêu cầu req-7" }));
    expect(await screen.findByText("Đang xem các thay đổi của yêu cầu req-7")).toBeInTheDocument();
    expect(calls.some((url) => url.includes("/audit-events?") && url.includes("request_id=req-7"))).toBe(true);
  });

  // Codes of the database and record ids mean nothing to the reader.
  it("names every kind of change in Vietnamese without record ids", async () => {
    const kinds = [["academic_term_scores", "finalize"], ["academic_term_scores", "reopen"], ["student", "import_detail"], ["student", "mark_absent_from_class"], ["student", "update_contacts"],
      ["student_course_recognition", "import_create"], ["curriculum_progress_run", "create"], ["curriculum", "purge"]];
    const items = kinds.map(([entity_type, action], index) => ({ ...change, id: 100 + index, entity_id: 13, entity_type, action }));
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => String(input).split("?")[0].endsWith("/audit-events") ? response(page(items)) : response([]));
    renderPage("/he-thong/nhat-ky?tab=changes");
    const table = (await screen.findByText("Chốt điểm")).closest("table")!;
    for (const [entity_type, action] of kinds) {
      expect(table).not.toHaveTextContent(entity_type === "student" || entity_type === "curriculum" ? action : entity_type);
    }
    expect(table).not.toHaveTextContent(/finalize|reopen|purge|#13/);
  });
});
