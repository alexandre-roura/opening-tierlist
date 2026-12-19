import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import { FullscreenControls } from "./FullscreenControls";

const theme = {
  id: "t1",
  anime: { title: "Sousou no Frieren", titleFr: "Frieren" },
  song: { title: "Yuusha" },
} as Theme;

function setup(state: { idle?: boolean; waking?: boolean } = {}) {
  const fns = {
    onToggle: vi.fn(),
    onRank: vi.fn(),
    onVolume: vi.fn(),
    onMode: vi.fn(),
    onSkip: vi.fn(),
    onExit: vi.fn(),
    onRate: vi.fn(),
  };
  const outer = vi.fn();
  const r = render(
    // biome-ignore lint/a11y/useKeyWithClickEvents: test wrapper
    // biome-ignore lint/a11y/noStaticElementInteractions: test wrapper
    <div onClick={outer}>
      <FullscreenControls
        theme={theme}
        idle={state.idle ?? false}
        waking={state.waking}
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

  it("« Noter » opens the notes", () => {
    const { onRate, outer } = setup();
    const rate = screen.getByRole("button", { name: "Noter" });
    expect(rate).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(rate);
    expect(onRate).toHaveBeenCalledOnce();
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

  it("marks the overlay asleep or waking", () => {
    const awake = setup().r;
    const overlay = (r: typeof awake) => r.container.firstElementChild?.firstElementChild as HTMLElement;
    expect(overlay(awake).dataset.idle).toBeUndefined();
    awake.unmount();
    expect(overlay(setup({ idle: true }).r).dataset.idle).toBe("true");
  });

  it("marks the bars as controls (a touch there is not a tap on the screen)", () => {
    const { r } = setup({ waking: true });
    const overlay = r.container.firstElementChild?.firstElementChild as HTMLElement;
    expect(overlay.dataset.waking).toBe("true");
    expect(overlay.querySelectorAll("[data-controls]")).toHaveLength(2);
  });
});
