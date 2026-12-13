import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import { DEFAULT_TIERS, type Tier, type TierDef } from "../domain/tiers";
import { Board } from "./Board";

const snap = (n: string) => ({ song: `Song ${n}`, anime: `Anime ${n}`, thumb: `/t/${n}.jpg` });
const place = (id: string, tier: Tier, order: string): Placement => ({
  themeId: id,
  tier,
  order,
  snapshot: snap(id),
});
const theme = (id: string): Theme => ({
  id,
  kind: "OP",
  anime: { title: `Anime ${id}`, anilistId: 1, franchise: "f", cover: "c" },
  song: { title: `Song ${id}`, artists: [] },
  sequence: 1,
  year: 2000,
  video: { url: "v" },
  highlight: { start: 0, source: "default" },
  thumb: `/c/${id}.jpg`,
  popularity: { anilist: 0, score: 0 },
  wave: 1,
});
const byId = (ids: string[]) => new Map(ids.map((i) => [i, theme(i)]));
const tiers = DEFAULT_TIERS;

describe("Board", () => {
  it("renders tiles in order", () => {
    const ps = [place("x0", "A", "a0"), place("x1", "A", "a1"), place("x2", "A", "a2")];
    const { container } = render(<Board tiers={tiers} placements={ps} byId={byId(["x0", "x1", "x2"])} />);
    const ids = [...container.querySelectorAll('[data-tier="A"] [data-theme-id]')].map((e) =>
      e.getAttribute("data-theme-id"),
    );
    expect(ids).toEqual(["x0", "x1", "x2"]);
  });

  it("has no tier counter: a tier label shows only its label", () => {
    const ps = [place("x0", "S", "a0"), place("x1", "S", "a1")];
    render(<Board tiers={tiers} placements={ps} byId={byId(["x0", "x1"])} onLabel={() => {}} />);
    expect(screen.getByRole("button", { name: "Classer en S" }).textContent).toBe("S");
    expect(document.querySelector("small")).toBeNull();
  });

  it("rows follow the tiers prop: an added tier shows with its label and colour", () => {
    const added: TierDef = { id: "t-new", label: "Pépites", color: "violet", order: "a9" };
    const ps = [place("x0", "t-new", "a0")];
    const { container } = render(
      <Board tiers={[...tiers, added]} placements={ps} byId={byId(["x0"])} onLabel={() => {}} />,
    );
    const rows = [...container.querySelectorAll("[data-tier]")].map((r) => r.getAttribute("data-tier"));
    expect(rows).toEqual(["S", "A", "B", "C", "D", "t-new"]);
    const row = container.querySelector('[data-tier="t-new"]') as HTMLElement;
    expect(row.style.getPropertyValue("--c")).toBe("var(--tier-violet)");
    expect((container.querySelector('[data-tier="S"]') as HTMLElement).style.getPropertyValue("--c")).toBe(
      "var(--tier-red)",
    );
    const label = screen.getByRole("button", { name: "Classer en Pépites" });
    expect(label.textContent).toBe("Pépites");
    expect(label.className).toContain("long");
    expect(screen.getByRole("button", { name: "Classer en S" }).className).not.toContain("long");
    expect(row.querySelector('[data-theme-id="x0"]')).not.toBeNull();
  });

  it("a two-grapheme label keeps the big letter, whatever its UTF-16 length", () => {
    const emoji: TierDef = { id: "t-e", label: "🔥🔥", color: "pink", order: "a9" };
    render(<Board tiers={[emoji]} placements={[]} byId={new Map()} onLabel={() => {}} />);
    expect(screen.getByRole("button", { name: "Classer en 🔥🔥" }).className).not.toContain("long");
  });

  it("editor replaces the tier cell (no rank button) and the row is marked editing", () => {
    const { container } = render(
      <Board
        tiers={tiers}
        placements={[]}
        byId={new Map()}
        onLabel={() => {}}
        editor={(tier, index) => <span data-testid="ed">{`${tier.label}${index}`}</span>}
      />,
    );
    expect(screen.queryByRole("button", { name: /Classer en/ })).toBeNull();
    expect(screen.getAllByTestId("ed").map((e) => e.textContent)).toEqual(["S0", "A1", "B2", "C3", "D4"]);
    expect(container.querySelector('[data-tier="S"]')?.hasAttribute("data-editing")).toBe(true);
  });

  it("label click passes the tier id", () => {
    const onLabel = vi.fn();
    const renamed = tiers.map((t) => (t.id === "B" ? { ...t, label: "Moyen" } : t));
    render(<Board tiers={renamed} placements={[]} byId={new Map()} onLabel={onLabel} />);
    fireEvent.click(screen.getByRole("button", { name: "Classer en Moyen" }));
    expect(onLabel).toHaveBeenCalledWith("B");
  });

  it("label click ranks", () => {
    const onLabel = vi.fn();
    render(<Board tiers={tiers} placements={[]} byId={new Map()} onLabel={onLabel} />);
    fireEvent.click(screen.getByRole("button", { name: "Classer en B" }));
    expect(onLabel).toHaveBeenCalledWith("B");
  });

  it("renders snapshot for unknown theme", () => {
    render(<Board tiers={tiers} placements={[place("Gone-OP1", "C", "a0")]} byId={new Map()} />);
    const tile = screen.getByRole("img", { name: "Song Gone-OP1 — Anime Gone-OP1 (retiré du catalogue)" });
    expect(tile.querySelector("img")?.getAttribute("src")).toBe("/t/Gone-OP1.jpg");
  });

  it("hole at index", () => {
    const ps = [place("x0", "A", "a0"), place("x1", "A", "a1")];
    const { container } = render(
      <Board tiers={tiers} placements={ps} byId={byId(["x0", "x1"])} hole={{ tier: "A", index: 1 }} />,
    );
    const tiles = container.querySelector('[data-tier="A"] [data-tiles]') as HTMLElement;
    expect(tiles.children[1]?.hasAttribute("data-hole")).toBe(true);
  });

  it("hides the dragged tile and indexes the hole among visible ones", () => {
    const ps = [place("x0", "A", "a0"), place("x1", "A", "a1")];
    const { container } = render(
      <Board
        tiers={tiers}
        placements={ps}
        byId={byId(["x0", "x1"])}
        hiddenId="x0"
        hole={{ tier: "A", index: 1 }}
      />,
    );
    const tiles = container.querySelector('[data-tier="A"] [data-tiles]') as HTMLElement;
    // stays mounted (dnd-kit keeps the active node) but hidden, after the visible tiles
    expect(container.querySelector('[data-theme-id="x0"]')).not.toBeVisible();
    expect(tiles.children[0]?.getAttribute("data-theme-id")).toBe("x1");
    expect(tiles.children[1]?.hasAttribute("data-hole")).toBe(true);
  });

  it("freshId applies the arrival class", () => {
    const ps = [place("x0", "A", "a0"), place("x1", "A", "a1")];
    const { container } = render(
      <Board tiers={tiers} placements={ps} byId={byId(["x0", "x1"])} freshId="x1" />,
    );
    const fresh = container.querySelector('[data-theme-id="x1"]') as HTMLElement;
    const other = container.querySelector('[data-theme-id="x0"]') as HTMLElement;
    expect(fresh.className).toContain("fresh");
    expect(other.className).not.toContain("fresh");
  });

  it("renders no button without onLabel", () => {
    render(<Board tiers={tiers} placements={[]} byId={new Map()} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("each tier letter announces its keys: the digit, then the letter", () => {
    render(<Board tiers={tiers} placements={[]} byId={new Map()} onLabel={() => {}} />);
    expect(screen.getByRole("button", { name: "Classer en S" })).toHaveAttribute("aria-keyshortcuts", "1 S");
    expect(screen.getByRole("button", { name: "Classer en D" })).toHaveAttribute("aria-keyshortcuts", "5 D");
  });

  it("the hole moves within its row; the other rows keep their tiles", () => {
    const ps = [place("x0", "S", "a0"), place("x1", "A", "a0")];
    const ids = byId(["x0", "x1"]);
    const { container, rerender } = render(
      <Board tiers={tiers} placements={ps} byId={ids} hole={{ tier: "A", index: 0 }} />,
    );
    const before = container.querySelector('[data-theme-id="x0"] img');
    rerender(<Board tiers={tiers} placements={ps} byId={ids} hole={{ tier: "A", index: 1 }} />);
    expect(container.querySelector('[data-theme-id="x0"] img')).toBe(before);
    expect(container.querySelector('[data-tier="A"] [data-tiles]')?.lastElementChild).toHaveAttribute(
      "data-hole",
    );
  });
});
