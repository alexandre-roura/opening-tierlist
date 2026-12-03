import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import type { Tier } from "../domain/tiers";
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

describe("Board", () => {
  it("renders tiles in order", () => {
    const ps = [place("x0", "A", "a0"), place("x1", "A", "a1"), place("x2", "A", "a2")];
    const { container } = render(<Board placements={ps} byId={byId(["x0", "x1", "x2"])} />);
    const ids = [...container.querySelectorAll('[data-tier="A"] [data-theme-id]')].map((e) =>
      e.getAttribute("data-theme-id"),
    );
    expect(ids).toEqual(["x0", "x1", "x2"]);
  });

  it("counter per tier", () => {
    const ps = [place("x0", "S", "a0"), place("x1", "S", "a1")];
    const { container } = render(<Board placements={ps} byId={byId(["x0", "x1"])} />);
    const row = container.querySelector('[data-tier="S"]') as HTMLElement;
    expect(within(row).getByText("2")).toBeTruthy();
  });

  it("label click ranks", () => {
    const onLabel = vi.fn();
    render(<Board placements={[]} byId={new Map()} onLabel={onLabel} />);
    fireEvent.click(screen.getByRole("button", { name: "Classer en B" }));
    expect(onLabel).toHaveBeenCalledWith("B");
  });

  it("renders snapshot for unknown theme", () => {
    render(<Board placements={[place("Gone-OP1", "C", "a0")]} byId={new Map()} />);
    const tile = screen.getByRole("img", { name: "Song Gone-OP1 — Anime Gone-OP1 (retiré du catalogue)" });
    expect(tile.querySelector("img")?.getAttribute("src")).toBe("/t/Gone-OP1.jpg");
  });

  it("hole at index", () => {
    const ps = [place("x0", "A", "a0"), place("x1", "A", "a1")];
    const { container } = render(
      <Board placements={ps} byId={byId(["x0", "x1"])} hole={{ tier: "A", index: 1 }} />,
    );
    const tiles = container.querySelector('[data-tier="A"] [data-tiles]') as HTMLElement;
    expect(tiles.children[1]?.hasAttribute("data-hole")).toBe(true);
  });

  it("hides the dragged tile and indexes the hole among visible ones", () => {
    const ps = [place("x0", "A", "a0"), place("x1", "A", "a1")];
    const { container } = render(
      <Board placements={ps} byId={byId(["x0", "x1"])} hiddenId="x0" hole={{ tier: "A", index: 1 }} />,
    );
    const tiles = container.querySelector('[data-tier="A"] [data-tiles]') as HTMLElement;
    // stays mounted (dnd-kit keeps the active node) but hidden, after the visible tiles
    expect(container.querySelector('[data-theme-id="x0"]')).not.toBeVisible();
    expect(tiles.children[0]?.getAttribute("data-theme-id")).toBe("x1");
    expect(tiles.children[1]?.hasAttribute("data-hole")).toBe(true);
  });

  it("counter includes the hidden tile", () => {
    const ps = [place("x0", "A", "a0"), place("x1", "A", "a1")];
    const { container } = render(<Board placements={ps} byId={byId(["x0", "x1"])} hiddenId="x0" />);
    const row = container.querySelector('[data-tier="A"]') as HTMLElement;
    expect(within(row).getByText("2")).toBeTruthy();
  });

  it("freshId applies the arrival class", () => {
    const ps = [place("x0", "A", "a0"), place("x1", "A", "a1")];
    const { container } = render(<Board placements={ps} byId={byId(["x0", "x1"])} freshId="x1" />);
    const fresh = container.querySelector('[data-theme-id="x1"]') as HTMLElement;
    const other = container.querySelector('[data-theme-id="x0"]') as HTMLElement;
    expect(fresh.className).toContain("fresh");
    expect(other.className).not.toContain("fresh");
  });

  it("renders no button without onLabel", () => {
    render(<Board placements={[]} byId={new Map()} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});
