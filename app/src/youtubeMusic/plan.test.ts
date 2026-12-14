import { describe, expect, it } from "vitest";
import type { Theme } from "../catalog/types";
import type { Placement } from "../db/db";
import { DEFAULT_TIERS } from "../domain/tiers";
import type { PlaylistItem } from "./api";
import { planOps, targets, type Want, wanted } from "./plan";
import { DEFAULT_OPTIONS } from "./store";

const theme = (id: string, youtube?: string, youtubeFull?: string) =>
  ({ id, video: { url: "u", youtube, youtubeFull } }) as Theme;
const place = (themeId: string, tier: string, order: string): Placement => ({
  themeId,
  tier,
  order,
  snapshot: { song: "s", anime: "a", thumb: "t" },
});
const item = (videoId: string, i: number): PlaylistItem => ({ itemId: `i${videoId}`, videoId, position: i });
const want = (...ids: string[]): Want[] => ids.map((id) => ({ themeId: id, videoId: `v${id}`, tier: "S" }));
const index = new Map(
  ["a", "b", "c", "d"].flatMap(
    (id) =>
      [
        [`v${id}`, id],
        [`f${id}`, id],
      ] as [string, string][],
  ),
);

describe("targets", () => {
  it("one playlist named after the sent tiers, or one per tier", () => {
    expect(targets(DEFAULT_TIERS, DEFAULT_OPTIONS)).toEqual([
      { slot: "all", title: "Openings S/A", tiers: ["S", "A"] },
    ]);
    expect(targets(DEFAULT_TIERS, { ...DEFAULT_OPTIONS, perTier: true, tiers: ["A", "S", "zz"] })).toEqual([
      { slot: "S", title: "Openings S", tiers: ["S"] },
      { slot: "A", title: "Openings A", tiers: ["A"] },
    ]);
  });
});

describe("wanted", () => {
  const byId = new Map([theme("a", "va", "fa"), theme("b", "vb"), theme("c")].map((t) => [t.id, t]));
  const target = { slot: "all", title: "x", tiers: ["S", "A"] };

  it("best tier first, in the tier's order, with each opening's version", () => {
    const placements = [place("b", "A", "a0"), place("a", "S", "a1"), place("c", "S", "a0")];
    expect(wanted(target, placements, byId, { a: { version: "full" } }, "tv")).toEqual({
      wanted: [
        { themeId: "a", videoId: "fa", tier: "S" },
        { themeId: "b", videoId: "vb", tier: "A" },
      ],
      missing: ["c"],
    });
  });

  it("the full version falls back to the clip, a pasted video wins", () => {
    const placements = [place("b", "S", "a0"), place("a", "S", "a1")];
    expect(
      wanted(target, placements, byId, { a: { custom: "zz" } }, "full").wanted.map((w) => w.videoId),
    ).toEqual(["vb", "zz"]);
  });
});

describe("planOps", () => {
  const opts = { keepOrder: true, removeDemoted: true };

  it("adds at their place, never twice, whatever the version already there", () => {
    const ops = planOps(want("a", "b", "c"), [item("fb", 0)], index, opts);
    expect(ops).toEqual([
      { kind: "add", themeId: "a", videoId: "va", tier: "S", position: 0 },
      { kind: "add", themeId: "c", videoId: "vc", tier: "S", position: 2 },
    ]);
  });

  it("removes what left the sent tiers and duplicates, keeps songs added by hand", () => {
    const ops = planOps(
      want("a"),
      [item("va", 0), item("mine", 1), item("fa", 2), item("vd", 3)],
      index,
      opts,
    );
    expect(ops.map((o) => [o.kind, o.kind === "remove" ? o.reason : ""])).toEqual([
      ["remove", "duplicate"],
      ["remove", "demoted"],
    ]);
    expect(
      planOps(want("a"), [item("va", 0), item("vd", 1)], index, { ...opts, removeDemoted: false }),
    ).toEqual([]);
  });

  it("moves to the tier list's order", () => {
    const ops = planOps(want("a", "b", "c"), [item("vc", 0), item("va", 1), item("vb", 2)], index, opts);
    expect(ops).toEqual([
      { kind: "move", themeId: "a", item: item("va", 1), from: 1, position: 0 },
      { kind: "move", themeId: "b", item: item("vb", 2), from: 2, position: 1 },
    ]);
  });

  it("without the order: appends, never moves", () => {
    expect(planOps(want("a", "b"), [item("vb", 0)], index, { ...opts, keepOrder: false })).toEqual([
      { kind: "add", themeId: "a", videoId: "va", tier: "S" },
    ]);
  });
});
