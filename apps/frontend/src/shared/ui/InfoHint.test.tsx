import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import InfoHint from "./InfoHint";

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

const open = () => fireEvent.focus(screen.getByRole("button", { name: "Giải thích" }));

it("lists several points one under another", async () => {
  render(<InfoHint text={["Ý thứ nhất.", "Ý thứ hai."]} />);
  open();
  const points = await screen.findAllByRole("listitem");
  expect(points.map((point) => point.textContent)).toEqual(["Ý thứ nhất.", "Ý thứ hai."]);
});

it("keeps a single point as a plain sentence", async () => {
  render(<InfoHint text="Một ý." />);
  open();
  expect(await screen.findByText("Một ý.")).toBeInTheDocument();
  expect(screen.queryByRole("list")).not.toBeInTheDocument();
});
