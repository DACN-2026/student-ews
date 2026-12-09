import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DebouncedInput } from "./DebouncedInput";

// Stands in for a filter kept in the URL: the committed value arrives one render late.
function Harness({ onCommit }: { onCommit: (value: string) => void }) {
  const [committed, setCommitted] = useState("");
  return (
    <DebouncedInput
      aria-label="Tìm"
      value={committed}
      onValueChange={(value) => { onCommit(value); setCommitted(value); }}
    />
  );
}

describe("DebouncedInput", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const box = () => screen.getByLabelText("Tìm") as HTMLInputElement;
  const type = (value: string) => fireEvent.change(box(), { target: { value } });

  it("keeps what was typed when a keyboard deletes and retypes a letter (Unikey/EVKey Telex)", () => {
    render(<Harness onCommit={() => undefined} />);
    type("vie");
    type("vi"); // the key program deletes "e" ...
    type("viê"); // ... and sends "ê"
    type("viêt");
    expect(box().value).toBe("viêt");
  });

  it("commits the text once, after the user pauses", () => {
    const onCommit = vi.fn();
    render(<Harness onCommit={onCommit} />);
    type("v");
    type("vi");
    type("việt");
    expect(onCommit).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(300); });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith("việt");
  });

  it("follows a change made outside the box when it is not focused", () => {
    const { rerender } = render(<DebouncedInput aria-label="Tìm" value="abc" onValueChange={() => undefined} />);
    rerender(<DebouncedInput aria-label="Tìm" value="" onValueChange={() => undefined} />);
    expect(box().value).toBe("");
  });
});
