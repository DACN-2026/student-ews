import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import InfoHint from "./InfoHint";

// The pointer is already over the icon when it is clicked, so a click must not toggle the text away.
it("keeps the explanation open when the hovered icon is clicked", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  render(<InfoHint text="Số liệu theo dữ liệu của trường." />);
  const icon = screen.getByRole("button", { name: "Giải thích" });
  fireEvent.pointerEnter(icon);
  expect(await screen.findByText("Số liệu theo dữ liệu của trường.")).toBeInTheDocument();
  fireEvent.click(icon);
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect(icon).toHaveClass("ant-tooltip-open");
});
