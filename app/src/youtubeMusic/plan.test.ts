import { describe, expect, it } from "vitest";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import { DEFAULT_TIERS } from "../domain/tiers";
import { planSync, wantedVideos } from "./plan";

const theme = (id: string, youtube?: string) => ({ id, video: { url: "u", youtube } }) as Theme;
const place = (themeId: string, tier: string, order: string): Placement => ({
  themeId,
  tier,
  order,
  snapshot: { song: "s", anime: "a", thumb: "t" },
});

describe("wantedVideos", () => {
  const byId = new Map(
    [theme("a", "va"), theme("b", "vb"), theme("c", "vc"), theme("d"), theme("e", "va")].map((t) => [
      t.id,
      t,
    ]),
  );

  it("takes the two top tiers, best first then in the tier's order, without duplicates", () => {
    const placements = [
      place("c", "A", "a0"),
      place("b", "S", "a1"),
      place("a", "S", "a0"),
      place("e", "A", "a1"),
      place("x", "B", "a0"),
    ];
    expect(wantedVideos(placements, DEFAULT_TIERS, byId)).toEqual({
      videoIds: ["va", "vb", "vc"],
      missing: [],
    });
  });

  it("lists the openings without a YouTube clip", () => {
    expect(wantedVideos([place("d", "S", "a0")], DEFAULT_TIERS, byId)).toEqual({
      videoIds: [],
      missing: ["d"],
    });
  });

  it("follows the tiers' order, not their names", () => {
    const tiers = [DEFAULT_TIERS[2], DEFAULT_TIERS[0], DEFAULT_TIERS[1]].map((t, i) => ({
      ...(t as (typeof DEFAULT_TIERS)[number]),
      order: `a${i}`,
    }));
    const placements = [place("a", "S", "a0"), place("b", "A", "a0"), place("c", "B", "a0")];
    expect(wantedVideos(placements, tiers, byId).videoIds).toEqual(["vc", "va"]);
  });
});

describe("planSync", () => {
  const catalog = new Set(["va", "vb", "vc"]);

  it("adds what is missing, removes the catalog videos no longer wanted and duplicates", () => {
    const items = [
      { itemId: "1", videoId: "va" },
      { itemId: "2", videoId: "vc" },
      { itemId: "3", videoId: "va" },
    ];
    expect(planSync(["va", "vb"], items, catalog)).toEqual({ add: ["vb"], remove: ["2", "3"] });
  });

  it("never removes a song added by hand", () => {
    expect(planSync([], [{ itemId: "1", videoId: "mine" }], catalog)).toEqual({ add: [], remove: [] });
  });
});
