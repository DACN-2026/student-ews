import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import QuickMapping, { quickCandidates } from "./QuickMapping";
import type { Detail } from "./api";

const detail = {
  document: {
    framework_track: "PM",
    items: [
      {
        position: 0,
        course_code: "TC1002",
        course_name: "Cầu lông",
        credits: 2,
      },
      { position: 1, course_code: "B", course_name: "B", credits: 3 },
      { position: 2, course_code: "C", course_name: "C", credits: 3 },
      { position: 3, course_code: "D", course_name: "D", credits: 3 },
    ],
  },
  mappings: [
    { item_index: 2, status: "CONFIRMED_EQUIVALENT" },
    { item_index: 3, status: "REJECTED" },
  ],
} as Detail;
const targetRows = [
  {
    id: 10,
    course_code: "TC1002",
    course_name: "Thể chất 2",
    credits: 2,
    track: null,
  },
  { id: 11, course_code: "B", course_name: "B", credits: 3, track: "PM" },
  { id: 12, course_code: "B", course_name: "B", credits: 3, track: null },
  { id: 13, course_code: "C", course_name: "C", credits: 3, track: null },
  { id: 14, course_code: "D", course_name: "D", credits: 3, track: null },
  {
    id: 15,
    course_code: "OTHER",
    course_name: "Thể chất 2",
    credits: 2,
    track: "DS",
  },
];

const targets = targetRows.map((row, position) => ({ ...row, position }));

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
afterEach(() => vi.unstubAllGlobals());

it("excludes ambiguous codes and completed or rejected decisions", () => {
  expect(
    quickCandidates(detail, targets).map((row) => [
      row.item.position,
      row.target.id,
    ]),
  ).toEqual([[0, 10]]);
});

it("previews differences and confirms the selected type with optional evidence", async () => {
  const onConfirm = vi.fn().mockResolvedValue(undefined);
  render(
    <QuickMapping
      detail={detail}
      targets={targets}
      loading={false}
      onConfirm={onConfirm}
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Duyệt nhanh trùng mã (1)" }),
  );
  const modal = await screen.findByRole("dialog");
  expect(within(modal).getByText("Cầu lông — 2 TC")).toBeInTheDocument();
  expect(within(modal).getByText("Thể chất 2 — 2 TC")).toBeInTheDocument();
  expect(within(modal).getByText("Khác tên hoặc tín chỉ")).toBeInTheDocument();
  fireEvent.change(within(modal).getByLabelText("Căn cứ duyệt"), {
    target: { value: "Quyết định công nhận" },
  });
  fireEvent.mouseDown(within(modal).getByRole("combobox"));
  fireEvent.click(await screen.findByText("Tương đương"));
  // An addition has no framework course to match by code.
  expect(screen.queryByText("Bổ sung")).not.toBeInTheDocument();
  fireEvent.click(
    within(modal).getByRole("button", { name: "Duyệt 1 học phần" }),
  );
  await waitFor(() =>
    expect(onConfirm).toHaveBeenCalledWith({
      action: "mapping_quick",
      item_indexes: [0],
      mapping_type: "EQUIVALENT",
      evidence: "Quyết định công nhận",
    }),
  );
});

it("confirms without evidence", async () => {
  const onConfirm = vi.fn().mockResolvedValue(undefined);
  render(
    <QuickMapping
      detail={detail}
      targets={targets}
      loading={false}
      onConfirm={onConfirm}
    />,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Duyệt nhanh trùng mã (1)" }),
  );
  const modal = await screen.findByRole("dialog");
  fireEvent.click(
    within(modal).getByRole("button", { name: "Duyệt 1 học phần" }),
  );
  await waitFor(() =>
    expect(onConfirm).toHaveBeenCalledWith({
      action: "mapping_quick",
      item_indexes: [0],
      mapping_type: "SAME",
    }),
  );
});

it("treats codes that differ only by the D suffix as the same course", () => {
  const variant = {
    document: {
      items: [
        { position: 0, course_code: "20CT3101D", course_name: "A", credits: 3 },
        { position: 1, course_code: "ABCD", course_name: "B", credits: 3 },
      ],
    },
    mappings: [],
  } as unknown as Detail;
  const rows = [
    {
      id: 1,
      course_code: "20CT3101",
      course_name: "A",
      credits: 3,
      track: null,
    },
    { id: 2, course_code: "ABC", course_name: "B", credits: 3, track: null },
  ] as unknown as Parameters<typeof quickCandidates>[1];
  const candidates = quickCandidates(variant, rows);
  expect(candidates).toHaveLength(1);
  expect(candidates[0].target.id).toBe(1);
});
