import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import AppliedDashboard from "./AppliedDashboard";
import { getCoverage, type Coverage } from "./api";
vi.mock("./api", () => ({ getCoverage: vi.fn() }));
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
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const coverage: Coverage = {
  status: "OK",
  framework: {
    id: 1,
    code: "CDIO",
    name: "Khung CDIO",
    version: 1,
    graduation_credits: 150,
  },
  track: "NETWORK",
  base: {
    id: 2,
    code: "CQ22CT",
    version: 1,
    status: "DRAFT",
    revision: 5,
    cloned_revision: 4,
    replacement_semesters: [5, 6, 7, 8, 9],
  },
  origins: { INHERITED: 1, REPLACED: 1 },
  reconciliation: {
    total: 2,
    approved: 1,
    stale: 0,
    proposed: 1,
    rejected: 0,
    unreviewed: 0,
    quick_candidates: 1,
    by_type: { SAME: 1 },
    by_semester: [
      {
        semester: 5,
        approved: 1,
        stale: 0,
        proposed: 1,
        rejected: 0,
        unreviewed: 0,
      },
    ],
    differences: [
      {
        position: 0,
        course_code: "QP2103D",
        course_name: "GDQP 3",
        credits: 2,
        framework_course_code: "QP2103",
        framework_course_name: "GDQP 3",
        framework_credits: 1.5,
        code_differs: false,
        name_differs: false,
        credits_differ: true,
      },
    ],
  },
  summary: {
    required_courses: 3,
    required_covered: 2,
    required_credits: 8,
    required_covered_credits: 5,
    non_accumulating_courses: 1,
    non_accumulating_covered: 1,
    selections: 1,
    selections_met: 0,
    target_credits: 11,
    covered_credits: 5,
    potential_credits: 8,
  },
  blocks: [
    {
      code: "B",
      name: "Chuyên nghiệp",
      is_non_accumulating: false,
      is_out_of_scope: false,
      target_credits: 11,
      covered_credits: 5,
      potential_credits: 8,
      required_courses: 3,
      required_covered: 2,
    },
    {
      code: "B2",
      parent: "B",
      name: "Chuyên ngành",
      is_non_accumulating: false,
      is_out_of_scope: false,
      target_credits: 11,
      covered_credits: 5,
      potential_credits: 8,
      required_courses: 3,
      required_covered: 2,
    },
  ],
  selections: [
    {
      code: "B2-NETWORK",
      block_code: "B2",
      track: "NETWORK",
      minimum_credits: 3,
      covered_credits: 0,
      potential_credits: 3,
      eligible_courses: 2,
      courses: [],
    },
  ],
  missing: [
    {
      course_code: "20CT3222",
      course_name: "Mạng nâng cao",
      credits: 3,
      block_code: "B2",
      requirement: "ELECTIVE",
      selection_code: "B2-NETWORK",
      is_proposed: true,
    },
    {
      course_code: "20CT3101",
      course_name: "Bắt buộc còn thiếu",
      credits: 3,
      block_code: "B2",
      requirement: "REQUIRED",
      is_proposed: false,
    },
  ],
  outside: [],
};
function mount(onOpenItems = vi.fn()) {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter>
        <AppliedDashboard
          versionId={4}
          revision={1}
          onOpenItems={onOpenItems}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return onOpenItems;
}
describe("Applied curriculum dashboard", () => {
  it("shows framework coverage, block and elective progress for the composed scope", async () => {
    vi.mocked(getCoverage).mockResolvedValue(coverage);
    const open = mount();
    expect(await screen.findByText("Tỷ lệ bao phủ tín chỉ")).toBeInTheDocument();
    expect(vi.mocked(getCoverage)).toHaveBeenCalledWith(4);
    expect(screen.getByText(/5 \/ 11 TC tích lũy/)).toHaveTextContent(
      "72,7% nếu duyệt đề xuất",
    );
    expect(screen.getByText(/chung \+ nhánh Mạng máy tính/)).toBeInTheDocument();
    // A clone is read alone; its common part is only a reference (SPEC 18).
    expect(screen.getByText("Chép từ phần chung")).toBeInTheDocument();
    expect(screen.getByText(/kỳ chuyên ngành HK5, HK6, HK7, HK8, HK9/)).toBeInTheDocument();
    expect(screen.getByText(/Kế thừa 1 · Chuyên ngành 1 dòng/)).toBeInTheDocument();
    expect(screen.getByText(/đã thay đổi sau khi chép/)).toBeInTheDocument();
    // The block tree opens expanded, so the child block is visible.
    expect(
      screen.getByText(
        (_, el) =>
          el?.tagName === "SPAN" && el.textContent === "B2 — Chuyên ngành",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("B2-NETWORK")).toBeInTheDocument();
    expect(screen.getByText("Khác tín chỉ")).toBeInTheDocument();
    expect(screen.getByText(/1 dòng trùng mã có thể duyệt nhanh/)).toBeInTheDocument();

    const missing = screen
      .getByText("Học phần khung chưa bao phủ (2)")
      .closest(".ant-card") as HTMLElement;
    expect(within(missing).getByText("Có đề xuất chờ duyệt")).toBeInTheDocument();
    fireEvent.click(
      within(missing).getByText("Bắt buộc", {
        selector: ".ant-segmented-item-label",
      }),
    );
    expect(within(missing).queryByText("Mạng nâng cao")).not.toBeInTheDocument();
    expect(within(missing).getByText("Bắt buộc còn thiếu")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Bảng"));
    expect(screen.getByText("HK5")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mở danh sách để đối soát" }));
    expect(open).toHaveBeenCalled();
  });
  it("keeps the reconciliation figures when no framework is linked", async () => {
    vi.mocked(getCoverage).mockResolvedValue({
      ...coverage,
      status: "NO_FRAMEWORK",
      framework: null,
    });
    mount();
    expect(
      await screen.findByText(/Chưa chọn khung tham chiếu/),
    ).toBeInTheDocument();
    expect(screen.queryByText("Tỷ lệ bao phủ tín chỉ")).not.toBeInTheDocument();
    expect(screen.getByText("Đối soát học phần của phần đang xem")).toBeInTheDocument();
  });
  it("reports an API failure", async () => {
    vi.mocked(getCoverage).mockRejectedValue(new Error("Dịch vụ chưa sẵn sàng"));
    mount();
    expect(await screen.findByText("Dịch vụ chưa sẵn sàng")).toBeInTheDocument();
  });
});
