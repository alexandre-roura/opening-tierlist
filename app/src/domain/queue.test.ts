import type { Theme } from "../catalog/types";
import { pickNext, type QueueState, type SkipEntry } from "./queue";

const th = (id: string, franchise: string, kind: "OP" | "ED" = "OP"): Theme => ({
  id,
  kind,
  anime: { title: id, anilistId: 1, franchise, cover: "" },
  song: { title: "s", artists: [] },
  sequence: 1,
  year: 2000,
  video: { url: "" },
  highlight: { start: 0, source: "default" },
  thumb: "",
  popularity: { anilist: 0, score: 0 },
  wave: 1,
});

const state = (o: Partial<QueueState> = {}): QueueState => ({
  seed: 1,
  draws: 0,
  current: null,
  lastFranchise: null,
  ...o,
});

const base = (o: Partial<Parameters<typeof pickNext>[0]> = {}) => ({
  themes: [th("a", "x"), th("b", "y"), th("c", "z")],
  placedIds: new Set<string>(),
  skipped: [] as SkipEntry[],
  rankedCount: 0,
  state: state(),
  ...o,
});

describe("pickNext", () => {
  it("deterministic for same state", () => {
    expect(pickNext(base())).toBe(pickNext(base()));
  });

  it("never same franchise twice when avoidable", () => {
    const themes = [th("n1", "naruto"), th("n2", "naruto"), th("o1", "op"), th("o2", "bleach")];
    for (let seed = 0; seed < 200; seed++) {
      const id = pickNext(base({ themes, state: state({ seed, lastFranchise: "naruto" }) }));
      expect(id).not.toMatch(/^n/);
    }
  });

  it("resting skipped comes back only after cooldown", () => {
    const themes = [th("a", "x"), th("b", "y")];
    const skipped = [{ themeId: "a", atRanked: 3 }];
    for (let seed = 0; seed < 50; seed++) {
      expect(pickNext(base({ themes, skipped, rankedCount: 4, state: state({ seed }) }))).toBe("b");
    }
    const ids = new Set<string | null>();
    for (let seed = 0; seed < 50; seed++) {
      ids.add(pickNext(base({ themes, skipped, rankedCount: 8, state: state({ seed }) })));
    }
    expect(ids.has("a")).toBe(true);
  });

  it("falls back to resting skipped when nothing else", () => {
    const themes = [th("a", "x"), th("b", "y")];
    const skipped = [
      { themeId: "a", atRanked: 3 },
      { themeId: "b", atRanked: 2 },
    ];
    expect(pickNext(base({ themes, skipped, rankedCount: 4 }))).toBe("b");
  });

  it("returns null when nothing left", () => {
    expect(pickNext(base({ placedIds: new Set(["a", "b", "c"]) }))).toBeNull();
    expect(pickNext(base({ themes: [th("e", "x", "ED")] }))).toBeNull();
  });
});
