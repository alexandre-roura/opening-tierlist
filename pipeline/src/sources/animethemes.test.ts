import {
  type AtAnime,
  alternatesFor,
  fromGraphql,
  openingAnimeIds,
  pickVideo,
  stableId,
  toRawThemes,
  uniqueThemes,
} from "./animethemes.ts";

const anime: AtAnime = {
  name: "Tokyo Ghoul",
  slug: "tokyo_ghoul",
  year: 2014,
  resources: [
    { site: "MyAnimeList", external_id: 22319 },
    { site: "AniList", external_id: 20605 },
  ],
  animethemes: [
    {
      type: "OP",
      sequence: 1,
      slug: "OP1",
      song: { title: "unravel", artists: [{ name: "TK from Ling tosite sigure" }] },
      animethemeentries: [
        {
          version: null,
          nsfw: false,
          videos: [
            { basename: "TokyoGhoul-OP1-NCBD1080.webm", resolution: 1080, nc: true, tags: "NCBD1080" },
            {
              basename: "TokyoGhoul-OP1.webm",
              link: "https://v.animethemes.moe/TokyoGhoul-OP1.webm",
              resolution: 720,
              nc: false,
              tags: "",
            },
          ],
        },
      ],
    },
    {
      type: "ED",
      sequence: 1,
      slug: "ED1",
      song: { title: "Seijatachi", artists: [] },
      animethemeentries: [
        {
          version: null,
          nsfw: false,
          videos: [{ basename: "TokyoGhoul-ED1.webm", resolution: 720, nc: false }],
        },
      ],
    },
    {
      type: "OP",
      sequence: 2,
      slug: "OP2",
      song: null,
      animethemeentries: [
        { version: 1, nsfw: true, videos: [{ basename: "../X-OP2.webm", resolution: 720, nc: false }] },
      ],
    },
  ],
};

describe("toRawThemes", () => {
  it("keeps safe OPs, id from the credited base video", () => {
    expect(toRawThemes(anime)).toEqual([
      {
        id: "TokyoGhoul-OP1",
        anilistId: 20605,
        animeName: "Tokyo Ghoul",
        sequence: 1,
        songTitle: "unravel",
        artists: ["TK from Ling tosite sigure"],
        year: 2014,
        videoUrl: "https://v.animethemes.moe/TokyoGhoul-OP1.webm",
        alternates: ["https://v.animethemes.moe/TokyoGhoul-OP1-NCBD1080.webm"],
        hasNc: true,
        maxResolution: 1080,
      },
    ]);
  });

  it("skips anime without an AniList link", () => {
    expect(toRawThemes({ ...anime, resources: [] })).toEqual([]);
  });
});

describe("pickVideo", () => {
  it("prefers version 1 over later versions", () => {
    const picked = pickVideo([
      {
        version: 2,
        nsfw: false,
        videos: [{ basename: "A-OP1v2.webm", resolution: 1080, nc: false, tags: "" }],
      },
      { version: 1, nsfw: false, videos: [{ basename: "A-OP1.webm", resolution: 720, nc: false, tags: "" }] },
    ]);
    expect(picked?.video.basename).toBe("A-OP1.webm");
  });
});

describe("fromGraphql", () => {
  it("maps the GraphQL shape and keeps the playlist count", () => {
    const themes = toRawThemes(
      fromGraphql({
        year: 2013,
        title: { romaji: "Shingeki no Kyojin" },
        resources: { nodes: [{ site: "ANILIST", externalId: 16498 }] },
        animethemes: [
          {
            type: "OP",
            sequence: 1,
            slug: "OP1",
            song: {
              title: { romaji: "Guren no Yumiya" },
              performances: [{ artist: { name: { main: "Linked Horizon" } } }],
            },
            animethemeentries: [
              {
                version: 1,
                nsfw: false,
                tracksCount: 777,
                videos: {
                  nodes: [
                    {
                      basename: "ShingekiNoKyojin-OP1.webm",
                      link: "https://v.animethemes.moe/ShingekiNoKyojin-OP1.webm",
                      resolution: 1080,
                      nc: true,
                      overlap: "NONE",
                      tags: "NCBD1080",
                    },
                  ],
                },
              },
            ],
          },
        ],
      }),
    );
    expect(themes).toEqual([
      expect.objectContaining({
        id: "ShingekiNoKyojin-OP1",
        anilistId: 16498,
        animeName: "Shingeki no Kyojin",
        songTitle: "Guren no Yumiya",
        artists: ["Linked Horizon"],
        playlists: 777,
        hasNc: true,
      }),
    ]);
  });
});

describe("stableId", () => {
  it("drops the tags suffix", () => {
    expect(stableId({ basename: "BokuNoHeroAcademiaS2-OP1-NCBD1080.webm", tags: "NCBD1080" })).toBe(
      "BokuNoHeroAcademiaS2-OP1",
    );
    expect(stableId({ basename: "TokyoGhoul-OP1.webm", tags: "" })).toBe("TokyoGhoul-OP1");
    expect(stableId({ basename: "A-OP1v2.webm" })).toBe("A-OP1v2");
  });
});

describe("unsafe data", () => {
  it("skips ids that are not plain file names and foreign video hosts", () => {
    const bad = (basename: string, link?: string): AtAnime => ({
      ...anime,
      animethemes: [
        {
          type: "OP",
          sequence: 1,
          slug: "OP1",
          song: { title: "x" },
          animethemeentries: [
            { version: 1, nsfw: false, videos: [{ basename, link, resolution: 720, nc: false }] },
          ],
        },
      ],
    });
    expect(toRawThemes(bad("../../etc.webm"))).toEqual([]);
    expect(toRawThemes(bad("A-OP1.webm", "https://evil.example/A-OP1.webm"))).toEqual([]);
  });
});

describe("alternatesFor", () => {
  it("lists other files of the theme, version 1 first, best resolution first, max 3", () => {
    const v = (basename: string, resolution: number) => ({ basename, resolution, nc: false });
    const out = alternatesFor(
      [
        { version: 2, nsfw: false, videos: [v("A-OP1v2.webm", 1080)] },
        {
          version: 1,
          nsfw: false,
          videos: [v("A-OP1.webm", 720), v("A-OP1-NCBD1080.webm", 1080), v("A-OP1-BD1080.webm", 1080)],
        },
        { version: 3, nsfw: true, videos: [v("A-OP1v3.webm", 1080)] },
      ],
      "https://v.animethemes.moe/A-OP1.webm",
    );
    expect(out).toEqual([
      "https://v.animethemes.moe/A-OP1-NCBD1080.webm",
      "https://v.animethemes.moe/A-OP1-BD1080.webm",
      "https://v.animethemes.moe/A-OP1v2.webm",
    ]);
  });
});

describe("stableId with special characters", () => {
  it("writes & as And so the id stays a safe file name", () => {
    expect(stableId({ basename: "JojoNoKimyouNaBoukenS7Stage2&3-OP1.webm" })).toBe(
      "JojoNoKimyouNaBoukenS7Stage2And3-OP1",
    );
  });
});

describe("openings marked nsfw", () => {
  const v = (basename: string) => ({ basename, resolution: 1080, nc: false, tags: "" });

  it("keeps an opening that only has an nsfw version", () => {
    const entry = { version: 1, nsfw: true, videos: [v("KillLaKill-OP1.webm")] };
    expect(pickVideo([entry])?.video.basename).toBe("KillLaKill-OP1.webm");
    const url = "https://v.animethemes.moe/KillLaKill-OP1.webm";
    const bd = { ...v("KillLaKill-OP1-BD1080.webm"), tags: "BD1080" };
    expect(alternatesFor([{ ...entry, videos: [...entry.videos, bd] }], url)).toEqual([
      "https://v.animethemes.moe/KillLaKill-OP1-BD1080.webm",
    ]);
  });

  it("prefers a safe version, even a later one, and never falls back from it to an nsfw file", () => {
    const entries = [
      { version: 1, nsfw: true, videos: [v("A-OP1.webm")] },
      { version: 2, nsfw: false, videos: [v("A-OP1v2.webm")] },
    ];
    expect(pickVideo(entries)?.video.basename).toBe("A-OP1v2.webm");
    expect(alternatesFor(entries, "https://v.animethemes.moe/A-OP1v2.webm")).toEqual([]);
  });
});

describe("openingAnimeIds", () => {
  it("gives the AniList ids of the openings only, once each, in order", () => {
    const entry = (type: string, id: number | null) => ({
      animetheme: { type, anime: { resources: { nodes: [{ site: "ANILIST", externalId: id }] } } },
    });
    expect(
      openingAnimeIds([entry("OP", 5), entry("ED", 6), entry("OP", 7), entry("OP", 5), entry("OP", null)]),
    ).toEqual([5, 7]);
  });
});

describe("uniqueThemes", () => {
  it("ties an opening shared by several anime to the original one (Guren no Yumiya: season 1, not the OVA)", () => {
    const [t] = toRawThemes(anime);
    const of = (anilistId: number) => ({
      ...(t as NonNullable<typeof t>),
      id: "ShingekiNoKyojin-OP1",
      anilistId,
    });
    expect(uniqueThemes([of(16498), of(18397)]).map((x) => x.anilistId)).toEqual([16498]);
    expect(uniqueThemes([of(18397), of(16498)]).map((x) => x.anilistId)).toEqual([16498]);
  });
});
