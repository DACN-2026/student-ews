import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SessionContext } from "../auth/session";
import type { AdminSession } from "../../shared/api/client";
import CoursesPage from "./CoursesPage";

const session = (permissions: AdminSession["permissions"]): AdminSession => ({
  id: 2, username: "u", full_name: "U", roles: ["ADVISOR"], permissions, full_scope: false, must_change_password: false, expires_at: "2099-01-01T00:00:00Z",
});
function mount(permissions: AdminSession["permissions"]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><SessionContext.Provider value={session(permissions)}><CoursesPage /></SessionContext.Provider></QueryClientProvider>);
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
