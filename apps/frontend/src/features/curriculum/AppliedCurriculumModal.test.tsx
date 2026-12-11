import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AppliedCurriculumModal from "./AppliedCurriculumModal";
import { previewImport, type Document, type Version } from "./api";

vi.mock("./api", () => ({ previewImport: vi.fn() }));
const document: Document = {
  schema_version: "curriculum.v1",
  kind: "APPLIED",
  code: "CQ22CT-PM",
  name: "Phần mềm",
  semester_count: 9,
  duration_years: 4.5,
  graduation_credits: 999,
  strategy: "SINGLE_SOURCE",
  replacement_semesters: [],
  framework_evidence: "",
  items: [
    {
      position: 0,
      course_code: "TEST",
      course_name: "Học phần thử",
      credits: 3,
      semester: 5,
      requirement: "REQUIRED",
      origin: "DIRECT",
      is_non_accumulating: false,
    },
  ],
  blocks: [],
  selection_groups: [],
  semester_summaries: [],
};
const framework = {
  id: 4,
  kind: "FRAMEWORK",
  name: "Khung CDIO",
  version: 1,
  status: "PUBLISHED",
  document: { ...document, kind: "FRAMEWORK", graduation_credits: 150 },
} as Version;
const initialVersion = {
  id: 8,
  major_id: 1,
  cohort_id: 2,
  specialization_id: null,
  framework_id: 4,
  revision: 3,
} as Version;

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
  vi.mocked(previewImport).mockReset();
});
afterEach(() => vi.unstubAllGlobals());
function mount(onSave = vi.fn()) {
  render(
    <AppliedCurriculumModal
      initialDocument={document}
      initialVersion={initialVersion}
      target={initialVersion}
      versions={[framework]}
      catalogs={{
        majors: [{ id: 1, code: "CNTT", name: "CNTT" }],
        cohorts: [{ id: 2, name: "K46" }],
        specializations: [],
      }}
      onCancel={vi.fn()}
      onSave={onSave}
    />,
  );
}

it("uses framework graduation credits and saves an independent part with one action", async () => {
  const onSave = vi.fn().mockResolvedValue(undefined);
  vi.mocked(previewImport).mockResolvedValue({
    document,
    issues: [],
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
    can_commit: true,
    preview_token: "token",
  });
  mount(onSave);
  expect(await screen.findByText("150 TC")).toBeInTheDocument();
  expect(screen.queryByLabelText("Tín chỉ tốt nghiệp")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Nhánh khung CDIO")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Thêm khối kiến thức" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Xem trước" }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Lưu bản nháp" }));
  await waitFor(() =>
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "APPLIED",
        part_only: true,
        framework_id: 4,
        major_id: 1,
        cohort_id: 2,
        target_id: 8,
        expected_revision: 3,
        preview_token: "token",
      }),
    ),
  );
  expect(vi.mocked(previewImport).mock.calls[0][0]).not.toHaveProperty(
    "base_id",
  );
});

it("shows row validation errors and does not commit invalid data", async () => {
  vi.mocked(previewImport).mockResolvedValue({
    document,
    issues: [
      {
        key: "row:0:invalid",
        message: "Tín chỉ không hợp lệ",
        position: 0,
        severity: "BLOCKER",
        status: "OPEN",
      },
    ],
    totals: {
      offered: 0,
      required: 0,
      elective_offered: 0,
      non_accumulating: 0,
      required_to_select: 0,
      to_register: 0,
      to_register_non_accumulating: 0,
      mandatory_elective: 0,
    },
    can_commit: false,
    preview_token: "invalid",
  });
  const onSave = vi.fn();
  mount(onSave);
  fireEvent.click(screen.getByRole("button", { name: "Lưu bản nháp" }));
  expect(await screen.findByText("Tín chỉ không hợp lệ")).toBeInTheDocument();
  expect(onSave).not.toHaveBeenCalled();
});

it("clones the published common part into a specialized curriculum and records it", async () => {
  const common = (id: number, status: string, version: number) =>
    ({
      id,
      kind: "APPLIED",
      code: "CQ23CT",
      name: "Phần chung",
      version,
      revision: 5,
      status,
      major_id: 1,
      cohort_id: 2,
      specialization_id: null,
      document,
    }) as Version;
  const cloned: Document = {
    ...document,
    strategy: "CLONE_REPLACE",
    replacement_semesters: [5],
    items: [
      { ...document.items[0], position: 0, course_code: "LC1101D", semester: 1, origin: "INHERITED" },
      { ...document.items[0], position: 1, origin: "REPLACED" },
    ],
  };
  const totals = {
    offered: 6,
    required: 6,
    elective_offered: 0,
    non_accumulating: 0,
    required_to_select: 0,
    to_register: 0,
    to_register_non_accumulating: 0,
    mandatory_elective: 0,
  };
  vi.mocked(previewImport).mockResolvedValue({
    document: cloned,
    issues: [],
    totals,
    can_commit: true,
    preview_token: "token",
  });
  const onSave = vi.fn().mockResolvedValue(undefined);
  render(
    <AppliedCurriculumModal
      initialDocument={document}
      initialVersion={initialVersion}
      target={initialVersion}
      versions={[framework, common(20, "DRAFT", 2), common(30, "PUBLISHED", 1)]}
      catalogs={{
        majors: [{ id: 1, code: "CNTT", name: "CNTT" }],
        cohorts: [{ id: 2, name: "K47" }],
        specializations: [{ id: 7, code: "MMT", name: "Mạng máy tính", major_id: 1 }],
      }}
      onCancel={vi.fn()}
      onSave={onSave}
    />,
  );
  fireEvent.mouseDown(screen.getByLabelText("Chuyên ngành (nếu có)"));
  fireEvent.click(await screen.findByTitle("MMT — Mạng máy tính"));
  // The published common part is the default, ahead of a newer draft.
  await waitFor(() =>
    expect(vi.mocked(previewImport)).toHaveBeenCalledWith(
      expect.objectContaining({
        clone: true,
        base_id: 30,
        specialization_id: 7,
        source: expect.objectContaining({ strategy: "CLONE_REPLACE" }),
      }),
    ),
  );
  expect(
    await screen.findByText("Đã chép 1 học phần từ CQ23CT v1, trừ các kỳ chuyên ngành 5."),
  ).toBeInTheDocument();
  expect(screen.getByText("Từ phần chung")).toBeInTheDocument();
  expect(screen.getByText("Chuyên ngành")).toBeInTheDocument();
  const save = screen.getByRole("button", { name: /Lưu bản nháp/ });
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(save);
  await waitFor(() =>
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ base_id: 30, specialization_id: 7, preview_token: "token" }),
    ),
  );
  expect(onSave.mock.calls[0][0]).not.toHaveProperty("clone");
});
