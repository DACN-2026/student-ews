import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { fetchJSON } from "../../shared/api/client";
import { allVersions } from "./api";
import CourseImport from "./CourseImport";
vi.mock("../../shared/api/client", () => ({ fetchJSON: vi.fn() }));
vi.mock("./api", () => ({ allVersions: vi.fn() }));
const preview = {
  total: 1,
  unique: 1,
  create: 0,
  update: 1,
  unchanged: 0,
  skipped: 0,
  link_count: 0,
  errors: [],
  changes: [
    {
      canonical_code: "X",
      canonical_name: "New name",
      credits: 4,
      action: "UPDATE",
      before: { canonical_code: "X", canonical_name: "Old name", credits: 3 },
    },
  ],
  preview_token: "checked-catalog",
  confirmed: false,
};
beforeEach(() => {
  vi.mocked(allVersions).mockResolvedValue([]);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addListener() {},
    removeListener() {},
  }));
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
async function openFile() {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <CourseImport onClose={vi.fn()} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("radio", { name: "Từ tệp JSON" }));
  const file = new File(["[]"], "courses.json", { type: "application/json" });
  Object.defineProperty(file, "text", {
    value: async () =>
      JSON.stringify([
        { canonical_code: "X", canonical_name: "New name", credits: 4 },
      ]),
  });
  fireEvent.change(screen.getByLabelText("Tệp học phần chuẩn"), {
    target: { files: [file] },
  });
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Xem trước" })).toBeEnabled(),
  );
}
describe("Standard course import confirmation", () => {
  it("shows changed values and requires confirmation with the preview token", async () => {
    vi.mocked(fetchJSON)
      .mockResolvedValueOnce(preview)
      .mockResolvedValueOnce({ ...preview, confirmed: true });
    await openFile();
    expect(
      screen.getByRole("button", { name: "Xác nhận nhập" }),
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Xem trước" }));
    expect(await screen.findByText("Old name · 3 TC")).toBeInTheDocument();
    expect(fetchJSON).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Xác nhận nhập" }));
    expect(
      await screen.findByText("Đã nhập danh mục học phần chuẩn."),
    ).toBeInTheDocument();
    const call = vi.mocked(fetchJSON).mock.calls[1];
    expect(call[0]).toBe("/api/v1/curriculum/courses/imports/confirm");
    expect(JSON.parse(String(call[2]?.body)).preview_token).toBe(
      "checked-catalog",
    );
  });
  it("invalidates the preview when changing import mode", async () => {
    vi.mocked(fetchJSON).mockResolvedValue(preview);
    await openFile();
    fireEvent.click(screen.getByRole("button", { name: "Xem trước" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Xác nhận nhập" }),
      ).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("radio", { name: "Từ khung đã có" }));
    expect(
      screen.getByRole("button", { name: "Xác nhận nhập" }),
    ).toBeDisabled();
  });
  it("blocks confirmation of conflicting input rows", async () => {
    vi.mocked(fetchJSON).mockResolvedValue({
      ...preview,
      errors: [{ row: 2, code: "X", message: "Cùng mã khác tên" }],
    });
    await openFile();
    fireEvent.click(screen.getByRole("button", { name: "Xem trước" }));
    expect(
      await screen.findByText("Dòng 2 · X: Cùng mã khác tên"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Xác nhận nhập" }),
    ).toBeDisabled();
  });
});
