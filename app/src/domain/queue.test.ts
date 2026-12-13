import type { Theme } from "../catalog/types";
import { pickNext, type QueueState, type SkipEntry, upcomingIds } from "./queue";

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

  it("skipping every remaining opening cycles through all of them, oldest skip first", () => {
    const themes = [th("a", "x"), th("b", "y"), th("c", "z")];
    let skipped: SkipEntry[] = [];
    let draws = 0;
    const seen: string[] = [];
    let current = pickNext(base({ themes, skipped, state: state({ draws }) }));
    for (let n = 0; n < 6; n++) {
      if (current === null) throw new Error("vide");
      seen.push(current);
      const id = current;
      skipped = [...skipped.filter((s) => s.themeId !== id), { themeId: id, atRanked: 0, seq: draws }];
      draws += 1;
      current = pickNext(base({ themes, skipped, state: state({ draws }) }));
    }
    expect(new Set(seen.slice(0, 3))).toEqual(new Set(["a", "b", "c"]));
    expect(seen.slice(3)).toEqual(seen.slice(0, 3));
  });

  it("returns null when nothing left", () => {
    expect(pickNext(base({ placedIds: new Set(["a", "b", "c"]) }))).toBeNull();
    expect(pickNext(base({ themes: [th("e", "x", "ED")] }))).toBeNull();
  });
});

describe("upcomingIds", () => {
  const themes = [th("a", "x"), th("b", "y"), th("c", "z"), th("d", "w")];

  it("lists what ranking, then skipping, the current opening would draw", () => {
    const s = state({ current: "a", seed: 7, draws: 3, lastFranchise: "q" });
    const skipped: SkipEntry[] = [{ themeId: "d", atRanked: 0 }];
    const i = { themes, placedIds: new Set(["b"]), skipped, rankedCount: 4, state: s };
    const next = { ...s, draws: 4, lastFranchise: "x" };
    const afterRank = pickNext({ ...i, placedIds: new Set(["b", "a"]), rankedCount: 5, state: next });
    const afterSkip = pickNext({ ...i, skipped: [...skipped, { themeId: "a", atRanked: 4 }], state: next });
    expect(upcomingIds(i)).toEqual([...new Set([afterRank, afterSkip])]);
  });

  it("gives one id when ranking and skipping draw the same opening", () => {
    const i = {
      themes,
      placedIds: new Set<string>(),
      skipped: [],
      rankedCount: 0,
      state: state({ current: "a" }),
    };
    const ids = upcomingIds(i);
    expect(ids).toHaveLength(1);
    expect(ids[0]).not.toBe("a");
  });

  it("ranking can end a rest that skipping keeps", () => {
    // « d » rests until 5 ranks: ranking « a » (the 5th) frees it, skipping leaves only « e ».
    const all = [...themes, th("e", "v")];
    const skipped: SkipEntry[] = [{ themeId: "d", atRanked: 0 }];
    const i = { themes: all, placedIds: new Set(["b", "c"]), skipped, rankedCount: 4 };
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const ids = upcomingIds({ ...i, state: state({ current: "a", seed }) });
      expect(ids.at(-1)).toBe("e");
      expect(ids.every((id) => id === "d" || id === "e")).toBe(true);
    }
  });

  it("is empty without a current opening, or with nothing left", () => {
    expect(
      upcomingIds({ themes, placedIds: new Set(), skipped: [], rankedCount: 0, state: state() }),
    ).toEqual([]);
    const only = { themes: [th("a", "x")], placedIds: new Set<string>(), skipped: [], rankedCount: 0 };
    expect(upcomingIds({ ...only, state: state({ current: "a" }) })).toEqual([]);
  });
});
