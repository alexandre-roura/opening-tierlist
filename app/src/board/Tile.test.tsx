import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import { Tile } from "./Tile";

const placement: Placement = {
  themeId: "x0",
  tier: "A",
  order: "a0",
  snapshot: { song: "Song x0", anime: "Anime x0", thumb: "/t/x0.jpg" },
};
const theme: Theme = {
  id: "x0",
  kind: "OP",
  anime: { title: "Anime x0", anilistId: 1, franchise: "f", cover: "c" },
  song: { title: "Song x0", artists: [] },
  sequence: 1,
  year: 2000,
  video: { url: "v" },
  highlight: { start: 0, source: "default" },
  thumb: "/c/x0.jpg",
  popularity: { anilist: 0, score: 0 },
  wave: 1,
};

const tileOf = (container: HTMLElement) => container.querySelector("[data-theme-id]") as HTMLElement;

describe("Tile", () => {
  it("a click on a tile still in the catalogue asks to replay it", () => {
    const onReplay = vi.fn();
    const { container } = render(<Tile placement={placement} theme={theme} draggable onReplay={onReplay} />);
    expect(tileOf(container)).toHaveAttribute("data-replayable");
    expect(tileOf(container)).toHaveAttribute("aria-keyshortcuts", "R");
    fireEvent.click(tileOf(container));
    expect(onReplay).toHaveBeenCalledWith("x0");
  });

  it("removed-from-catalog tile is not replayable", () => {
    const onReplay = vi.fn();
    const { container } = render(<Tile placement={placement} draggable onReplay={onReplay} />);
    fireEvent.click(tileOf(container));
    expect(onReplay).not.toHaveBeenCalled();
    expect(tileOf(container)).not.toHaveAttribute("data-replayable");
    expect(tileOf(container)).not.toHaveAttribute("aria-keyshortcuts");
  });

  it("a tile marked « à revoir » says so", () => {
    const { container } = render(<Tile placement={placement} theme={theme} flagged />);
    expect(tileOf(container)).toHaveAttribute("data-flagged");
    expect(tileOf(container)).toHaveAccessibleName("Song x0 — Anime x0 (à revoir)");
  });

  it("the replayed tile is marked (ink ring)", () => {
    const { container, rerender } = render(<Tile placement={placement} theme={theme} />);
    expect(tileOf(container)).not.toHaveAttribute("data-replaying");
    rerender(<Tile placement={placement} theme={theme} replaying />);
    expect(tileOf(container)).toHaveAttribute("data-replaying");
  });
});
