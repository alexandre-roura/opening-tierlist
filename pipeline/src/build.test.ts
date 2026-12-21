import { BuildError, buildWave, type Sources } from "./build.ts";
import { parseCuration, parseSeen } from "./curation.ts";
import type { AnimeInfo, Catalog, RawTheme } from "./model.ts";

const anime = (id: number, title: string, popularity: number, malId?: number): AnimeInfo => ({
  anilistId: id,
  malId,
  titleRomaji: title,
  titleEnglish: title,
  popularity,
  year: 2020,
  cover: `cover-${id}`,
  relations: [],
});

const op = (id: string, anilistId: number, sequence = 1): RawTheme => ({
  id,
  anilistId,
  animeName: id.split("-")[0] as string,
  sequence,
  songTitle: `song ${id}`,
  artists: ["artist"],
  videoUrl: `https://v.animethemes.moe/${id}.webm`,
  hasNc: true,
  maxResolution: 1080,
});

const empty: Catalog = { schemaVersion: 1, generatedAt: "", waves: [], aliases: {}, themes: [] };

function sources(over: Partial<Sources> = {}): Sources {
  const animes = [anime(1, "Alpha", 1000, 11), anime(2, "Beta", 500, 22), anime(3, "Gamma", 100, 33)];
  return {
    pingAnimeThemes: async () => {},
    popularAnime: async (n) => animes.slice(0, n),
    animeByMalIds: async (ids) => animes.filter((a) => a.malId !== undefined && ids.includes(a.malId)),
    animeByIds: async (ids) => animes.filter((a) => ids.includes(a.anilistId)),
    themesByAnilistIds: async () => [
      op("Alpha-OP1", 1),
      op("Alpha-OP2", 1, 2),
      op("Beta-OP1", 2),
      op("Gamma-OP1", 3),
    ],
    malList: async () => [
      { malId: 22, title: "Beta", status: 2, members: 5000 },
      { malId: 33, title: "Gamma", status: 6 },
    ],
    malTopMembers: async () => {
      throw new Error("Jikan down");
    },
    youtube: async (q) => [{ title: q, views: q.includes("Alpha") ? 1e8 : 1e5 }],
    duration: async () => 90,
    thumbs: async (jobs) =>
      jobs.map((j) => ({ id: j.id, thumb: `thumbs/${j.id}.webp`, fallback: j.id === "Beta-OP1" })),
    log: () => {},
    ...over,
  };
}

const seen = parseSeen("players:\n  - name: Alex\n    mal: yokhinta\n  - name: Yanik\n");
const opts = { wave: 1, size: 3, pool: 10, shortlistFactor: 3, generatedAt: "2026-12-13T00:00:00Z" };

describe("buildWave", () => {
  it("aborts without AnimeThemes", async () => {
    const src = sources({
      pingAnimeThemes: async () => {
        throw new Error("HTTP 503");
      },
    });
    await expect(buildWave(empty, parseCuration(""), seen, src, opts)).rejects.toBeInstanceOf(BuildError);
  });

  it("builds a wave with seenBy, youtube views, highlights and thumbs", async () => {
    const res = await buildWave(empty, parseCuration(""), seen, sources(), opts);
    const ids = res.catalog.themes.map((t) => t.id);
    expect(ids).toHaveLength(3);
    const beta = res.catalog.themes.find((t) => t.id === "Beta-OP1");
    expect(beta?.seenBy).toEqual(["Alex"]);
    expect(beta?.thumb).toBe("thumbs/Beta-OP1.webp");
    expect(beta?.highlight).toEqual({ start: 45, source: "default" });
    expect(beta?.video.duration).toBe(90);
    expect(res.thumbFallbacks).toEqual(["Beta-OP1"]);
    const alpha = res.catalog.themes.find((t) => t.id === "Alpha-OP1");
    expect(alpha?.popularity.youtubeViews).toBe(1e8);
    expect(alpha?.anime.malId).toBe(11);
    expect(res.sources["MyAnimeList (membres)"]).toMatch(/repli/);
    expect(res.audit.find((a) => a.id === "Beta-OP1")).toMatchObject({ picked: true, seenBy: ["Alex"] });
  });

  it("writes who saw the franchise and the classics", async () => {
    const s1 = { ...anime(2, "Beta", 500, 22), relations: [{ type: "SEQUEL", anilistId: 3 }] };
    const src = sources({
      popularAnime: async () => [anime(1, "Alpha", 1000, 11), s1, anime(3, "Beta 2", 100, 33)],
      animeByMalIds: async () => [s1],
      themesByAnilistIds: async () => [op("Alpha-OP1", 1), op("Alpha-OP2", 1, 2), op("BetaS2-OP1", 3)],
    });
    const res = await buildWave(empty, parseCuration("classics: [Alpha-OP2]"), seen, src, opts);
    const by = new Map(res.catalog.themes.map((t) => [t.id, t]));
    expect(by.get("BetaS2-OP1")).toMatchObject({ franchiseSeenBy: ["Alex"] });
    expect(by.get("BetaS2-OP1")?.seenBy).toBeUndefined();
    expect(by.get("Alpha-OP1")?.franchiseSeenBy).toBeUndefined();
    expect(by.get("Alpha-OP1")?.classic).toBeUndefined();
    expect(by.get("Alpha-OP2")?.classic).toBe(true);
  });

  it("keeps published ids of the wave being rebuilt", async () => {
    const res1 = await buildWave(empty, parseCuration(""), seen, sources(), { ...opts, size: 4 });
    const gamma = res1.catalog.themes.find((t) => t.id === "Gamma-OP1");
    expect(gamma).toBeDefined();
    const previous: Catalog = { ...res1.catalog, themes: [gamma as NonNullable<typeof gamma>] };
    const res2 = await buildWave(previous, parseCuration("caps: { gamma: 0 }"), seen, sources(), {
      ...opts,
      size: 1,
    });
    expect(res2.catalog.themes.map((t) => t.id)).toContain("Gamma-OP1");
  });

  it("works without YouTube", async () => {
    const res = await buildWave(empty, parseCuration(""), seen, sources({ youtube: undefined }), opts);
    expect(res.catalog.themes).toHaveLength(3);
    expect(res.sources.YouTube).toMatch(/désactivé/);
  });

  it("stops when the MAL list is down, unless degraded mode is allowed", async () => {
    const down = sources({
      malList: async () => {
        throw new Error("HTTP 503");
      },
    });
    await expect(buildWave(empty, parseCuration(""), seen, down, opts)).rejects.toThrow(/liste MAL/);
    const res = await buildWave(empty, parseCuration(""), seen, down, { ...opts, allowDegraded: true });
    expect(res.catalog.themes).toHaveLength(3);
    expect(res.sources.Attention).toMatch(/dégradé/);
  });

  it("stops when most YouTube searches fail", async () => {
    const down = sources({
      youtube: async () => {
        throw new Error("blocked");
      },
    });
    await expect(buildWave(empty, parseCuration(""), seen, down, opts)).rejects.toBeInstanceOf(BuildError);
  });

  it("counts earlier waves' openings against the franchise cap (cumulative caps)", async () => {
    const w1 = await buildWave(empty, parseCuration("force: [Alpha-OP1]"), seen, sources(), {
      ...opts,
      size: 1,
    });
    expect(w1.catalog.themes.map((t) => t.id)).toEqual(["Alpha-OP1"]);
    const res = await buildWave(w1.catalog, parseCuration("caps: { alpha: 1 }"), seen, sources(), {
      ...opts,
      wave: 2,
      size: 3,
    });
    const wave2 = res.catalog.themes.filter((t) => t.wave === 2).map((t) => t.id);
    expect(wave2).not.toContain("Alpha-OP2");
    expect(wave2.sort()).toEqual(["Beta-OP1", "Gamma-OP1"]);
    // La vague 1 ne change pas, à part son score (un seul barème pour tout le catalogue).
    const { popularity: before, ...first } = w1.catalog.themes[0] as Catalog["themes"][number];
    expect(res.catalog.themes.find((t) => t.wave === 1)).toMatchObject({
      ...first,
      popularity: { youtubeViews: before.youtubeViews },
    });
  });

  it("takes thumbs from the local mirror when a video is there", async () => {
    let seenJobs: Parameters<NonNullable<Sources["thumbs"]>>[0] = [];
    const res = await buildWave(
      empty,
      parseCuration(""),
      seen,
      sources({
        localVideo: async (id) => (id === "Alpha-OP1" ? `M:/media/${id}.webm` : undefined),
        thumbs: async (jobs) => {
          seenJobs = jobs;
          return jobs.map((j) => ({ id: j.id, thumb: `thumbs/${j.id}.webp`, fallback: false }));
        },
      }),
      opts,
    );
    expect(res.catalog.themes).toHaveLength(3);
    const alpha = seenJobs.find((j) => j.id === "Alpha-OP1");
    expect(alpha).toMatchObject({ localFile: "M:/media/Alpha-OP1.webm", at: 45 });
    const beta = seenJobs.find((j) => j.id === "Beta-OP1");
    expect(beta?.localFile).toBeUndefined();
    expect(beta?.at).toBe(47);
  });

  it("never picks a retired id again in a later wave", async () => {
    const w1 = await buildWave(empty, parseCuration("force: [Alpha-OP1]"), seen, sources(), {
      ...opts,
      size: 1,
    });
    const res = await buildWave(w1.catalog, parseCuration("retire: [Alpha-OP1]"), seen, sources(), {
      ...opts,
      wave: 2,
      size: 4,
    });
    expect(res.catalog.themes.map((t) => t.id).sort()).toEqual(["Alpha-OP2", "Beta-OP1", "Gamma-OP1"]);
  });

  it("scores the whole catalogue on one scale, earlier waves included", async () => {
    // Alpha-OP1, the most viewed, is only in wave 1: it must still set the scale of wave 2.
    const src = sources({
      youtube: async (q) => [
        { title: q, views: q.includes("Alpha-OP1") ? 1e9 : q.includes("Alpha") ? 1e7 : 1e5 },
      ],
    });
    const w1 = await buildWave(empty, parseCuration("force: [Alpha-OP1]"), seen, src, { ...opts, size: 1 });
    const res = await buildWave(w1.catalog, parseCuration(""), seen, src, { ...opts, wave: 2, size: 3 });
    const all = await buildWave(empty, parseCuration(""), seen, src, { ...opts, size: 4 });
    const scores = (c: Catalog) => Object.fromEntries(c.themes.map((t) => [t.id, t.popularity.score]));
    expect(scores(res.catalog)).toEqual(scores(all.catalog));
  });

  it("adds a manual opening that AnimeThemes does not have, even in an excluded franchise", async () => {
    const curation = parseCuration(`
exclude: [gamma]
manual:
  - id: Gamma-OP1-FR
    anilistId: 3
    title: Gamma (version française)
    song: Générique
    artists: [Chanteur]
    year: 1999
    youtube: abcdefghijk
    duration: 60.4
`);
    const res = await buildWave(empty, curation, seen, sources({ embeddable: async () => true }), opts);
    const fr = res.catalog.themes.find((t) => t.id === "Gamma-OP1-FR");
    expect(fr).toMatchObject({
      anime: { title: "Gamma (version française)", anilistId: 3, franchise: "gamma" },
      song: { title: "Générique", artists: ["Chanteur"] },
      sequence: 1,
      year: 1999,
      video: { youtube: "abcdefghijk", duration: 60.4 },
    });
    expect(fr?.video.url).toBeUndefined();
    expect(res.catalog.themes.map((t) => t.id)).not.toContain("Gamma-OP1");
    // Publiée en vague 1, elle n'est pas reprise en vague 2.
    const next = await buildWave(res.catalog, curation, seen, sources(), { ...opts, wave: 2, size: 1 });
    expect(next.catalog.themes.filter((t) => t.id === "Gamma-OP1-FR")).toHaveLength(1);
  });

  it("adds the anime of the best-known openings, outside AniList's most popular", async () => {
    const all = [anime(1, "Alpha", 1000, 11), anime(9, "Classic", 1, 99)];
    const src = sources({
      popularAnime: async () => all.slice(0, 1),
      popularOpeningAnime: async () => [9],
      animeByIds: async (ids) => all.filter((a) => ids.includes(a.anilistId)),
      themesByAnilistIds: async (ids) =>
        [op("Alpha-OP1", 1), op("Classic-OP1", 9)].filter((t) => ids.includes(t.anilistId)),
      malList: async () => [],
    });
    const res = await buildWave(empty, parseCuration(""), seen, src, opts);
    expect(res.catalog.themes.map((t) => t.id).sort()).toEqual(["Alpha-OP1", "Classic-OP1"]);
  });

  it("drops a little-known opening of a season nobody saw, and says so in the audit", async () => {
    const s1 = { ...anime(2, "Beta", 500, 22), relations: [{ type: "SEQUEL", anilistId: 3 }] };
    const src = sources({
      popularAnime: async () => [s1, anime(3, "Beta 2", 100, 33)],
      animeByMalIds: async () => [s1],
      themesByAnilistIds: async () => [op("Beta-OP1", 2), op("BetaS2-OP1", 3)],
    });
    const curation = parseCuration("seenByFranchise: true\nunseenSeasonMinViews: 1000000");
    const res = await buildWave(empty, curation, seen, src, opts);
    expect(res.catalog.themes.map((t) => t.id)).toEqual(["Beta-OP1"]);
    expect(res.audit.find((a) => a.id === "BetaS2-OP1")).toMatchObject({ picked: false, unseenSeason: true });
  });
});
