import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { type ShortcutHandlers, useShortcuts } from "./useShortcuts";

function handlers(): ShortcutHandlers {
  return { onRank: vi.fn(), onToggle: vi.fn(), onMode: vi.fn(), onSkip: vi.fn(), onUndo: vi.fn() };
}

function Harness({ h }: { h: ShortcutHandlers }) {
  useShortcuts(h);
  return (
    <div>
      <div role="slider" aria-valuenow={0} tabIndex={0} data-testid="slider" />
      <input data-testid="input" />
      {/* biome-ignore lint/a11y/useSemanticElements: mimics the dnd-kit card wrapper (role group) */}
      <div role="group" aria-roledescription="draggable" data-testid="drag" />
    </div>
  );
}

describe("shortcuts", () => {
  it('"3" ranks in B', () => {
    const h = handlers();
    render(<Harness h={h} />);
    fireEvent.keyDown(window, { key: "3" });
    expect(h.onRank).toHaveBeenCalledWith("B");
  });

  it("letters rank, F toggles mode, Space toggles play, ArrowRight skips", () => {
    const h = handlers();
    render(<Harness h={h} />);
    fireEvent.keyDown(window, { key: "s" });
    expect(h.onRank).toHaveBeenLastCalledWith("S");
    fireEvent.keyDown(window, { key: "f" });
    expect(h.onMode).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: " " });
    expect(h.onToggle).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(h.onSkip).toHaveBeenCalledTimes(1);
  });

  it("Ctrl+Z undoes", () => {
    const h = handlers();
    render(<Harness h={h} />);
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    fireEvent.keyDown(window, { key: "z", metaKey: true });
    expect(h.onUndo).toHaveBeenCalledTimes(2);
    expect(h.onRank).not.toHaveBeenCalled();
  });

  it("ignored on slider", () => {
    const h = handlers();
    const { getByTestId } = render(<Harness h={h} />);
    const slider = getByTestId("slider");
    fireEvent.keyDown(slider, { key: "1" });
    fireEvent.keyDown(slider, { key: "z", ctrlKey: true });
    fireEvent.keyDown(getByTestId("input"), { key: "1" });
    expect(h.onRank).not.toHaveBeenCalled();
    expect(h.onUndo).not.toHaveBeenCalled();
  });

  it("does not steal Space or arrows from a focused draggable", () => {
    const h = handlers();
    const { getByTestId } = render(<Harness h={h} />);
    fireEvent.keyDown(getByTestId("drag"), { key: " " });
    fireEvent.keyDown(getByTestId("drag"), { key: "ArrowRight" });
    expect(h.onToggle).not.toHaveBeenCalled();
    expect(h.onSkip).not.toHaveBeenCalled();
  });

  it("ignores modified letters (Ctrl+S, Cmd+A)", () => {
    const h = handlers();
    render(<Harness h={h} />);
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    fireEvent.keyDown(window, { key: "a", metaKey: true });
    expect(h.onRank).not.toHaveBeenCalled();
  });

  it("stops listening on unmount", () => {
    const h = handlers();
    const { unmount } = render(<Harness h={h} />);
    unmount();
    fireEvent.keyDown(window, { key: "1" });
    expect(h.onRank).not.toHaveBeenCalled();
  });
});
