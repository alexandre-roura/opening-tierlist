import { describe, expect, it } from "vitest";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import { bubblesOf, linksOf, placeBubbles } from "./bubbles";

const theme = (id: string, franchise: string) =>
  [id, { id, thumb: `${id}.webp`, anime: { franchise } } as Theme] as const;
const byId = new Map([
  theme("N1", "naruto"),
  theme("N2", "naruto"),
  theme("B1", "bleach"),
  theme("G1", "gto"),
]);
const placed = (themeId: string, placedAt?: number): Placement => ({
  themeId,
  tier: "S",
  order: "a",
  snapshot: { song: "", anime: "Gone", thumb: "gone.webp" },
  ...(placedAt === undefined ? {} : { placedAt }),
});

describe("bubblesOf", () => {
  it("one per anime, with the picture of its best opening and their number", () => {
    expect(bubblesOf([placed("N2", 5), placed("B1", 3), placed("N1", 1)], byId, 10)).toEqual([
      { key: "naruto", thumb: "N2.webp", count: 2 },
      { key: "bleach", thumb: "B1.webp", count: 1 },
    ]);
  });

  it("too many: the best ranked stay, in the order they came", () => {
    const keys = bubblesOf([placed("G1", 9), placed("N1", 4), placed("B1", 1)], byId, 2).map((b) => b.key);
    expect(keys).toEqual(["naruto", "gto"]);
  });

  it("an opening out of the catalogue keeps what was saved of it", () => {
    expect(bubblesOf([placed("X")], byId, 5)).toEqual([{ key: "Gone", thumb: "gone.webp", count: 1 }]);
  });
});

describe("placeBubbles", () => {
  const card = { left: 300, top: 200, right: 1100, bottom: 650 };
  const sizes = Array.from({ length: 60 }, (_, i) => 44 + (i % 4) * 10);

  it("inside the screen, off the card and off each other", () => {
    const spots = placeBubbles(sizes, 1400, 900, [card]).filter((s) => s !== null);
    expect(spots.length).toBeGreaterThan(50);
    spots.forEach((a, i) => {
      const r = a.size / 2;
      expect(a.x >= r && a.x <= 1400 - r && a.y >= r && a.y <= 900 - r).toBe(true);
      expect(a.x + r < 300 || a.x - r > 1100 || a.y + r < 200 || a.y - r > 650).toBe(true);
      for (const b of spots.slice(i + 1))
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(r + b.size / 2);
    });
  });

  it("one more bubble moves none of the others", () => {
    const all = placeBubbles(sizes, 1400, 900, [card]);
    expect(placeBubbles(sizes.slice(0, 20), 1400, 900, [card])).toEqual(all.slice(0, 20));
  });

  it("no room: none, without looping for ever", () => {
    expect(placeBubbles([50, 50], 400, 600, [{ left: 0, top: 0, right: 400, bottom: 600 }])).toEqual([
      null,
      null,
    ]);
  });
});

it("linksOf: to the two nearest, once each, never too far", () => {
  const at = (x: number) => ({ x, y: 0, size: 10 });
  expect(linksOf([at(0), at(10), null, at(25), at(900)], 100)).toEqual([
    [0, 1],
    [0, 3],
    [1, 3],
  ]);
});
