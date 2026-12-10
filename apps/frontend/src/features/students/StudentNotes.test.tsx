import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import StudentNotes from "./StudentNotes";
import { SessionContext } from "../auth/session";
import { nonAdminSession } from "../auth/testSession";
import type { AdminSession } from "../../shared/api/client";
import type { StudentNote } from "./notesApi";

const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const note = (id: number, studentId: string, content: string): StudentNote => ({
  id,
  student_id: studentId,
  content,
  created_by: 1,
  created_by_name: "test-admin",
  created_at: "2026-11-01T01:00:00Z",
  updated_at: null,
  deleted_at: null,
});
function renderNotes(studentId = "001", session: AdminSession | null = null) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = (id: string) => (
    <SessionContext.Provider value={session}>
      <QueryClientProvider client={client}>
        <StudentNotes key={id} studentId={id} />
      </QueryClientProvider>
    </SessionContext.Provider>
  );
  return { ...render(view(studentId)), view };
}
beforeEach(() =>
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  ),
);
afterEach(() => vi.unstubAllGlobals());

it("creates and edits plain-text notes with timestamps and confirms deletion", async () => {
  let stored: StudentNote[] = [];
  const mock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method === "POST") {
      const created = note(
        1,
        "001",
        JSON.parse(String(init?.body)).content.trim(),
      );
      stored = [created];
      return response(created, 201);
    }
    if (method === "PATCH") {
      stored = [
        {
          ...stored[0],
          content: JSON.parse(String(init?.body)).content,
          updated_at: "2026-11-01T02:00:00Z",
        },
      ];
      return response(stored[0]);
    }
    if (method === "DELETE") {
      stored = [];
      return new Response(null, { status: 204 });
    }
    return response({
      items: stored,
      pagination: { page: 1, page_size: 20, total_count: stored.length },
    });
  });
  vi.stubGlobal("fetch", mock);
  const { container } = renderNotes();
  expect(
    await screen.findByText("Chưa có ghi chú nội bộ."),
  ).toBeInTheDocument();
  const add = screen.getByRole("button", { name: "Thêm ghi chú" });
  expect(add).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Nội dung ghi chú"), {
    target: { value: "Đã gọi phụ huynh.\n<script>example</script>" },
  });
  fireEvent.click(add);
  expect(await screen.findByText("test-admin")).toBeInTheDocument();
  expect(screen.getByText(/08:00:00/)).toBeInTheDocument();
  expect(screen.getByText(/<script>example<\/script>/)).toBeInTheDocument();
  expect(container.querySelector("script")).toBeNull();
  const create = mock.mock.calls.find(([, init]) => init?.method === "POST")!;
  expect(String(create[0])).toBe("/api/v1/students/001/notes");
  expect(Object.keys(JSON.parse(String(create[1]?.body)))).toEqual(["content"]);
  fireEvent.click(screen.getByRole("button", { name: "Sửa" }));
  fireEvent.change(screen.getByLabelText("Nội dung ghi chú"), {
    target: { value: "Đã trao đổi lại với phụ huynh." },
  });
  fireEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
  expect(
    await screen.findByText("Đã trao đổi lại với phụ huynh."),
  ).toBeInTheDocument();
  expect(await screen.findByText(/Đã chỉnh sửa/)).toBeInTheDocument();
  expect(screen.getByText(/08:00:00/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Xóa" }));
  expect(await screen.findByText("Xóa ghi chú này?")).toBeInTheDocument();
  expect(mock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(
    false,
  );
  fireEvent.click(screen.getByRole("button", { name: "Xóa ghi chú" }));
  expect(
    await screen.findByText("Chưa có ghi chú nội bộ."),
  ).toBeInTheDocument();
  expect(
    mock.mock.calls.some(
      ([url, init]) =>
        String(url) === "/api/v1/students/001/notes/1" &&
        init?.method === "DELETE",
    ),
  ).toBe(true);
});

it("clears an unsaved edit when switching students and only saves to the current profile", async () => {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const id = String(input).includes("/002/") ? "002" : "001";
    if (init?.method === "POST")
      return response(note(3, id, JSON.parse(String(init.body)).content), 201);
    return response({
      items: [
        note(
          id === "001" ? 1 : 2,
          id,
          id === "001" ? "Ghi chú sinh viên A" : "Ghi chú sinh viên B",
        ),
      ],
      pagination: { page: 1, page_size: 20, total_count: 1 },
    });
  });
  vi.stubGlobal("fetch", mock);
  const { rerender, view } = renderNotes();
  expect(await screen.findByText("Ghi chú sinh viên A")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Sửa" }));
  fireEvent.change(screen.getByLabelText("Nội dung ghi chú"), {
    target: { value: "Bản sửa chưa lưu của A" },
  });
  rerender(view("002"));
  expect(await screen.findByText("Ghi chú sinh viên B")).toBeInTheDocument();
  expect(screen.queryByText("Ghi chú sinh viên A")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Nội dung ghi chú")).toHaveValue("");
  fireEvent.change(screen.getByLabelText("Nội dung ghi chú"), {
    target: { value: "Nội dung mới cho B" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Thêm ghi chú" }));
  await waitFor(() =>
    expect(
      mock.mock.calls.some(
        ([url, init]) =>
          String(url) === "/api/v1/students/002/notes" &&
          init?.method === "POST",
      ),
    ).toBe(true),
  );
  expect(mock.mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(
    false,
  );
});

it.each([
  ["its author", ["students.notes.write" as const], 1],
  ["the administrator", ["students.notes.write" as const, "accounts.manage" as const], 2],
])("offers editing and deleting a note to %s", async (_, permissions, buttons) => {
  const items = [note(1, "001", "Ghi chú của quản trị"), { ...note(2, "001", "Ghi chú của tôi"), created_by: 2 }];
  vi.stubGlobal("fetch", vi.fn(async () => response({ items, pagination: { page: 1, page_size: 20, total_count: 2 } })));
  renderNotes("001", { ...nonAdminSession, permissions });
  expect(await screen.findByText("Ghi chú của tôi")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "Sửa" })).toHaveLength(buttons);
  expect(screen.getAllByRole("button", { name: "Xóa" })).toHaveLength(buttons);
});
