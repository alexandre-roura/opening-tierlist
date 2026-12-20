import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import { addTier, renameTier } from "../db/actions";
import { db, type Placement } from "../db/db";
import { byOrder } from "../domain/order";
import { DEFAULT_TIERS, type Tier } from "../domain/tiers";
import { useUi } from "../state/ui";
import { ease } from "../ui/motion";
import { DndBoard, DROP_MS, SETTLE_MS } from "./DndBoard";
import { useShortcuts } from "./useShortcuts";

const cmd = vi.hoisted(() => ({
  rankCurrent: vi.fn(() => Promise.resolve(true)),
  moveTile: vi.fn(() => Promise.resolve(true)),
  moveReplayed: vi.fn(() => Promise.resolve(true)),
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
let rowIds = ["S", "A", "B", "C", "D"];
const rowTop = (tier: string) => 400 + rowIds.indexOf(tier) * 100;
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

const onToggle = vi.fn();
function WithShortcuts({ placements }: { placements: Placement[] }) {
  useShortcuts(
    { onRank: () => {}, onToggle, onMode: () => {}, onIntro: () => {}, onSkip: () => {}, onUndo: () => {} },
    DEFAULT_TIERS,
  );
  return (
    <DndBoard tiers={DEFAULT_TIERS} current={current} placements={placements} byId={byId} onSkip={() => {}} />
  );
}
function setup(placements = ps) {
  return render(<WithShortcuts placements={placements} />);
}
const wrapperOf = (container: HTMLElement) =>
  container.querySelector('[aria-roledescription="carte déplaçable"]') as HTMLElement;

/** Mouse-drags the card onto row B, in the right half of the 2nd tile (index 2), and drops it. */
function dropCardOnB(container: HTMLElement) {
  const card = container.querySelector("[data-drag-handle]") as HTMLElement;
  const at = { clientX: 100 + TILE * 1.7, clientY: rowTop("B") + 20 };
  fireEvent.mouseDown(card, { button: 0, clientX: 20, clientY: 20 });
  fireEvent.mouseMove(document, { clientX: 30, clientY: 30 });
  fireEvent.mouseMove(document, at);
  fireEvent.mouseUp(document, at);
}

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  useUi.setState({ drag: null, freshId: null, toast: null, editingTiers: false, replay: null });
  rowIds = ["S", "A", "B", "C", "D"];
  cmd.rankCurrent.mockClear();
  cmd.moveTile.mockClear();
  cmd.moveReplayed.mockClear();
  onToggle.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("DndBoard", () => {
  it("tier letter click ranks the current opening at the end", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Classer en A" }));
    expect(cmd.rankCurrent).toHaveBeenCalledWith("A", undefined, "cur");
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
    expect(cmd.rankCurrent).toHaveBeenCalledWith("B", 2, "cur");
    // the hole and landing ghost wait for the tile to reach `placements` (here: never) — fallback
    expect(useUi.getState().drag).not.toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(SETTLE_MS);
    });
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
    await act(async () => {
      vi.advanceTimersByTime(SETTLE_MS);
    });
  });

  it("the landing ends as soon as the ranked tile is in placements", async () => {
    vi.useFakeTimers();
    fakeLayout();
    const { container, rerender } = setup();
    dropCardOnB(container);
    await act(async () => {
      vi.advanceTimersByTime(DROP_MS);
    });
    expect(useUi.getState().drag).not.toBeNull();
    expect(document.querySelector("[data-ghost]")).not.toBeNull();
    const ranked = [ps[0], ps[1], place("cur", "B", "a15"), ps[2]] as Placement[];
    rerender(<WithShortcuts placements={ranked} />);
    expect(useUi.getState().drag).toBeNull();
    expect(document.querySelector("[data-ghost]")).toBeNull();
  });

  it("a tier-letter click during the glide ranks nothing: only the dragged opening is ranked", async () => {
    vi.useFakeTimers();
    fakeLayout();
    const { container } = setup();
    dropCardOnB(container);
    await act(async () => {
      vi.advanceTimersByTime(50); // still gliding; past dnd-kit's post-drag click suppression
    });
    fireEvent.click(screen.getByRole("button", { name: "Classer en S" }));
    await act(async () => {
      vi.advanceTimersByTime(DROP_MS + SETTLE_MS);
    });
    expect(cmd.rankCurrent).toHaveBeenCalledTimes(1);
    expect(cmd.rankCurrent).toHaveBeenCalledWith("B", 2, "cur");
  });

  it("no new card drag starts while a drop is settling", async () => {
    vi.useFakeTimers();
    fakeLayout();
    const { container } = setup();
    dropCardOnB(container);
    const settling = useUi.getState().drag;
    const card = container.querySelector("[data-drag-handle]") as HTMLElement;
    fireEvent.mouseDown(card, { button: 0, clientX: 20, clientY: 20 });
    fireEvent.mouseMove(document, { clientX: 60, clientY: 60 });
    fireEvent.mouseUp(document);
    expect(useUi.getState().drag).toBe(settling);
    await act(async () => {
      vi.advanceTimersByTime(DROP_MS + SETTLE_MS);
    });
    expect(cmd.rankCurrent).toHaveBeenCalledTimes(1);
  });

  it("mouse-focused card: Space toggles play, no keyboard drag", () => {
    const { container } = setup();
    const wrapper = wrapperOf(container);
    fireEvent.pointerDown(wrapper);
    wrapper.focus();
    fireEvent.keyDown(wrapper, { key: " ", code: "Space" });
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(useUi.getState().drag).toBeNull();
  });

  it("keyboard-focused card: Space starts a keyboard drag, not play/pause", () => {
    const { container } = setup();
    const wrapper = wrapperOf(container);
    fireEvent.keyDown(document.body, { key: "Tab", code: "Tab" });
    wrapper.focus();
    fireEvent.keyDown(wrapper, { key: " ", code: "Space" });
    expect(onToggle).not.toHaveBeenCalled();
    expect(useUi.getState().drag?.kind).toBe("current");
    fireEvent.keyDown(wrapper, { key: "Escape", code: "Escape" });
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

  it("drag onto an added, renamed tier ranks with its generated id", async () => {
    await db.delete();
    await db.open();
    const id = await addTier("Nouveau", "violet");
    await renameTier(id, "Pépites");
    const tiers = (await db.tiers.toArray()).sort(byOrder);
    expect(id).not.toMatch(/^[SABCD]$/);
    rowIds = tiers.map((t) => t.id);
    vi.useFakeTimers();
    fakeLayout();
    const { container } = render(
      <DndBoard tiers={tiers} current={current} placements={ps} byId={byId} onSkip={() => {}} />,
    );
    expect(screen.getByRole("button", { name: "Classer en Pépites" })).toBeInTheDocument();
    const card = container.querySelector("[data-drag-handle]") as HTMLElement;
    const at = { clientX: 110, clientY: rowTop(id) + 20 };
    fireEvent.mouseDown(card, { button: 0, clientX: 20, clientY: 20 });
    fireEvent.mouseMove(document, { clientX: 30, clientY: 30 });
    fireEvent.mouseMove(document, at);
    expect(useUi.getState().drag).toMatchObject({ overTier: id, index: 0 });
    fireEvent.mouseUp(document, at);
    await act(async () => {
      vi.advanceTimersByTime(DROP_MS + SETTLE_MS);
    });
    expect(cmd.rankCurrent).toHaveBeenCalledWith(id, 0, "cur");
  });

  it("editing the tiers: no drag (card, tile or keyboard) and no rank button", () => {
    fakeLayout();
    useUi.setState({ editingTiers: true });
    const { container } = setup();
    expect(screen.queryByRole("button", { name: /Classer en/ })).toBeNull();
    const card = container.querySelector("[data-drag-handle]") as HTMLElement;
    fireEvent.mouseDown(card, { button: 0, clientX: 20, clientY: 20 });
    fireEvent.mouseMove(document, { clientX: 60, clientY: rowTop("B") + 20 });
    fireEvent.mouseUp(document);
    const tile = container.querySelector('[data-theme-id="a"]') as HTMLElement;
    fireEvent.mouseDown(tile, { button: 0, clientX: 110, clientY: rowTop("B") + 10 });
    fireEvent.mouseMove(document, { clientX: 120, clientY: rowTop("S") + 20 });
    fireEvent.mouseUp(document);
    fireEvent.keyDown(document.body, { key: "Tab", code: "Tab" });
    const wrapper = wrapperOf(container);
    wrapper.focus();
    fireEvent.keyDown(wrapper, { key: "Enter", code: "Enter" });
    expect(useUi.getState().drag).toBeNull();
    expect(cmd.rankCurrent).not.toHaveBeenCalled();
    expect(cmd.moveTile).not.toHaveBeenCalled();
    // the openings stay visible
    expect(container.querySelector('[data-theme-id="a"]')).toBeVisible();
  });

  it("editing the tiers: the card is not draggable (aria-disabled, so no grab cursor)", () => {
    const { container } = setup();
    expect(wrapperOf(container)).toHaveAttribute("aria-disabled", "false");
    act(() => useUi.setState({ editingTiers: true }));
    expect(wrapperOf(container)).toHaveAttribute("aria-disabled", "true");
  });

  it("the landing glide reads its curve from --ease, with the DESIGN.md curve as fallback", () => {
    expect(ease()).toBe("cubic-bezier(0.2, 0.8, 0.2, 1)");
    document.documentElement.style.setProperty("--ease", "linear");
    try {
      expect(ease()).toBe("linear");
    } finally {
      document.documentElement.style.removeProperty("--ease");
    }
  });

  it("editing the tiers: the tierEditor replaces each tier cell", () => {
    useUi.setState({ editingTiers: true });
    render(
      <DndBoard
        tiers={DEFAULT_TIERS}
        current={current}
        placements={ps}
        byId={byId}
        onSkip={() => {}}
        tierEditor={(t) => <span data-testid="ed">{t.label}</span>}
      />,
    );
    expect(screen.getAllByTestId("ed")).toHaveLength(5);
  });
});

describe("DndBoard: replay", () => {
  const replayed = { theme: theme("a"), info: { id: "B", label: "B", color: "yellow" as const } };
  function replaySetup(onReplay = vi.fn()) {
    useUi.setState({
      replay: {
        themeId: "a",
        resume: { mode: "clip", time: 0, themeId: "cur", positions: {}, playing: true },
      },
    });
    const page = render(
      <DndBoard
        tiers={DEFAULT_TIERS}
        current={current}
        placements={ps}
        byId={byId}
        onSkip={() => {}}
        replay={replayed}
        onReplay={onReplay}
        onBack={() => {}}
      />,
    );
    return { ...page, onReplay };
  }

  it("a tile click asks to replay it; the replayed tile has the ring; not while editing", () => {
    const onReplay = vi.fn();
    const { container, rerender } = render(
      <DndBoard
        tiers={DEFAULT_TIERS}
        current={current}
        placements={ps}
        byId={byId}
        onSkip={() => {}}
        onReplay={onReplay}
      />,
    );
    fireEvent.click(container.querySelector('[data-theme-id="b"]') as HTMLElement);
    expect(onReplay).toHaveBeenCalledWith("b");
    expect(container.querySelector("[data-replaying]")).toBeNull();
    useUi.setState({ editingTiers: true });
    rerender(
      <DndBoard
        tiers={DEFAULT_TIERS}
        current={current}
        placements={ps}
        byId={byId}
        onSkip={() => {}}
        onReplay={onReplay}
      />,
    );
    fireEvent.click(container.querySelector('[data-theme-id="c"]') as HTMLElement);
    expect(onReplay).toHaveBeenCalledTimes(1);
  });

  it("the card shows the replayed opening, with the banner and its ringed tile", () => {
    const { container } = replaySetup();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Song a");
    expect(screen.getByText(/^Réécoute · classé en/).closest("p")).toHaveTextContent(
      "Réécoute · classé en B",
    );
    expect(container.querySelector("[data-replaying]")?.getAttribute("data-theme-id")).toBe("a");
    expect(document.body.textContent).not.toContain("Song cur");
  });

  it("the screen reader instructions mention R to replay a tile", () => {
    replaySetup();
    expect(document.querySelector('[id^="DndDescribedBy"]')?.textContent).toContain("R pour réécouter");
  });

  it("a tier-letter click moves the replayed opening, never ranks the current one", () => {
    replaySetup();
    // during a replay the letters say what they do: move, not rank
    expect(screen.queryByRole("button", { name: /Classer en/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Déplacer en S" }));
    expect(cmd.moveReplayed).toHaveBeenCalledWith("S", undefined, "a");
    expect(cmd.rankCurrent).not.toHaveBeenCalled();
  });

  it("dropping the card moves the replayed opening (its tile leaves its place meanwhile)", async () => {
    vi.useFakeTimers();
    fakeLayout();
    const { container } = replaySetup();
    const card = container.querySelector("[data-drag-handle]") as HTMLElement;
    fireEvent.mouseDown(card, { button: 0, clientX: 20, clientY: 20 });
    fireEvent.mouseMove(document, { clientX: 30, clientY: 30 });
    expect(useUi.getState().drag).toMatchObject({ kind: "current", themeId: "a" });
    expect(container.querySelector('[data-theme-id="a"]')).not.toBeVisible();
    fireEvent.mouseMove(document, { clientX: 100 + TILE * 0.2, clientY: rowTop("S") + 20 });
    fireEvent.mouseUp(document, { clientX: 100 + TILE * 0.2, clientY: rowTop("S") + 20 });
    await act(async () => {
      vi.advanceTimersByTime(DROP_MS);
    });
    expect(cmd.moveReplayed).toHaveBeenCalledWith("S", 0, "a");
    expect(cmd.rankCurrent).not.toHaveBeenCalled();
    expect(cmd.moveTile).not.toHaveBeenCalled();
  });
});
