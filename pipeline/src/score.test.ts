import { DEFAULT_WEIGHTS } from "./model.ts";
import { animeThemesSignal, computeScores, normalizeLog } from "./score.ts";

const theme = { sequence: 1, hasNc: true, maxResolution: 1080 };

describe("normalizeLog", () => {
  it("maps log10 to [0, 1] and keeps missing values", () => {
    expect(normalizeLog([10, 1000, undefined, 100])).toEqual([0, 1, undefined, 0.5]);
  });

  it("single value becomes 1", () => {
    expect(normalizeLog([42])).toEqual([1]);
  });
});

describe("animeThemesSignal", () => {
  it("decreases with sequence", () => {
    expect(animeThemesSignal(theme)).toBeCloseTo(1);
    expect(animeThemesSignal({ ...theme, sequence: 5 })).toBeLessThan(animeThemesSignal(theme));
  });
});

describe("computeScores", () => {
  it("ranks by combined popularity", () => {
    const scores = computeScores(
      [
        { theme, raw: { youtubeViews: 1e8, anilistPopularity: 1e6, malMembers: 3e6 } },
        { theme, raw: { youtubeViews: 1e5, anilistPopularity: 1e4, malMembers: 3e4 } },
      ],
      DEFAULT_WEIGHTS,
    );
    expect(scores[0]).toBeGreaterThan(scores[1] as number);
  });

  it("more AnimeThemes playlists scores higher", () => {
    const [a, b] = computeScores(
      [
        { theme: { ...theme, playlists: 800 }, raw: {} },
        { theme: { ...theme, playlists: 5 }, raw: {} },
      ],
      DEFAULT_WEIGHTS,
    );
    expect(a).toBeGreaterThan(b as number);
  });

  it("missing signals: no NaN, score from what is present", () => {
    const scores = computeScores(
      [
        { theme, raw: {} },
        { theme, raw: { anilistPopularity: 10 } },
        { theme, raw: { anilistPopularity: 1000 } },
      ],
      DEFAULT_WEIGHTS,
    );
    for (const s of scores) expect(Number.isNaN(s)).toBe(false);
    expect(scores[0]).toBeCloseTo(animeThemesSignal(theme));
    expect(scores[2]).toBeGreaterThan(scores[1] as number);
  });
});
