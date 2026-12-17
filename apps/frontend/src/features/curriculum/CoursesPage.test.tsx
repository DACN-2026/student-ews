import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { SessionContext } from "../auth/session";
import type { AdminSession } from "../../shared/api/client";
import CoursesPage from "./CoursesPage";

const session = (permissions: AdminSession["permissions"]): AdminSession => ({
  id: 2, username: "u", full_name: "U", roles: ["ADVISOR"], permissions, full_scope: false, must_change_password: false, expires_at: "2099-01-01T00:00:00Z",
});
function mount(permissions: AdminSession["permissions"], path = "/hoc-phan") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><SessionContext.Provider value={session(permissions)}><MemoryRouter initialEntries={[path]}><CoursesPage /></MemoryRouter></SessionContext.Provider></QueryClientProvider>);
}
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", async () => new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } }));
});
afterEach(() => vi.unstubAllGlobals());

it("offers adding a canonical course only to those who can write the curriculum", () => {
  mount([]);
  expect(screen.queryByRole("button", { name: "Thêm học phần chuẩn" })).not.toBeInTheDocument();
});

it("keeps the add button for curriculum writers", () => {
  mount(["curriculum.write"]);
  expect(screen.getByRole("button", { name: "Thêm học phần chuẩn" })).toBeInTheDocument();
});

it("counts the rows of the open tab and clears the search", async () => {
  const course = (id: number, code: string) => ({ id, canonical_code: code, canonical_name: "Môn " + code, revision: 1, credits: 3 });
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => new Response(
    JSON.stringify(String(input).endsWith("/courses") ? [course(1, "CT101"), course(2, "CT202")] : []),
    { status: 200, headers: { "Content-Type": "application/json" } }));
  mount([]);
  expect(await screen.findByText("2 kết quả")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Tìm học phần"), { target: { value: "CT2" } });
  expect(await screen.findByText("1 kết quả")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Xóa lọc" }));
  expect(await screen.findByText("2 kết quả")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "Học phần chương trình" }));
  expect(await screen.findByText("0 kết quả")).toBeInTheDocument();
});

it("keeps the search and the open tab in the address", async () => {
  vi.stubGlobal("fetch", async () => new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } }));
  mount([], "/hoc-phan?search=CT2&tab=items");
  expect(screen.getByLabelText("Tìm học phần")).toHaveValue("CT2");
  expect(screen.getByRole("tab", { name: "Học phần chương trình" })).toHaveAttribute("aria-selected", "true");
});
