import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { StatusTag, statusLabels } from "./CurriculumTables";
import PlanCourses from "./PlanCourses";
import PlanImportModal from "./PlanImportModal";
import PlanMatrix from "./PlanMatrix";
import PlanRegistration from "./PlanRegistration";
import PlanOverview from "./PlanOverview";
import PlanCurriculumModal from "./PlanCurriculumModal";
import PlanTermOverview from "./PlanTermOverview";
import PlanDashboard from "./PlanDashboard";
import AppliedTermPlans from "./AppliedTermPlans";
import {
  act,
  commitPlanClone,
  commitPlanImport,
  getPlanOverview,
  getTargets,
  getVersion,
  previewImport,
  previewPlanClone,
  previewPlanImport,
  type Detail,
  type Document,
  type PlanCurriculum,
  type PlanStatus,
  type PlanSummaryReport,
  type Version,
} from "./api";

vi.mock("./api", () => ({
  act: vi.fn(),
  commitPlanClone: vi.fn(),
  commitPlanImport: vi.fn(),
  previewPlanClone: vi.fn(),
  previewPlanImport: vi.fn(),
  getPlanOverview: vi.fn(),
  getTargets: vi.fn(),
  getVersion: vi.fn(),
  previewImport: vi.fn(),
}));
const document: Document = {
  schema_version: "curriculum.v1",
  kind: "PLAN",
  plan_track: "NETWORK",
  semester: 6,
  academic_year: "2024-2025",
  term_code: "HK02",
  code: "K46-PLAN-NETWORK",
  name: "Kế hoạch Mạng",
  semester_count: 9,
  duration_years: 4.5,
  graduation_credits: 150,
  strategy: "SINGLE_SOURCE",
  replacement_semesters: [],
  framework_evidence: "",
  items: [
    {
      position: 0,
      course_code: "OLD",
      course_name: "Tên trong kế hoạch",
      credits: 3,
      semester: 6,
      track: "NETWORK",
      requirement: "REQUIRED",
      origin: "DIRECT",
      is_non_accumulating: false,
    },
  ],
  blocks: [],
  selection_groups: [],
  semester_summaries: [],
};
const version = {
  id: 12,
  kind: "PLAN",
  code: document.code,
  name: document.name,
  version: 1,
  revision: 3,
  status: "DRAFT",
  base_id: 42,
  academic_term_id: 8,
  major_id: 1,
  cohort_id: 2,
  framework_id: 4,
  specialization_id: 5,
  document,
} as Version;
const detail: Detail = {
  version,
  document,
  mappings: [],
  issues: [],
  plan_matches: [
    {
      item_index: 0,
      status: "NOT_FOUND",
      method: "AUTO",
      applied_item_ids: [],
      applied_courses: [],
      mapping_types: [],
      evidence: "",
      message: "Chưa tìm thấy",
    },
  ],
  totals: {
    offered: 3,
    required: 3,
    elective_offered: 0,
    non_accumulating: 0,
    required_to_select: 0,
    to_register: 0,
    to_register_non_accumulating: 0,
    mandatory_elective: 0,
  },
};
const base = {
  ...version,
  id: 42,
  kind: "APPLIED",
  status: "PUBLISHED",
  code: "CQ22CT-MMT",
  name: "CTĐT Mạng",
  document: { ...document, kind: "APPLIED" },
};
const framework = {
  ...version,
  id: 4,
  kind: "FRAMEWORK",
  name: "Khung",
  document: { ...document, kind: "FRAMEWORK" },
};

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
  vi.mocked(getTargets).mockResolvedValue([
    {
      id: 100,
      position: 0,
      course_code: "NEW",
      course_name: "Học phần CTĐT",
      credits: 3,
      track: null,
    },
  ]);
  vi.mocked(getVersion).mockResolvedValue({
    ...detail,
    version: base,
    mappings: [
      {
        item_index: 0,
        framework_item_id: 300,
        mapping_type: "EQUIVALENT",
        status: "CONFIRMED_EQUIVALENT",
        evidence: "Decision",
      },
    ],
  });
  vi.mocked(act).mockResolvedValue(detail);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
function mount(node: React.ReactNode) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
          },
        })
      }
    >
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

it("confirms a plan difference against an approved applied course with evidence and revision", async () => {
  mount(
    <PlanCourses
      document={document}
      matches={detail.plan_matches!}
      detail={detail}
    />,
  );
  expect(screen.getByText("Chưa tìm thấy")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Đối chiếu" }));
  const modal = await screen.findByRole("dialog");
  fireEvent.mouseDown(within(modal).getByRole("combobox"));
  fireEvent.click(await screen.findByText("NEW — Học phần CTĐT (3 TC)"));
  fireEvent.change(within(modal).getByLabelText("Căn cứ xác nhận"), {
    target: { value: "Xác nhận mã cũ" },
  });
  fireEvent.click(
    within(modal).getByRole("button", { name: "Xác nhận đối chiếu" }),
  );
  await waitFor(() =>
    expect(act).toHaveBeenCalledWith(
      12,
      expect.objectContaining({
        action: "plan_mapping",
        item_index: 0,
        applied_item_ids: [100],
        evidence: "Xác nhận mã cũ",
        expected_revision: 3,
      }),
    ),
  );
});

it("saves a separate plan linked to one applied version without a duplicate common plan", async () => {
  const onSave = vi.fn().mockResolvedValue(undefined);
  vi.mocked(previewImport).mockResolvedValue({
    document,
    issues: [],
    totals: detail.totals,
    can_commit: true,
    preview_token: "plan-token",
  });
  mount(
    <PlanCurriculumModal
      initialDocument={document}
      initialVersion={version}
      target={version}
      versions={[base, framework]}
      onCancel={vi.fn()}
      onSave={onSave}
    />,
  );
  expect(
    screen.getByText("Mạng máy tính", { exact: true }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Lưu bản nháp" }));
  await waitFor(() =>
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "PLAN",
        track: "NETWORK",
        base_id: 42,
        academic_term_id: 8,
        target_id: 12,
        expected_revision: 3,
        preview_token: "plan-token",
      }),
    ),
  );
});

it("reads the whole course by specialization without combining plans by hand", async () => {
  vi.mocked(getPlanOverview).mockResolvedValue({
    parts: [version],
    terms: [
      {
        version_id: 12,
        code: "K46-2024-2025-HK02-NETWORK",
        status: "PUBLISHED",
        semester: 6,
        academic_year: "2024-2025",
        term_code: "HK02",
        plan_track: "NETWORK",
        totals: { ...detail.totals, to_register: 17 },
      },
    ],
    document,
    totals: { ...detail.totals, to_register: 152 },
    matches: detail.plan_matches!,
    issues: [
      {
        key: "overview-graduation",
        severity: "WARNING",
        status: "OPEN",
        position: -1,
        message: "Tổng tín chỉ tích lũy phải đăng ký là 152 TC",
      },
    ],
  });
  mount(<PlanOverview versions={[version]} current={version} />);
  await waitFor(() => expect(getPlanOverview).toHaveBeenCalledWith(1, 2, 5));
  expect(
    await screen.findByRole("link", { name: "K46 · HK02 2024-2025 · Mạng máy tính" }),
  ).toBeInTheDocument();
  expect(screen.getByText("152")).toBeInTheDocument();
  expect(screen.queryByText("Số dòng của phần kế hoạch")).not.toBeInTheDocument();
  expect(
    screen.getByText("Tổng tín chỉ tích lũy phải đăng ký là 152 TC"),
  ).toBeInTheDocument();
  expect(act).not.toHaveBeenCalled();
});

const course = (
  position: number,
  course_code: string,
  extra: Partial<Document["items"][number]>,
) => ({
  position,
  course_code,
  course_name: `Môn ${course_code}`,
  credits: 3,
  semester: 6,
  requirement: "ELECTIVE",
  origin: "DIRECT",
  is_non_accumulating: false,
  ...extra,
});
const term: Document = {
  ...document,
  items: [
    course(0, "REQ", {
      requirement: "REQUIRED",
      registration_rule: "MANDATORY",
    }),
    course(1, "PY", {
      registration_rule: "MANDATORY",
      selection_group: "SUPPORT",
      registration_note: "Bổ trợ chuyên ngành",
    }),
    course(2, "CH1", {
      registration_rule: "GROUP_CHOICE",
      selection_group: "GENERAL",
    }),
    course(3, "CH2", {
      registration_rule: "GROUP_CHOICE",
      selection_group: "GENERAL",
    }),
  ],
  selection_groups: [
    {
      code: "SUPPORT",
      name: "Tự chọn bổ trợ",
      group_type: "SUPPORT",
      minimum_credits: 3,
      eligible_course_codes: ["PY"],
    },
    {
      code: "GENERAL",
      name: "Tự chọn",
      group_type: "GENERAL",
      minimum_credits: 3,
      eligible_course_codes: ["CH1", "CH2"],
    },
  ],
};

it("groups the term by obligation with the credit formula", () => {
  mount(
    <PlanRegistration
      document={term}
      totals={{
        ...detail.totals,
        to_register: 9,
        mandatory_elective: 3,
        required_to_select: 3,
      }}
    />,
  );
  expect(screen.getByText("Phải đăng ký: 9 TC tích lũy")).toBeInTheDocument();
  expect(
    screen.getByText(
      "= Bắt buộc 3 + Tự chọn bắt buộc đăng ký 3 + Tối thiểu các nhóm tự chọn 3",
    ),
  ).toBeInTheDocument();
  expect(screen.getByText("Bắt buộc — 1 học phần · 3 TC")).toBeInTheDocument();
  expect(
    screen.getByText("Tự chọn bắt buộc đăng ký — 1 học phần · 3 TC"),
  ).toBeInTheDocument();
  expect(screen.getAllByText("Bổ trợ chuyên ngành").length).toBeGreaterThan(0);
  expect(
    screen.getByText("Nhóm Tự chọn: chọn tối thiểu 3/6 TC"),
  ).toBeInTheDocument();
  // A group fully covered by designated courses offers no further choice.
  expect(screen.queryByText(/Tự chọn bổ trợ: chọn tối thiểu/)).toBeNull();
});

it("shows how many credits remain when a group contains a designated course", () => {
  mount(
    <PlanRegistration
      document={{
        ...term,
        items: term.items.map((item) =>
          item.course_code === "CH1"
            ? { ...item, registration_rule: "MANDATORY" }
            : item,
        ),
        selection_groups: term.selection_groups.map((group) =>
          group.code === "GENERAL" ? { ...group, minimum_credits: 6 } : group,
        ),
      }}
      totals={{ ...detail.totals, to_register: 12 }}
    />,
  );
  expect(
    screen.getByText(
      "Nhóm Tự chọn: chọn tối thiểu 6/6 TC (đã có 3 TC bắt buộc đăng ký, chọn thêm 3 TC)",
    ),
  ).toBeInTheDocument();
});

it("keeps a course without a registration rule on screen", () => {
  mount(
    <PlanRegistration
      document={{ ...term, items: [course(9, "LOST", {})] }}
      totals={detail.totals}
    />,
  );
  expect(screen.getByText("Chưa xác định nghĩa vụ — 1 học phần · 3 TC")).toBeInTheDocument();
  expect(screen.getByRole("cell", { name: "Môn LOST" })).toBeInTheDocument();
});

it("writes the credit formula only when more than the required courses count", () => {
  mount(
    <PlanRegistration
      document={{ ...term, items: [term.items[0]], selection_groups: [] }}
      totals={{ ...detail.totals, to_register: 3 }}
    />,
  );
  expect(screen.getByText("Phải đăng ký: 3 TC tích lũy")).toBeInTheDocument();
  expect(screen.queryByText(/^= Bắt buộc/)).not.toBeInTheDocument();
});

const sourceTotals = {
  offered_credits_total: 12,
  required_credits_total: 3,
  elective_credits_offered_total: 9,
  elective_credits_to_register: 6,
};

it("says in one line that the term agrees with its source table", () => {
  mount(
    <PlanTermOverview
      detail={{ ...detail, document: { ...term, semester_summaries: [sourceTotals] }, version: { ...detail.version, status: "PUBLISHED" } }}
      versions={[base as Version]}
    />,
  );
  expect(screen.getByText("Khớp với bảng tổng hợp trong văn bản.")).toBeInTheDocument();
  expect(screen.queryByRole("columnheader", { name: "Văn bản" })).not.toBeInTheDocument();
});

it("asks for no choice between pending and all rows when nothing is pending", () => {
  mount(
    <PlanCourses
      document={document}
      matches={[{ ...detail.plan_matches![0], status: "CONFIRMED" }]}
      detail={detail}
    />,
  );
  expect(screen.queryByText("Cần xử lý (0)")).not.toBeInTheDocument();
  expect(screen.getByText("Tên trong kế hoạch")).toBeInTheDocument();
});

it("shows a group row as one choice among its member courses", () => {
  mount(
    <PlanRegistration
      document={{
        ...term,
        items: [
          course(0, "TC1002D/TC1003D", {
            row_type: "GROUP_PLACEHOLDER",
            member_codes: ["TC1002D", "TC1003D"],
            requirement: "REQUIRED",
            credits: 1,
            registration_rule: "GROUP_CHOICE",
            selection_group: "PHYSICAL",
            is_non_accumulating: true,
          }),
        ],
        selection_groups: [
          {
            code: "PHYSICAL",
            name: "Giáo dục thể chất 2",
            minimum_credits: 1,
            eligible_course_codes: [],
          },
        ],
      }}
      totals={detail.totals}
    />,
  );
  expect(screen.getByText("Chọn 1 trong 2:")).toBeInTheDocument();
  expect(screen.getByText("TC1003D")).toBeInTheDocument();
  expect(screen.getByText("Không tích lũy")).toBeInTheDocument();
});

it("summarizes the term: credit structure, source check and readiness", () => {
  const onOpenTab = vi.fn();
  mount(
    <PlanTermOverview
      detail={{
        ...detail,
        document: {
          ...term,
          semester_summaries: [
            {
              offered_credits_total: 12,
              required_credits_total: 3,
              elective_credits_offered_total: 6,
              elective_credits_to_register: 3,
              selection_note: "Chọn 3 TC tự chọn",
            },
          ],
        },
        totals: {
          ...detail.totals,
          to_register: 9,
          required_to_select: 3,
        },
        issues: [
          {
            key: "summary:0",
            severity: "WARNING",
            status: "OPEN",
            position: -1,
            message: "Lệch văn bản",
          },
        ],
      }}
      versions={[base as Version]}
      onOpenTab={onOpenTab}
    />,
  );
  expect(screen.getByText("= Bắt buộc 3 + Tự chọn bắt buộc đăng ký 3 + Tối thiểu các nhóm tự chọn 3")).toBeInTheDocument();
  // 4 rows add up to 12 TC; the source says 6 elective where the rows offer 9. Only that line is shown.
  expect(screen.getByRole("row", { name: "Tự chọn cung cấp 6 9" })).toBeInTheDocument();
  expect(screen.queryByRole("row", { name: /Tổng TC cung cấp/ })).not.toBeInTheDocument();
  expect(screen.getByText("Ghi chú văn bản: Chọn 3 TC tự chọn")).toBeInTheDocument();
  expect(screen.getByText("1 cảnh báo chưa xác nhận")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "1 dòng chưa đối chiếu với CTĐT" }));
  expect(onOpenTab).toHaveBeenCalledWith("reconcile");
});

it("shows the curriculum course of the same code and what differs before confirming", async () => {
  vi.mocked(getTargets).mockResolvedValue([
    {
      id: 101,
      position: 3,
      course_code: "OLD1D",
      course_name: "Tên trong CTĐT",
      credits: 4,
      track: null,
    },
  ]);
  mount(
    <PlanCourses
      document={{
        ...document,
        items: [{ ...document.items[0], course_code: "OLD1" }],
      }}
      matches={[{ ...detail.plan_matches![0], status: "CHANGED" }]}
      detail={detail}
    />,
  );
  expect(screen.getByText("Cần xử lý (1)")).toBeInTheDocument();
  expect(await screen.findByText("Khác tên")).toBeInTheDocument();
  expect(screen.getByText("Khác TC: 3 → 4")).toBeInTheDocument();
});

const planStatus = (
  version_id: number,
  semester: number,
  specialization_id: number | null,
  status: string,
  extra: Partial<PlanStatus> = {},
): PlanStatus => ({
  version_id,
  code: `PLAN-${version_id}`,
  name: `Plan ${version_id}`,
  version: 1,
  status,
  major_id: 1,
  cohort_id: 2,
  specialization_id,
  base_id: specialization_id ? 42 : 43,
  base_current: true,
  semester,
  academic_year: "2024-2025",
  term_code: "HK01",
  plan_track: specialization_id ? "NETWORK" : "COMMON",
  rows: 6,
  totals: { ...detail.totals, to_register: 16 },
  matches: { CONFIRMED: 6 },
  unreconciled: 0,
  blockers: 0,
  open_warnings: 0,
  source_mismatch: false,
  cloned_from: null,
  ...extra,
});
const curriculum = (
  id: number,
  code: string,
  specialization_id: number | null,
): PlanCurriculum => ({
  id,
  code,
  version: 1,
  major_id: 1,
  cohort_id: 2,
  specialization_id,
  semester_count: 3,
  graduation_credits: 150,
});
const summary: PlanSummaryReport = {
  curricula: [curriculum(43, "CQ22CT", null), curriculum(42, "CQ22CT-MMT", 5)],
  plans: [
    planStatus(1, 1, null, "PUBLISHED"),
    planStatus(5, 3, null, "DRAFT"),
    planStatus(2, 2, 5, "PUBLISHED"),
    planStatus(3, 2, 5, "DRAFT", { version: 2, unreconciled: 3, blockers: 3 }),
    planStatus(4, 1, 5, "DRAFT", {
      unreconciled: 2,
      blockers: 3,
      open_warnings: 1,
      base_current: false,
    }),
  ],
};

it("shows one cell per curriculum and term with credits, missing terms and pending work", () => {
  mount(<PlanMatrix summary={summary} />);
  expect(screen.getByText("CQ22CT v1")).toBeInTheDocument();
  expect(screen.getByText("CQ22CT-MMT v1")).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "Kỳ 3" })).toBeInTheDocument();
  // The published plan wins over a newer draft of the same term.
  expect(
    screen.getByRole("link", { name: "PLAN-2: Đã công bố" }),
  ).toHaveAttribute("href", "/ke-hoach-dang-ky/2/summary");
  expect(screen.queryByRole("link", { name: /PLAN-3/ })).toBeNull();
  expect(screen.getByText("2 cần đối chiếu")).toBeInTheDocument();
  expect(screen.getByText("CTĐT cũ")).toBeInTheDocument();
  // HK2 of the common part lies between planned terms; HK3 of MMT is not planned yet.
  expect(screen.getAllByText("Chưa có")).toHaveLength(1);
  expect(screen.getByText("Thiếu kỳ 2")).toBeInTheDocument();
  expect(screen.getByText("Chưa lập")).toBeInTheDocument();
  expect(screen.getByText("Đã lập đến kỳ 2/3")).toBeInTheDocument();
});

it("summarizes plan progress and lists the work left, worst first", () => {
  mount(<PlanDashboard summary={summary} />);
  expect(screen.getByText("Nháp 3 · Chờ duyệt 0 · Đã duyệt 0 · Công bố 2")).toBeInTheDocument();
  expect(screen.getByText("Trong 2 kế hoạch")).toBeInTheDocument();
  expect(screen.getByText("Trên 1/2 CTĐT · đã lập đủ toàn khóa 0")).toBeInTheDocument();
  expect(screen.getByText("CTĐT cũ 1 · Lệch văn bản 0 · Cảnh báo mở 1")).toBeInTheDocument();
  expect(screen.getByText("Việc cần làm (2 kế hoạch)")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "PLAN-4 v1" })).toHaveAttribute(
    "href",
    "/ke-hoach-dang-ky/4/reconcile",
  );
  expect(screen.getByText("1 lỗi dữ liệu")).toBeInTheDocument();
  expect(screen.getByText("Liên kết CTĐT không còn hiệu lực")).toBeInTheDocument();
  // Every chart has a table view.
  fireEvent.click(screen.getAllByText("Bảng")[0]);
  expect(screen.getByRole("columnheader", { name: "Kỳ trống" })).toBeInTheDocument();
});

it("previews a plan file and saves changed plans with the preview token", async () => {
  const common = { ...base, id: 43, code: "CQ22CT", specialization_id: null };
  const software = { ...base, id: 44, code: "CQ22CT-PM", specialization_id: 6 };
  const network = { ...base, id: 42, specialization_id: 5 };
  const plans = [
    {
      code: "K46-2024-2025-HK01-COMMON",
      name: "HK5",
      semester: 5,
      academic_year: "2024-2025",
      term_code: "HK01",
      plan_track: "COMMON",
      rows: 6,
      action: "CREATE",
      totals: { ...detail.totals, to_register: 16 },
      issues: [],
      can_import: true,
    },
  ];
  vi.mocked(previewPlanImport).mockResolvedValue({
    plans,
    skipped_rows: 7,
    preview_token: "batch",
    can_commit: true,
    confirmed: false,
  });
  vi.mocked(commitPlanImport).mockResolvedValue({
    plans,
    skipped_rows: 7,
    preview_token: "batch",
    can_commit: true,
    confirmed: true,
  });
  const onDone = vi.fn();
  mount(
    <PlanImportModal
      versions={[common, software, network] as Version[]}
      specializations={[
        { id: 5, code: "MMT" },
        { id: 6, code: "PM" },
      ]}
      onCancel={vi.fn()}
      onDone={onDone}
    />,
  );
  const file = new File(["{}"], "plan.json", { type: "application/json" });
  fireEvent.change(screen.getByLabelText("Tệp kế hoạch học kỳ"), {
    target: { files: [file] },
  });
  await screen.findByText("Đã bỏ qua 7 dòng ngoài phạm vi quản lý.");
  expect(previewPlanImport).toHaveBeenCalledWith({
    source_text: "{}",
    common_base_id: 43,
    software_base_id: 44,
    network_base_id: 42,
  });
  expect(screen.getByText("16 TC")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Lưu 1 kế hoạch nháp" }));
  await waitFor(() =>
    expect(commitPlanImport).toHaveBeenCalledWith(
      expect.objectContaining({
        preview_token: "batch",
        selected_codes: ["K46-2024-2025-HK01-COMMON"],
      }),
    ),
  );
  await waitFor(() => expect(onDone).toHaveBeenCalled());
});

it("saves only the selected plans of a file and lets a blocked plan be selected", async () => {
  const plan = (code: string, action: string) => ({
    code,
    name: code,
    semester: 6,
    academic_year: "2026-2027",
    term_code: "HK02",
    plan_track: "COMMON",
    rows: 3,
    action,
    totals: detail.totals,
    issues:
      action === "BLOCKED"
        ? [
            {
              key: "plan-base",
              severity: "BLOCKER",
              status: "OPEN",
              position: -1,
              message: "Chọn CTĐT áp dụng cho Phần mềm.",
            },
          ]
        : [],
    can_import: action !== "BLOCKED",
  });
  vi.mocked(previewPlanImport).mockResolvedValue({
    plans: [
      plan("K48-NEW", "CREATE"),
      plan("K48-SOFTWARE", "BLOCKED"),
      plan("K48-SAME", "UNCHANGED"),
    ],
    skipped_rows: 0,
    preview_token: "batch",
    can_commit: false,
    confirmed: false,
  });
  vi.mocked(commitPlanImport).mockRejectedValue(
    new Error("Không lưu được kế hoạch đã chọn; K48-SOFTWARE: Chọn CTĐT áp dụng cho Phần mềm."),
  );
  mount(
    <PlanImportModal
      versions={[{ ...base, id: 43, specialization_id: null }] as Version[]}
      onCancel={vi.fn()}
      onDone={vi.fn()}
    />,
  );
  fireEvent.change(screen.getByLabelText("Tệp kế hoạch học kỳ"), {
    target: { files: [new File(["{}"], "plan.json")] },
  });
  await screen.findByRole("button", { name: "Lưu 1 kế hoạch nháp" });
  const box = (code: string) =>
    window.document.querySelector<HTMLInputElement>(`input[name="${code}"]`)!;
  expect(box("K48-NEW").checked).toBe(true);
  expect(box("K48-SAME").disabled).toBe(true);
  expect(box("K48-SOFTWARE").checked).toBe(false);
  fireEvent.click(box("K48-SOFTWARE"));
  fireEvent.click(screen.getByRole("button", { name: "Lưu 2 kế hoạch nháp" }));
  await waitFor(() =>
    expect(commitPlanImport).toHaveBeenCalledWith(
      expect.objectContaining({ selected_codes: ["K48-NEW", "K48-SOFTWARE"] }),
    ),
  );
  expect(
    await screen.findByText(/K48-SOFTWARE: Chọn CTĐT áp dụng cho Phần mềm/),
  ).toBeInTheDocument();
});

const termPlan = (
  id: number,
  semester: number,
  term: number,
  extra: Partial<Version>,
  documentExtra: Partial<Document> = {},
) =>
  ({
    ...version,
    id,
    code: `PLAN-${id}`,
    version: 1,
    status: "PUBLISHED",
    academic_term_id: term,
    document: {
      ...document,
      semester,
      term_code: `HK0${term}`,
      academic_year: "2022-2023",
      ...documentExtra,
    },
    ...extra,
  }) as Version;
const commonCurriculum = {
  ...base,
  id: 43,
  code: "CQ22CT",
  specialization_id: null,
} as Version;
const softwareCurriculum = {
  ...base,
  id: 50,
  code: "CQ22CT-PM",
  version: 4,
  specialization_id: 6,
  base_id: 43,
} as Version;
const termPlanVersions = [
  commonCurriculum,
  softwareCurriculum,
  { ...softwareCurriculum, id: 44, version: 1, status: "ARCHIVED" } as Version,
  termPlan(60, 1, 1, { specialization_id: null, base_id: 43 }),
  termPlan(63, 2, 2, { specialization_id: null, base_id: 43 }),
  termPlan(61, 1, 1, { specialization_id: 6, base_id: 50 }, {
    cloned_from: { id: 60, code: "PLAN-60", version: 1, revision: 4 },
  }),
  termPlan(62, 6, 6, { specialization_id: 6, base_id: 44 }),
];

it("lists the curriculum's own term plans with missing terms, sources and stale links", () => {
  mount(
    <AppliedTermPlans
      curriculum={softwareCurriculum}
      versions={termPlanVersions}
      canWrite
    />,
  );
  expect(screen.getByRole("link", { name: "PLAN-61 v1" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "PLAN-62 v1" })).toBeInTheDocument();
  // Common plans belong to the common curriculum only.
  expect(screen.queryByRole("link", { name: "PLAN-60 v1" })).toBeNull();
  expect(screen.getAllByText("Chưa có kế hoạch")).toHaveLength(7);
  expect(screen.getByText("Chép từ PLAN-60 v1")).toBeInTheDocument();
  expect(screen.getAllByText("Khác phiên bản đang xem")).toHaveLength(1);
});

it("copies the missing terms from the inherited common part and saves after a preview", async () => {
  const copied = {
    plans: [
      {
        code: "DHCQ2022-2022-2023-HK02-SOFTWARE",
        name: "HK2",
        semester: 2,
        academic_year: "2022-2023",
        term_code: "HK02",
        plan_track: "SOFTWARE",
        rows: 1,
        action: "CREATE",
        totals: detail.totals,
        issues: [],
        can_import: true,
        selected: true,
      },
    ],
    skipped_rows: 0,
    preview_token: "clone",
    can_commit: true,
    confirmed: false,
  };
  vi.mocked(previewPlanClone).mockResolvedValue(copied);
  vi.mocked(commitPlanClone).mockResolvedValue({ ...copied, confirmed: true });
  mount(
    <AppliedTermPlans
      curriculum={softwareCurriculum}
      versions={termPlanVersions}
      canWrite
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Chép kế hoạch từ CTĐT khác" }),
  );
  const box = (code: string) =>
    window.document.querySelector<HTMLInputElement>(`input[name="${code}"]`)!;
  // HK1 already has a plan in this curriculum; only HK2 is copied by default.
  expect(box("PLAN-60").disabled).toBe(true);
  expect(box("PLAN-63").checked).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Xem trước" }));
  await waitFor(() =>
    expect(previewPlanClone).toHaveBeenCalledWith({
      target_id: 50,
      source_ids: [63],
    }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Lưu 1 kế hoạch nháp" }),
  );
  await waitFor(() =>
    expect(commitPlanClone).toHaveBeenCalledWith(
      expect.objectContaining({
        target_id: 50,
        source_ids: [63],
        preview_token: "clone",
      }),
    ),
  );
});

it("only copies plans into a published curriculum", () => {
  mount(
    <AppliedTermPlans
      curriculum={{ ...softwareCurriculum, status: "DRAFT" }}
      versions={termPlanVersions}
      canWrite
    />,
  );
  expect(
    screen.queryByRole("button", { name: "Chép kế hoạch từ CTĐT khác" }),
  ).toBeNull();
  expect(
    screen.getByText("Chỉ chép kế hoạch vào CTĐT đã công bố."),
  ).toBeInTheDocument();
});

it("gives every workflow status its own badge color", () => {
  const classes = Object.keys(statusLabels).map((status) => {
    const { container } = render(<StatusTag status={status} />);
    expect(container).toHaveTextContent(statusLabels[status]);
    return container.querySelector(".ant-tag")?.className;
  });
  expect(new Set(classes).size).toBe(classes.length);
});

// A published plan has been submitted already: nothing about it is waiting to be.
it("shows what blocks submission only while the plan is not published", () => {
  mount(<PlanTermOverview detail={{ ...detail, document: term, version: { ...detail.version, status: "PUBLISHED" } }} versions={[base as Version]} onOpenTab={vi.fn()} />);
  expect(screen.queryByText("Sẵn sàng trình duyệt")).not.toBeInTheDocument();
});
