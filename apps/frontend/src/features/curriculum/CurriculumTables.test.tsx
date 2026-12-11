import { render, screen } from "@testing-library/react";
import { Table } from "antd";
import { beforeEach, expect, it, vi } from "vitest";
import { itemColumns } from "./CurriculumTables";
import type { Item } from "./api";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addListener() {}, removeListener() {} }));
});

it("names the specialization of a course instead of its code", () => {
  const item = { position: 0, course_code: "20CT4101", course_name: "Kiểm thử", credits: 3, semester: 6, requirement: "REQUIRED", block_code: "B2", track: "SOFTWARE_ENGINEERING", origin: "DIRECT", is_non_accumulating: false } as Item;
  render(<Table<Item> rowKey="position" columns={itemColumns} dataSource={[item]} pagination={false} />);
  expect(screen.getByRole("cell", { name: "Kỹ thuật phần mềm" })).toBeInTheDocument();
  expect(screen.queryByText("SOFTWARE_ENGINEERING")).not.toBeInTheDocument();
});
