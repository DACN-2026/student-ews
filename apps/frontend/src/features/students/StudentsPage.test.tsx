import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ConfigProvider } from "antd";
import { MemoryRouter, Route, Routes, useLocation, useParams } from "react-router";
import StudentsPage from "./StudentsPage";

const student = {
  student_id: "001",
  note_count: 2,
  name: "Y-ba",
  class_code: "CTK47C",
  course_code: "DHCQ2023",
  status: "Còn học",
  program_code: "CQ23CT-MMT",
  birthday: "16/02/2005",
  gender: "Nam",
  custom_student_phone: "0901234567",
  custom_temporary_address: "Nhà trọ",
  custom_parent_phone: "0912345678",
  imported_at: "2026-10-31T00:00:00Z",
  custom_updated_at: null,
  overview: { StudentID: "001" },
  detail: { MobilePhone: "0999999999", StudentName: "Y-ba" },
};
const response = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
const classPage = {
  items: [{ id: 47, code: "CTK47C", name: "CTK47C" }],
  pagination: { page: 1, page_size: 100, total_count: 1 },
};
const importResult = {
  total: 1,
  create: 1,
  update: 0,
  unchanged: 0,
  errors: [],
  class_codes: ["CTK47C"],
  missing_students: [],
  missing_token: "",
  needs_confirmation: false,
  marked_absent: 0,
};
async function chooseImportClass(dialog: HTMLElement) {
  fireEvent.click(
    await within(dialog).findByRole("checkbox", { name: "CTK47C" }),
  );
}

function ProfileProbe() {
  const { studentId } = useParams();
  const location = useLocation();
  return (
    <a href={`/sinh-vien${(location.state as { from?: string } | null)?.from ?? ""}`}>
      Hồ sơ {studentId}
    </a>
  );
}
function LocationProbe() {
  return <output aria-label="URL">{useLocation().search}</output>;
}
// Answers the filter catalogs of the list; every other request goes to the test's own mock.
function withFilterCatalogs(handler: typeof fetch) {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    if (path.startsWith("/api/v1/catalog/cohorts"))
      return response({
        items: [{ id: 1, code: "DHCQ2023", name: "Khóa 47" }],
        pagination: { page: 1, page_size: 100, total_count: 1 },
      });
    if (path === "/api/v1/students/statuses")
      return response({
        items: [
          { code: "1", name: "Còn học", count: 1 },
          { code: "not_in_class", name: "Không còn trong lớp", count: 0 },
        ],
      });
    return handler(input, init);
  };
}
function mount(path = "/sinh-vien") {
  vi.stubGlobal("fetch", withFilterCatalogs(globalThis.fetch));
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ConfigProvider theme={{ token: { motion: false } }}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route
              path="/sinh-vien"
              element={
                <>
                  <StudentsPage />
                  <LocationProbe />
                </>
              }
            />
            <Route path="/sinh-vien/:studentId" element={<ProfileProbe />} />
          </Routes>
        </MemoryRouter>
      </ConfigProvider>
    </QueryClientProvider>,
  );
}
async function choose(label: string, option: string) {
  fireEvent.mouseDown(screen.getByRole("combobox", { name: label }));
  fireEvent.click(
    await screen.findByText(option, {
      selector: ".ant-select-item-option-content",
    }),
  );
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

it("keeps the list filters in the URL and opens the profile page with them", async () => {
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const path = String(input);
    if (path.startsWith("/api/v1/catalog/student-classes")) return response(classPage);
    return response({
      items: [student],
      pagination: { page: 1, page_size: 20, total_count: 1 },
    });
  });
  vi.stubGlobal("fetch", mock);
  mount("/sinh-vien?search=Y");
  expect(await screen.findByText("Y-ba")).toBeInTheDocument();
  expect(screen.getByLabelText("Tìm mã sinh viên hoặc họ tên")).toHaveValue("Y");
  expect(screen.getByLabelText("2 ghi chú nội bộ")).toBeInTheDocument();
  expect(screen.getByText("Y-ba").closest("td")).toContainElement(
    screen.getByLabelText("2 ghi chú nội bộ"),
  );
  expect(
    screen.queryByRole("columnheader", { name: "Ghi chú" }),
  ).not.toBeInTheDocument();
  const lists = () =>
    mock.mock.calls
      .map(([url]) => String(url))
      .filter((url) => url.startsWith("/api/v1/students?"));
  await choose("Khóa", "DHCQ2023 — Khóa 47");
  await waitFor(() =>
    expect(
      mock.mock.calls.some(([url]) =>
        String(url).includes("/catalog/student-classes?page=1&page_size=100&parent_id=1"),
      ),
    ).toBe(true),
  );
  await choose("Lớp", "CTK47C");
  await choose("Tình trạng", "Còn học (1)");
  await waitFor(() =>
    expect(
      lists().some(
        (url) =>
          url.includes("search=Y") &&
          url.includes("course_code=DHCQ2023") &&
          url.includes("class_code=CTK47C") &&
          url.includes("status_code=1"),
      ),
    ).toBe(true),
  );
  expect(screen.getByLabelText("URL")).toHaveTextContent(
    "?search=Y&course_code=DHCQ2023&class_code=CTK47C&status_code=1",
  );
  // The profile is a link (opens in a new tab) and carries the filters back.
  const links = screen.getAllByRole("link", { name: "Xem hồ sơ" });
  expect(links[0]).toHaveAttribute("href", "/sinh-vien/001");
  fireEvent.click(links[0]);
  const back = await screen.findByRole("link", { name: "Hồ sơ 001" });
  expect(back).toHaveAttribute(
    "href",
    "/sinh-vien?search=Y&course_code=DHCQ2023&class_code=CTK47C&status_code=1",
  );
});

it("requires preview for the current file before confirming and displays import results", async () => {
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    if (String(input).includes("/catalog/student-classes"))
      return response(classPage);
    if (String(input).includes("/imports/"))
      return response({
        ...importResult,
        confirmed: String(input).split("?")[0].endsWith("/confirm"),
      });
    return response({
      items: [],
      pagination: { page: 1, page_size: 20, total_count: 0 },
    });
  });
  vi.stubGlobal("fetch", mock);
  mount();
  fireEvent.click(screen.getByRole("button", { name: "Nhập dữ liệu" }));
  const dialog = await screen.findByRole("dialog");
  const confirm = within(dialog).getByRole("button", { name: "Xác nhận nhập" });
  expect(
    within(dialog).getByRole("button", { name: "Chọn file JSON" }),
  ).toBeEnabled();
  expect(within(dialog).getByText("Chưa chọn file")).toBeInTheDocument();
  expect(confirm).toBeDisabled();
  await chooseImportClass(dialog);
  const file = new File(['[{"StudentID":"001"}]'], "students.json");
  Object.defineProperty(file, "text", {
    value: async () => '[{"StudentID":"001"}]',
  });
  fireEvent.change(within(dialog).getByLabelText("Chọn file hồ sơ sinh viên"), {
    target: { files: [file] },
  });
  const preview = within(dialog).getByRole("button", { name: "Xem trước" });
  await waitFor(() => expect(preview).toBeEnabled());
  expect(within(dialog).getByText("students.json")).toBeInTheDocument();
  expect(
    within(dialog).getByRole("button", { name: "Đổi file JSON" }),
  ).toBeEnabled();
  fireEvent.click(preview);
  await waitFor(() => expect(confirm).toBeEnabled());
  // Replacing the file invalidates the previous preview, even when contents are equal.
  fireEvent.change(within(dialog).getByLabelText("Chọn file hồ sơ sinh viên"), {
    target: { files: [file] },
  });
  expect(confirm).toBeDisabled();
  await waitFor(() => expect(preview).toBeEnabled());
  fireEvent.click(preview);
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);
  expect(
    await screen.findByText(
      "Đã nhập: 1 hồ sơ mới, 0 cập nhật, 0 không đổi, 0 không còn trong lớp.",
    ),
  ).toBeInTheDocument();
});

it("shows missing class members and requires explicit acknowledgement before confirming", async () => {
  const missing = [
    { student_id: "002", name: "Sinh viên vắng", class_code: "CTK47C" },
  ];
  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "http://localhost");
    if (url.pathname.includes("/catalog/student-classes"))
      return response(classPage);
    if (url.pathname.includes("/imports/"))
      return response({
        ...importResult,
        confirmed: url.pathname.endsWith("/confirm"),
        missing_students: missing,
        missing_token: "reviewed-token",
        needs_confirmation: !url.pathname.endsWith("/confirm"),
        marked_absent: url.pathname.endsWith("/confirm") ? 1 : 0,
      });
    return response({
      items: [],
      pagination: { page: 1, page_size: 20, total_count: 0 },
    });
  });
  vi.stubGlobal("fetch", mock);
  mount();
  fireEvent.click(screen.getByRole("button", { name: "Nhập dữ liệu" }));
  const dialog = await screen.findByRole("dialog");
  await chooseImportClass(dialog);
  const file = new File(
    ['[{"StudentID":"001","ClassStudentID":"CTK47C"}]'],
    "roster.json",
  );
  Object.defineProperty(file, "text", {
    value: async () => '[{"StudentID":"001","ClassStudentID":"CTK47C"}]',
  });
  fireEvent.change(within(dialog).getByLabelText("Chọn file hồ sơ sinh viên"), {
    target: { files: [file] },
  });
  const preview = within(dialog).getByRole("button", { name: "Xem trước" });
  await waitFor(() => expect(preview).toBeEnabled());
  fireEvent.click(preview);
  expect(await within(dialog).findByText("Sinh viên vắng")).toBeInTheDocument();
  const confirm = within(dialog).getByRole("button", { name: "Xác nhận nhập" });
  expect(confirm).toBeDisabled();
  const checkbox = within(dialog).getByRole("checkbox", {
    name: /Tôi xác nhận chuyển 1 sinh viên/,
  });
  fireEvent.click(checkbox);
  expect(confirm).toBeEnabled();
  fireEvent.click(confirm);
  await waitFor(() =>
    expect(
      mock.mock.calls.some(([url]) => String(url).includes("/confirm?")),
    ).toBe(true),
  );
  const call = mock.mock.calls.find(([url]) =>
    String(url).includes("/confirm?"),
  )!;
  const url = new URL(String(call[0]), "http://localhost");
  expect(url.searchParams.getAll("class_code")).toEqual(["CTK47C"]);
  expect(url.searchParams.get("confirm_missing")).toBe("true");
  expect(url.searchParams.get("missing_token")).toBe("reviewed-token");
  expect(
    await screen.findByText(
      "Đã nhập: 1 hồ sơ mới, 0 cập nhật, 0 không đổi, 1 không còn trong lớp.",
    ),
  ).toBeInTheDocument();
});

it("opens notes from a zero-count badge and refreshes the count after adding a note", async () => {
  const notes: unknown[] = [];
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    if (url.pathname === "/api/v1/students/001/academic-warnings")
      return response({ observations: [], terms: [] });
    if (url.pathname === "/api/v1/students/001/notes") {
      if (init?.method === "POST") {
        const note = {
          id: 1,
          student_id: "001",
          content: JSON.parse(String(init.body)).content,
          created_by: 1,
          created_by_name: "admin",
          created_at: "2026-11-01T01:00:00Z",
          updated_at: null,
          deleted_at: null,
        };
        notes.push(note);
        return response(note);
      }
      return response({
        items: notes,
        pagination: { page: 1, page_size: 20, total_count: notes.length },
      });
    }
    if (url.pathname === "/api/v1/students")
      return response({
        items: [{ ...student, note_count: notes.length }],
        pagination: { page: 1, page_size: 20, total_count: 1 },
      });
    throw new Error("Unexpected request " + url.pathname);
  });
  vi.stubGlobal("fetch", mock);
  mount();
  expect(await screen.findByLabelText("0 ghi chú nội bộ")).toBeInTheDocument();
  // No count bubble beside a student without notes: only the note icon.
  expect(screen.getByLabelText("0 ghi chú nội bộ")).not.toHaveTextContent("0");
  fireEvent.click(
    screen.getByRole("button", { name: "Mở ghi chú của Y-ba (001)" }),
  );
  const title = await screen.findByText("Ghi chú nội bộ · 001 · Y-ba");
  const dialog = title.closest<HTMLElement>('[role="dialog"]')!;
  expect(
    await within(dialog).findByText("Chưa có ghi chú nội bộ."),
  ).toBeInTheDocument();
  fireEvent.change(within(dialog).getByLabelText("Nội dung ghi chú"), {
    target: { value: "Ghi chú ngay từ danh sách" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Thêm ghi chú" }));
  expect(
    await within(dialog).findByText("Ghi chú ngay từ danh sách"),
  ).toBeInTheDocument();
  expect(await screen.findByLabelText("1 ghi chú nội bộ")).toBeInTheDocument();
  expect(
    mock.mock.calls.some(
      ([url]) =>
        new URL(String(url), "http://localhost").pathname ===
        "/api/v1/students/001",
    ),
  ).toBe(false);
  fireEvent.change(within(dialog).getByLabelText("Nội dung ghi chú"), {
    target: { value: "Bản nháp chưa lưu" },
  });
  // A click beside the window must not throw away what is being typed.
  const beside = dialog.closest<HTMLElement>(".ant-modal-wrap")!;
  fireEvent.mouseDown(beside);
  fireEvent.mouseUp(beside);
  fireEvent.click(beside);
  expect(screen.getByText("Ghi chú nội bộ · 001 · Y-ba")).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Mở ghi chú của Y-ba (001)" }),
  );
  const reopened = (
    await screen.findByText("Ghi chú nội bộ · 001 · Y-ba")
  ).closest<HTMLElement>('[role="dialog"]')!;
  expect(within(reopened).getByLabelText("Nội dung ghi chú")).toHaveValue("");
  expect(
    await within(reopened).findByText("Ghi chú ngay từ danh sách"),
  ).toBeInTheDocument();
});
