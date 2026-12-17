import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router";
import { getAdminPage } from "../../app/navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { SessionContext } from "../auth/session";
import { nonAdminSession } from "../auth/testSession";
import CurriculumPage from "./CurriculumPage";
import { allVersions, getVersion, getTargets, getHistory } from "./api";
import { getCatalogRecords } from "../../shared/api/client";
vi.mock("./api", () => ({
  allVersions: vi.fn(),
  getVersion: vi.fn(),
  previewImport: vi.fn(),
  commitImport: vi.fn(),
  getHistory: vi.fn().mockResolvedValue([]),
  getSuggestions: vi.fn().mockResolvedValue([]),
  getTargets: vi.fn().mockResolvedValue([]),
  getDiff: vi.fn().mockResolvedValue([]),
  act: vi.fn(),
  getPlanOverview: vi.fn(),
  getPlanSummary: vi.fn().mockResolvedValue({ plans: [], curricula: [] }),
  getCoverage: vi.fn().mockResolvedValue({
    status: "NO_FRAMEWORK",
    framework: null,
    track: "",
    base: null,
    origins: {},
    reconciliation: {
      total: 1,
      approved: 1,
      stale: 0,
      proposed: 0,
      rejected: 0,
      unreviewed: 0,
      quick_candidates: 0,
      by_type: { EQUIVALENT: 1 },
      by_semester: [],
      differences: [],
    },
    summary: {},
    blocks: [],
    selections: [],
    missing: [],
    outside: [],
  }),
}));
vi.mock("../../shared/api/client", () => ({ getCatalogRecords: vi.fn() }));
beforeEach(() => {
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
  vi.mocked(allVersions).mockResolvedValue([]);
  vi.mocked(getCatalogRecords).mockResolvedValue({
    items: [],
    pagination: { page: 1, page_size: 100, total_count: 0 },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
function Location() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output aria-label="Đường dẫn">{location.pathname}</output>
      <button onClick={() => void navigate(-1)}>Trở lại trình duyệt</button>
    </>
  );
}
function mount(
  kind: string,
  initial = kind === "PLAN"
    ? "/ke-hoach-dang-ky"
    : kind === "APPLIED"
      ? "/chuong-trinh-thuc-te"
      : "/khung-chuong-trinh",
  session: typeof nonAdminSession | null = null,
) {
  return render(
    <SessionContext.Provider value={session}>
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={[initial]}>
        <Location />
        <Routes>
          <Route
            path="/ke-hoach-dang-ky"
            element={<CurriculumPage kind="PLAN" />}
          />
          <Route
            path="/ke-hoach-dang-ky/:versionId/:tab?"
            element={<CurriculumPage kind="PLAN" />}
          />
          <Route
            path="/khung-chuong-trinh"
            element={<CurriculumPage kind={kind} />}
          />
          <Route
            path="/khung-chuong-trinh/:versionId/:tab?"
            element={<CurriculumPage kind={kind} />}
          />
          <Route
            path="/chuong-trinh-thuc-te"
            element={<CurriculumPage kind="APPLIED" />}
          />
          <Route
            path="/chuong-trinh-thuc-te/:versionId/:tab?"
            element={<CurriculumPage kind="APPLIED" />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
    </SessionContext.Provider>,
  );
}
describe("Curriculum management", () => {
  // "HK1" is the first semester of the programme, easy to read as the school term "HK01".
  it("titles a plan with its semester number, not like a school term", async () => {
    const document = { schema_version: "curriculum.v1", kind: "PLAN", plan_track: "COMMON", semester: 1, term_code: "HK01", academic_year: "2022-2023", code: "P1", name: "Kế hoạch K46 HK1 (HK01 2022-2023)", semester_count: 9, duration_years: 4, items: [], blocks: [], selection_groups: [], semester_summaries: [] };
    const version = { id: 1, kind: "PLAN", code: "P1", name: document.name, version: 1, revision: 1, status: "PUBLISHED", major_id: null, cohort_id: null, specialization_id: null, framework_id: null, base_id: null, document } as never;
    vi.mocked(allVersions).mockResolvedValue([version]);
    vi.mocked(getVersion).mockResolvedValue({ version, document, issues: [], mappings: [], totals: { offered: 0, required: 0, elective_offered: 0, non_accumulating: 0, required_to_select: null, to_register: 0, to_register_non_accumulating: 0, mandatory_elective: 0 } } as never);
    mount("PLAN", "/ke-hoach-dang-ky/1/items");
    expect(await screen.findByText("Kế hoạch K46 kỳ 1 (HK01 2022-2023) — phiên bản 1")).toBeInTheDocument();
  });

  it("shows a programme name only where it says more than the code", async () => {
    vi.mocked(allVersions).mockResolvedValue([{ id: 1, kind: "APPLIED", code: "CQ22CT", name: "CQ22CT", version: 1, revision: 1, status: "PUBLISHED", major_id: null, cohort_id: null, specialization_id: null, framework_id: null, base_id: null, document: {} } as never]);
    mount("APPLIED");
    expect(await screen.findByRole("cell", { name: "CQ22CT" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Tên" })).not.toBeInTheDocument();
  });

  // The plan code repeats the cohort, term and part in a form only the system reads.
  it("lists term plans by cohort instead of their codes", async () => {
    const document = { schema_version: "curriculum.v1", kind: "PLAN", plan_track: "COMMON", semester: 1, term_code: "HK01", academic_year: "2022-2023", code: "DHCQ2022-2022-2023-HK01-COMMON", name: "Kế hoạch", items: [] };
    vi.mocked(getCatalogRecords).mockImplementation(async (resource) => ({
      items: resource === "cohorts" ? [{ id: 3, code: "DHCQ2022", name: "K46" }] : [],
      pagination: { page: 1, page_size: 100, total_count: resource === "cohorts" ? 1 : 0 },
    }) as never);
    vi.mocked(allVersions).mockResolvedValue([{ id: 1, kind: "PLAN", code: document.code, name: "Kế hoạch", version: 1, revision: 1, status: "PUBLISHED", major_id: null, cohort_id: 3, specialization_id: null, framework_id: null, base_id: null, document } as never]);
    mount("PLAN");
    expect(await screen.findByRole("cell", { name: "K46 · DHCQ2022" })).toBeInTheDocument();
    expect(screen.queryByText(document.code)).not.toBeInTheDocument();
  });

  it("offers the change history to the administrator only", async () => {
    const document = {
      schema_version: "curriculum.v1", kind: "FRAMEWORK", plan_track: undefined, code: "CDIO", name: "Khung CDIO",
      semester_count: 8, duration_years: 4, graduation_credits: 150, strategy: "SINGLE_SOURCE", replacement_semesters: [],
      framework_evidence: "Quyết định", items: [], blocks: [], selection_groups: [], semester_summaries: [],
    };
    const version = {
      id: 1, kind: "FRAMEWORK", code: "CDIO", name: "Khung CDIO", version: 1, revision: 4, status: "PUBLISHED",
      major_id: null, cohort_id: null, specialization_id: null, framework_id: null, base_id: null, document,
    };
    vi.mocked(allVersions).mockResolvedValue([version]);
    vi.mocked(getVersion).mockResolvedValue({
      version, document, issues: [], mappings: [],
      totals: { offered: 0, required: 0, elective_offered: 0, non_accumulating: 0, required_to_select: null, to_register: 0, to_register_non_accumulating: 0, mandatory_elective: 0 },
    });
    vi.mocked(getTargets).mockResolvedValue([]);
    mount("FRAMEWORK", "/khung-chuong-trinh/1/history", nonAdminSession);
    expect(await screen.findByRole("tab", { name: "Học phần (0)", selected: true })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Lịch sử" })).not.toBeInTheDocument();
  });

  it("opens the simplified applied form and requires course data before saving", async () => {
    mount("APPLIED");
    fireEvent.click(screen.getByRole("button", { name: "Nhập dữ liệu" }));
    expect(screen.getByRole("button", { name: "Lưu bản nháp" })).toBeDisabled();
    expect(
      screen.getByLabelText("Tệp dữ liệu chương trình"),
    ).toBeInTheDocument();
    expect(screen.getByText("Thông tin chương trình")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Xem trước" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Tín chỉ tốt nghiệp"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("CTĐT cơ sở")).not.toBeInTheDocument();
  });
  it.each([
    ["FRAMEWORK", "/khung-chuong-trinh"],
    ["APPLIED", "/chuong-trinh-thuc-te"],
    ["PLAN", "/ke-hoach-dang-ky"],
  ])(
    "opens %s on a separate detail page and preserves tab history",
    async (kind, path) => {
      const document = {
        schema_version: "curriculum.v1",
        kind,
        plan_track: kind === "PLAN" ? "COMMON" : undefined,
        code: "CDIO",
        name: "Khung CDIO",
        semester_count: 8,
        duration_years: 4,
        graduation_credits: 150,
        strategy: "SINGLE_SOURCE",
        replacement_semesters: [],
        framework_evidence: "Quyết định",
        items:
          kind === "APPLIED"
            ? [
                {
                  position: 0,
                  course_code: "TC1002",
                  course_name: "Cầu lông",
                  credits: 2,
                  semester: 1,
                  requirement: "REQUIRED",
                  origin: "DIRECT",
                  is_non_accumulating: true,
                },
              ]
            : [],
        blocks: [],
        selection_groups: [],
        semester_summaries: [],
      };
      const version = {
        id: 1,
        kind,
        code: "CDIO",
        name: "Khung CDIO",
        version: 1,
        revision: 4,
        status: "PUBLISHED",
        major_id: null,
        cohort_id: null,
        specialization_id: null,
        framework_id: kind === "APPLIED" ? 2 : null,
        base_id: null,
        document,
      };
      vi.mocked(allVersions).mockResolvedValue([version]);
      vi.mocked(getVersion).mockResolvedValue({
        version,
        document,
        issues: [],
        mappings:
          kind === "APPLIED"
            ? [
                {
                  item_index: 0,
                  framework_item_id: 10,
                  mapping_type: "EQUIVALENT",
                  status: "CONFIRMED_EQUIVALENT",
                  evidence: "Quyết định",
                },
              ]
            : [],
        totals: {
          offered: 0,
          required: 0,
          elective_offered: 0,
          non_accumulating: 0,
          required_to_select: null,
          to_register: 0,
          to_register_non_accumulating: 0,
          mandatory_elective: 0,
        },
      });
      vi.mocked(getTargets).mockResolvedValue([
        {
          id: 10,
          position: 0,
          course_code: "TC1002",
          course_name: "Thể chất 2",
          credits: 2,
          track: null,
        },
      ]);
      mount(kind);
      fireEvent.click(await screen.findByRole("link", { name: "Chi tiết" }));
      // An applied curriculum opens on its dashboard (SPEC 17), a term plan on its courses.
      await waitFor(() =>
        expect(screen.getByLabelText("Đường dẫn")).toHaveTextContent(
          `${path}/1/${kind === "APPLIED" ? "dashboard" : kind === "PLAN" ? "summary" : "items"}`,
        ),
      );
      expect(
        screen.queryByPlaceholderText("Tìm mã hoặc tên chương trình"),
      ).not.toBeInTheDocument();
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "Tạo phiên bản mới" }),
        ).toBeInTheDocument(),
      );
      expect(
        screen.queryByRole("button", { name: "Chỉnh sửa nháp" }),
      ).not.toBeInTheDocument();
      if (kind === "APPLIED") {
        expect(
          await screen.findByText(/Chưa chọn khung tham chiếu/),
        ).toBeInTheDocument();
        fireEvent.click(screen.getByRole("tab", { name: "Học phần (1)" }));
        await waitFor(() =>
          expect(screen.getByLabelText("Đường dẫn")).toHaveTextContent(
            `${path}/1/items`,
          ),
        );
        expect(
          await screen.findByText("Đã duyệt", { selector: ".ant-tag" }),
        ).toBeInTheDocument();
        expect(screen.getByText("Tương đương")).toBeInTheDocument();
        expect(
          await screen.findByText("TC1002 — Thể chất 2"),
        ).toBeInTheDocument();
      }
      fireEvent.click(screen.getByRole("tab", { name: "Lịch sử" }));
      await waitFor(() =>
        expect(screen.getByLabelText("Đường dẫn")).toHaveTextContent(
          `${path}/1/history`,
        ),
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Trở lại trình duyệt" }),
      );
      await waitFor(() =>
        expect(
          screen.getByRole("tab", {
            name: `Học phần (${document.items.length})`,
          }),
        ).toHaveAttribute("aria-selected", "true"),
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Quay lại danh sách" }),
      );

      expect(
        await screen.findByPlaceholderText("Tìm mã hoặc tên chương trình"),
      ).toBeInTheDocument();
    },
  );
  it("lists published applied curricula by cohort and filters archived ones on demand", async () => {
    const applied = (
      id: number,
      code: string,
      status: string,
      cohort_id: number,
      specialization_id: number | null,
      version = 1,
    ) => ({
      id,
      kind: "APPLIED",
      code,
      name: code,
      version,
      revision: 1,
      status,
      major_id: 1,
      cohort_id,
      specialization_id,
      framework_id: 1,
      base_id: null,
      document: {
        schema_version: "curriculum.v1",
        kind: "APPLIED",
        code,
        name: code,
        items: [],
      },
    });
    vi.mocked(allVersions).mockResolvedValue([
      applied(26, "CQ23CT-PM", "PUBLISHED", 2, 1),
      applied(28, "CQ22CT-MMT", "PUBLISHED", 1, 2, 2),
      applied(4, "CQ22CT-MMT", "ARCHIVED", 1, 2),
      applied(2, "CQ22CT", "PUBLISHED", 1, null),
      applied(8, "CQ23CT", "PUBLISHED", 2, null),
    ] as never);
    const records: Record<string, { id: number; code: string; name: string }[]> = {
      cohorts: [
        { id: 1, code: "DHCQ2022", name: "Khóa 46" },
        { id: 2, code: "DHCQ2023", name: "Khóa 47" },
      ],
      specializations: [
        { id: 1, code: "PM", name: "Kỹ thuật phần mềm" },
        { id: 2, code: "MMT", name: "Mạng máy tính" },
      ],
    };
    vi.mocked(getCatalogRecords).mockImplementation(async (resource) => {
      const items = records[resource] ?? [];
      return {
        items,
        pagination: { page: 1, page_size: 100, total_count: items.length },
      };
    });
    mount("APPLIED");
    await waitFor(() =>
      expect(screen.getAllByText("Khóa 47 · DHCQ2023").length).toBeGreaterThan(0),
    );
    const rows = () =>
      screen
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.textContent);
    // Published only, K46 before K47, the common part before its specializations.
    expect(rows()).toEqual([
      expect.stringMatching(/^Khóa 46 · DHCQ2022CQ22CTChung/),
      expect.stringMatching(/^Khóa 46 · DHCQ2022CQ22CT-MMT.*Mạng máy tính2/),
      expect.stringMatching(/^Khóa 47 · DHCQ2023CQ23CTChung/),
      expect.stringMatching(/^Khóa 47 · DHCQ2023CQ23CT-PM.*Kỹ thuật phần mềm/),
    ]);
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Trạng thái" }));
    fireEvent.click(await screen.findByTitle("Đã lưu trữ"));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rows()[0]).toMatch(/CQ22CT-MMT.*Đã lưu trữ/);
  });
  it("reports API failure instead of showing fabricated curriculum data", async () => {
    vi.mocked(allVersions).mockRejectedValue(
      new Error("Dịch vụ chưa sẵn sàng"),
    );
    mount("PLAN");
    expect(
      await screen.findByText("Dịch vụ chưa sẵn sàng"),
    ).toBeInTheDocument();
  });
  it.each([
    ["FRAMEWORK", "/khung-chuong-trinh", "Khung chương trình"],
    ["APPLIED", "/chuong-trinh-thuc-te", "CTĐT áp dụng"],
  ])(
    "loads a direct %s URL and keeps its menu selected",
    async (kind, path, section) => {
      vi.mocked(getVersion).mockRejectedValue(
        new Error("Không tìm thấy phiên bản."),
      );
      mount(kind, `${path}/7/history`);
      expect(
        await screen.findByText("Không tìm thấy phiên bản."),
      ).toBeInTheDocument();
      expect(vi.mocked(getVersion)).toHaveBeenCalledWith(7);
      expect(getAdminPage(`${path}/7/history`)).toMatchObject({
        key: path,
        section,
        title: "Lịch sử",
      });
      expect(
        screen.getByRole("button", { name: "Quay lại danh sách" }),
      ).toBeInTheDocument();
    },
  );
  it.each([
    ["FRAMEWORK", "/khung-chuong-trinh"],
    ["APPLIED", "/chuong-trinh-thuc-te"],
  ])("redirects an invalid %s detail ID to its list", async (kind, path) => {
    mount(kind, `${path}/invalid/items`);
    await waitFor(() =>
      expect(screen.getByLabelText("Đường dẫn")).toHaveTextContent(
        new RegExp(`^${path}$`),
      ),
    );
    expect(getVersion).not.toHaveBeenCalled();
  });
});

describe("Framework detail layout", () => {
  const course = (position: number, course_code: string, course_name: string, extra: Record<string, unknown> = {}) => ({
    position, course_code, course_name, credits: 3, semester: 1, requirement: "REQUIRED", block_code: "A1", origin: "DIRECT", is_non_accumulating: false, ...extra,
  });
  const open = (tab = "items", issues: unknown[] = []) => {
    const document = {
      schema_version: "curriculum.v1", kind: "FRAMEWORK", code: "CDIO", name: "Khung CDIO", semester_count: 8, duration_years: 4, graduation_credits: 150,
      framework_evidence: "CDIO K44",
      items: [
        course(0, "CT1101", "Nhập môn ngành"),
        course(1, "TC1002", "Cầu lông", { semester: 2, is_non_accumulating: true }),
      ],
      blocks: [{ code: "A", name: "Đại cương", required_credits: 46 }, { code: "A1", parent: "A", name: "Chính trị", required_credits: 11 }, { code: "A6", parent: "A", name: "Toán và Tin", required_credits: 20 }],
      selection_groups: [{ code: "A6", block_code: "A6", minimum_credits: 9, eligible_course_codes: ["CT1101"] }],
      semester_summaries: [{ semester: 5, specialization: "NETWORK", offered_credits_total: 33, elective_credits_to_register: 10, total_credits_to_register_excluding_non_accumulating: 22 }],
    };
    const version = { id: 1, kind: "FRAMEWORK", code: "CDIO", name: "Khung CDIO", version: 1, revision: 4, status: "PUBLISHED", major_id: null, cohort_id: null, specialization_id: null, framework_id: null, base_id: null, document };
    vi.mocked(allVersions).mockResolvedValue([version] as never);
    vi.mocked(getVersion).mockResolvedValue({
      version, document, issues, mappings: [],
      totals: { offered: 0, required: 0, elective_offered: 0, non_accumulating: 0, required_to_select: null, to_register: 0, to_register_non_accumulating: 0, mandatory_elective: 0 },
    } as never);
    mount("FRAMEWORK", `/khung-chuong-trinh/1/${tab}`);
  };

  it("states the framework facts in one line instead of count tiles", async () => {
    open();
    expect(await screen.findByText("150 TC")).toBeInTheDocument();
    expect(screen.getByText("CDIO K44")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Thống kê khung chương trình" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Đối chiếu (0)" })).not.toBeInTheDocument();
  });

  it("keeps the reconcile tab while there is something to look at", async () => {
    open("items", [{ key: "k", severity: "WARNING", status: "OPEN", message: "Thiếu mã" }]);
    expect(await screen.findByRole("tab", { name: "Đối chiếu (1)" })).toBeInTheDocument();
  });

  it("offers both exports behind one button", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: /Xuất/ }));
    expect(await screen.findByRole("link", { name: "Tệp CSV" })).toHaveAttribute("href", "/api/v1/curriculum/versions/1/export?format=csv");
    expect(screen.getByRole("link", { name: "Tệp JSON" })).toHaveAttribute("href", "/api/v1/curriculum/versions/1/export");
  });

  it("searches the courses and marks the non-accumulating ones by their name", async () => {
    open();
    expect(await screen.findByRole("cell", { name: "Cầu lông Không tích lũy" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Cách thêm" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Tìm mã hoặc tên môn"), { target: { value: "ct11" } });
    expect(screen.getByRole("cell", { name: "Nhập môn ngành" })).toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: /Cầu lông/ })).not.toBeInTheDocument();
  });

  it("nests the blocks and opens a group to show its courses", async () => {
    open("blocks");
    expect(await screen.findByRole("heading", { name: "Khối kiến thức" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Nhóm tự chọn" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Khối cha" })).not.toBeInTheDocument();
    const group = screen.getByRole("row", { name: /A6 — Toán và Tin.*1 học phần/ });
    expect(screen.queryByText("CT1101")).not.toBeInTheDocument();
    fireEvent.click(within(group).getByRole("button"));
    expect(screen.getByText("CT1101")).toBeInTheDocument();
  });

  it("lists a block's courses once the block is opened", async () => {
    open("blocks");
    const block = await screen.findByRole("row", { name: /Chính trị\s*· 2 học phần/ });
    expect(screen.queryByRole("cell", { name: /Cầu lông/ })).not.toBeInTheDocument();
    fireEvent.click(block);
    expect(screen.getByRole("cell", { name: "CT1101" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Cầu lông Không tích lũy" })).toBeInTheDocument();
  });

  it("names the specialization in the per-term plan and drops the empty year column", async () => {
    open("plans");
    expect(await screen.findByRole("tab", { name: "Kế hoạch theo kỳ", selected: true })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Mạng máy tính" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Năm học" })).not.toBeInTheDocument();
  });

  it("says who changed the framework and what they did", async () => {
    vi.mocked(getHistory).mockResolvedValueOnce([{ id: 7, action: "publish", admin_id: 3, actor_name: "Nguyễn A", occurred_at: "2026-11-15T08:00:00+07:00" }]);
    open("history");
    expect(await screen.findByRole("cell", { name: "Nguyễn A" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Công bố" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: /15\/11\/2026/ })).toBeInTheDocument();
  });
});

describe("Applied curriculum detail layout", () => {
  const open = (tab: string) => {
    const course = (position: number, semester: number, course_code: string) => ({
      position, semester, course_code, course_name: `Môn ${course_code}`, credits: 3, requirement: "REQUIRED", origin: "DIRECT",
    });
    const document = {
      schema_version: "curriculum.v1", kind: "APPLIED", code: "CQ", name: "CQ", semester_count: 9, duration_years: 4.5, graduation_credits: 150,
      items: [course(0, 3, "CT300"), course(1, 1, "CT100")], blocks: [], selection_groups: [], semester_summaries: [],
    };
    const version = { id: 1, kind: "APPLIED", code: "CQ", name: "CQ", version: 1, revision: 4, status: "PUBLISHED", major_id: null, cohort_id: null, specialization_id: null, framework_id: null, base_id: null, document };
    vi.mocked(allVersions).mockResolvedValue([version] as never);
    vi.mocked(getVersion).mockResolvedValue({
      version, document, issues: [], mappings: [],
      totals: { offered: 0, required: 0, elective_offered: 0, non_accumulating: 0, required_to_select: null, to_register: 0, to_register_non_accumulating: 0, mandatory_elective: 0 },
    } as never);
    mount("APPLIED", `/chuong-trinh-thuc-te/1/${tab}`);
  };

  it("drops the count tiles and the tabs that have nothing in them", async () => {
    open("items");
    expect(await screen.findByText("150 TC")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Thống kê CTĐT áp dụng" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Đối chiếu (0)" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Tổng hợp kế hoạch" })).not.toBeInTheDocument();
  });

  it("lists courses by semester, without the columns nobody filled in", async () => {
    open("items");
    await screen.findByRole("cell", { name: "CT100" });
    expect(screen.getAllByRole("cell", { name: /^CT[0-9]+$/ }).map((cell) => cell.textContent)).toEqual(["CT100", "CT300"]);
    for (const title of ["Khối", "Chuyên ngành", "Cách thêm", "Không tích lũy", "Số tiết LT"])
      expect(screen.queryByRole("columnheader", { name: title })).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Đối chiếu với khung/ })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Tìm mã hoặc tên môn")).toBeInTheDocument();
  });
});

describe("Term plan detail layout", () => {
  const open = (tab = "summary") => {
    const document = {
      schema_version: "curriculum.v1", kind: "PLAN", plan_track: "COMMON", semester: 1, term_code: "HK01", academic_year: "2022-2023", code: "P1", name: "Kế hoạch K46 HK1",
      semester_count: 9, duration_years: 4.5, graduation_credits: 150, blocks: [], selection_groups: [], semester_summaries: [],
      items: [{ position: 0, semester: 1, course_code: "CT100", course_name: "Môn CT100", credits: 3, requirement: "REQUIRED", registration_rule: "MANDATORY", origin: "DIRECT" }],
    };
    const base = { id: 2, kind: "APPLIED", code: "CQ", name: "CTĐT K46", version: 1, revision: 1, status: "PUBLISHED", major_id: null, cohort_id: null, specialization_id: null, framework_id: null, base_id: null, document: {} };
    const version = { id: 1, kind: "PLAN", code: "P1", name: document.name, version: 1, revision: 1, status: "PUBLISHED", major_id: null, cohort_id: null, specialization_id: null, framework_id: null, base_id: 2, document };
    vi.mocked(allVersions).mockResolvedValue([version, base] as never);
    vi.mocked(getVersion).mockResolvedValue({
      version, document, issues: [], mappings: [], plan_matches: [],
      totals: { offered: 3, required: 3, elective_offered: 0, non_accumulating: 0, required_to_select: 0, to_register: 3, to_register_non_accumulating: 0, mandatory_elective: 0 },
    } as never);
    mount("PLAN", `/ke-hoach-dang-ky/1/${tab}`);
  };

  it("keeps one tab for the courses and leaves out the empty ones", async () => {
    open("items");
    expect(await screen.findByRole("tab", { name: "Học phần (1)", selected: true })).toBeInTheDocument();
    expect(screen.getByLabelText("Đường dẫn")).toHaveTextContent("/ke-hoach-dang-ky/1/summary");
    expect(screen.getByRole("tab", { name: "Đối chiếu CTĐT" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Tổng quan" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /Lỗi & cảnh báo/ })).not.toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Môn CT100" })).toBeInTheDocument();
  });

  it("states only what the title does not", async () => {
    open();
    expect(await screen.findByRole("link", { name: "CTĐT K46 — v1" })).toHaveAttribute("href", "/chuong-trinh-thuc-te/2/dashboard");
    for (const label of ["Thời lượng", "Khung tham chiếu", "Phần kế hoạch", "Học kỳ"])
      expect(screen.queryByText(label)).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Quay lại danh sách" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /Xuất/ }));
    expect(await screen.findByRole("link", { name: "Tệp CSV" })).toBeInTheDocument();
  });
});

it("opens the list with the search kept in the address", async () => {
  mount("FRAMEWORK", "/khung-chuong-trinh?search=abc");
  expect(screen.getByPlaceholderText("Tìm mã hoặc tên chương trình")).toHaveValue("abc");
});

it("returns from a detail page to the list as it was filtered", async () => {
  vi.mocked(allVersions).mockResolvedValue([{ id: 1, kind: "FRAMEWORK", code: "P1", name: "P1", version: 1, revision: 1, status: "PUBLISHED", major_id: null, cohort_id: null, specialization_id: null, framework_id: null, base_id: null, document: {} } as never]);
  vi.mocked(getVersion).mockRejectedValue(new Error("Không tải được"));
  mount("FRAMEWORK", "/khung-chuong-trinh?search=P1");
  fireEvent.click(await screen.findByRole("link", { name: "Chi tiết" }));
  fireEvent.click(await screen.findByRole("button", { name: "Quay lại danh sách" }));
  expect(await screen.findByPlaceholderText("Tìm mã hoặc tên chương trình")).toHaveValue("P1");
});
