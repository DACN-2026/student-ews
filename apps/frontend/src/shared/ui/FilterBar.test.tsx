import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { FilterBar } from "./FilterBar";

it("offers to clear only while something is filtered, and says how many are left", () => {
  const onClear = vi.fn();
  const view = render(<FilterBar><input aria-label="Lớp" /></FilterBar>);
  expect(screen.getByLabelText("Lớp")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Xóa lọc" })).not.toBeInTheDocument();
  expect(screen.queryByText(/kết quả/)).not.toBeInTheDocument();

  view.rerender(<FilterBar onClear={onClear} total={0}><input aria-label="Lớp" /></FilterBar>);
  fireEvent.click(screen.getByRole("button", { name: "Xóa lọc" }));
  expect(onClear).toHaveBeenCalledOnce();
  expect(screen.getByText("0 kết quả")).toBeInTheDocument();
});
