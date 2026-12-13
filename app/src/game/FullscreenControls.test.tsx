import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import { FullscreenControls, IDLE_MS } from "./FullscreenControls";

const theme = {
  id: "t1",
  anime: { title: "Sousou no Frieren", titleFr: "Frieren" },
  song: { title: "Yuusha" },
} as Theme;

function setup() {
  const fns = {
    onToggle: vi.fn(),
    onRank: vi.fn(),
    onVolume: vi.fn(),
    onMode: vi.fn(),
    onSkip: vi.fn(),
    onExit: vi.fn(),
  };
  const outer = vi.fn();
  const r = render(
    // biome-ignore lint/a11y/useKeyWithClickEvents: test wrapper
    // biome-ignore lint/a11y/noStaticElementInteractions: test wrapper
    <div onClick={outer}>
      <FullscreenControls
        theme={theme}
        playing={false}
        mode="clip"
        range={[0, 90]}
        time={10}
        volume={1}
        onSeek={() => {}}
        tiers={[
          { id: "S", label: "S", color: "red", order: "a" },
          { id: "A", label: "A", color: "orange", order: "b" },
        ]}
        {...fns}
      />
    </div>,
  );
  return { ...fns, outer, r };
}

afterEach(() => vi.useRealTimers());

describe("FullscreenControls", () => {
  it("shows the title and ranks without leaving fullscreen", () => {
    const { onRank, outer } = setup();
    expect(screen.getByText("Yuusha")).toBeTruthy();
    expect(screen.getByText("Frieren")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Classer en A" }));
    expect(onRank).toHaveBeenCalledWith("A");
    expect(outer).not.toHaveBeenCalled();
  });

  it("drives playback, version and volume", () => {
    const { onToggle, onMode, onVolume, onExit } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Lecture" }));
    expect(onToggle).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Complet" }));
    expect(onMode).toHaveBeenCalledWith("full");
    fireEvent.change(screen.getByRole("slider", { name: "Volume" }), { target: { value: "0.4" } });
    expect(onVolume).toHaveBeenCalledWith(0.4);
    fireEvent.click(screen.getByRole("button", { name: "Quitter le plein écran" }));
    expect(onExit).toHaveBeenCalled();
  });

  it("fades out when idle and comes back on a move", () => {
    vi.useFakeTimers();
    const { r } = setup();
    const overlay = r.container.firstElementChild?.firstElementChild as HTMLElement;
    expect(overlay.dataset.idle).toBeUndefined();
    act(() => vi.advanceTimersByTime(IDLE_MS + 10));
    expect(overlay.dataset.idle).toBe("true");
    act(() => {
      window.dispatchEvent(new Event("pointermove"));
    });
    expect(overlay.dataset.idle).toBeUndefined();
  });
});
