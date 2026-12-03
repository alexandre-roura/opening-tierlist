import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import type { Tier } from "../domain/tiers";
import { useUi } from "../state/ui";
import { DndBoard, DROP_MS } from "./DndBoard";

const cmd = vi.hoisted(() => ({
  rankCurrent: vi.fn(() => Promise.resolve()),
  moveTile: vi.fn(() => Promise.resolve()),
}));
vi.mock("./commands", () => cmd);

const theme = (id: string): Theme => ({
  id,
  kind: "OP",
  anime: { title: `Anime ${id}`, anilistId: 1, franchise: id, cover: "c" },
  song: { title: `Song ${id}`, artists: [] },
  sequence: 1,
  year: 2000,
  video: { url: "/v.webm", duration: 90 },
  highlight: { start: 0, source: "default" },
  thumb: `/t/${id}.jpg`,
  popularity: { anilist: 1, score: 1 },
  wave: 1,
});
const place = (id: string, tier: Tier, order: string): Placement => ({
  themeId: id,
  tier,
  order,
  snapshot: { song: `Song ${id}`, anime: `Anime ${id}`, thumb: `/t/${id}.jpg` },
});

const TILE = 82.5;
// Layout: tier rows stacked 100px apart from y=400; tiles zone starts at x=100 and is 550px wide.
const rowTop = (tier: string) => 400 + "SABCD".indexOf(tier) * 100;
function fakeLayout() {
  return vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const row = this.closest("[data-tier]");
    if (!row) return new DOMRect(0, 0, 0, 0);
    const top = rowTop(row.getAttribute("data-tier") as string);
    if (this.hasAttribute("data-tier")) return new DOMRect(0, top, 650, 100);
    if (this.hasAttribute("data-tiles")) return new DOMRect(100, top, 550, 100);
    return new DOMRect(100, top, TILE, TILE);
  });
}

const current = theme("cur");
const ps = [place("a", "B", "a0"), place("b", "B", "a1"), place("c", "B", "a2")];
const byId = new Map(["cur", "a", "b", "c"].map((i) => [i, theme(i)]));

function setup() {
  return render(<DndBoard current={current} placements={ps} byId={byId} onSkip={() => {}} />);
}

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  useUi.setState({ drag: null, freshId: null, toast: null });
  cmd.rankCurrent.mockClear();
  cmd.moveTile.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("DndBoard", () => {
  it("tier letter click ranks the current opening at the end", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Classer en A" }));
    expect(cmd.rankCurrent).toHaveBeenCalledWith("A");
  });

  it("drag the card onto row B between tiles: hole, dimmed card, then rank at that index", async () => {
    vi.useFakeTimers();
    fakeLayout();
    const { container } = setup();
    const card = container.querySelector("[data-drag-handle]") as HTMLElement;
    fireEvent.mouseDown(card, { button: 0, clientX: 20, clientY: 20 });
    fireEvent.mouseMove(document, { clientX: 30, clientY: 30 });
    expect(useUi.getState().drag?.kind).toBe("current");
    // over row B, x in the right half of the 2nd tile -> index 2
    fireEvent.mouseMove(document, { clientX: 100 + TILE * 1.7, clientY: rowTop("B") + 20 });
    expect(useUi.getState().drag).toMatchObject({ overTier: "B", index: 2 });
    const zone = container.querySelector('[data-tier="B"] [data-tiles]') as HTMLElement;
    expect(zone.children[2]?.hasAttribute("data-hole")).toBe(true);
    expect((card.parentElement as HTMLElement).style.opacity).toBe("0.35");

    fireEvent.mouseUp(document, { clientX: 100 + TILE * 1.7, clientY: rowTop("B") + 20 });
    expect(cmd.rankCurrent).not.toHaveBeenCalled(); // the ghost glides into the hole first
    await act(async () => {
      vi.advanceTimersByTime(DROP_MS);
    });
    expect(cmd.rankCurrent).toHaveBeenCalledWith("B", 2);
    expect(useUi.getState().drag).toBeNull();
  });

  it("drag a tile to row S moves it; the tile hides during the drag", async () => {
    vi.useFakeTimers();
    fakeLayout();
    const { container } = setup();
    const tile = container.querySelector('[data-theme-id="a"]') as HTMLElement;
    fireEvent.mouseDown(tile, { button: 0, clientX: 110, clientY: rowTop("B") + 10 });
    fireEvent.mouseMove(document, { clientX: 120, clientY: rowTop("S") + 20 });
    fireEvent.mouseMove(document, { clientX: 105, clientY: rowTop("S") + 20 });
    expect(useUi.getState().drag).toMatchObject({ kind: "tile", themeId: "a", overTier: "S", index: 0 });
    expect(tile).not.toBeVisible();
    fireEvent.mouseUp(document);
    await act(async () => {
      vi.advanceTimersByTime(DROP_MS);
    });
    expect(cmd.moveTile).toHaveBeenCalledWith("a", "S", 0);
  });

  it("dropping a tile back where it was is a no-op", async () => {
    vi.useFakeTimers();
    fakeLayout();
    const { container } = setup();
    const tile = container.querySelector('[data-theme-id="a"]') as HTMLElement;
    fireEvent.mouseDown(tile, { button: 0, clientX: 110, clientY: rowTop("B") + 10 });
    fireEvent.mouseMove(document, { clientX: 105, clientY: rowTop("B") + 20 });
    expect(useUi.getState().drag).toMatchObject({ overTier: "B", index: 0 });
    fireEvent.mouseUp(document);
    await act(async () => {
      vi.advanceTimersByTime(DROP_MS);
    });
    expect(cmd.moveTile).not.toHaveBeenCalled();
    expect(useUi.getState().drag).toBeNull();
  });

  it("dropping outside a row ranks nothing", () => {
    fakeLayout();
    const { container } = setup();
    const card = container.querySelector("[data-drag-handle]") as HTMLElement;
    fireEvent.mouseDown(card, { button: 0, clientX: 20, clientY: 20 });
    fireEvent.mouseMove(document, { clientX: 40, clientY: 40 });
    fireEvent.mouseUp(document);
    expect(cmd.rankCurrent).not.toHaveBeenCalled();
    expect(useUi.getState().drag).toBeNull();
  });

  it("the seek bar never starts a card drag", () => {
    setup();
    const slider = screen.getByRole("slider");
    fireEvent.mouseDown(slider, { button: 0, clientX: 20, clientY: 20 });
    fireEvent.mouseMove(document, { clientX: 80, clientY: 80 });
    expect(useUi.getState().drag).toBeNull();
    fireEvent.mouseUp(document);
  });
});
