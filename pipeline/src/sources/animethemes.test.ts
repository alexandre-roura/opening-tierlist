import { type AtAnime, pickVideo, toRawThemes } from "./animethemes.ts";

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
        { version: 1, nsfw: true, videos: [{ basename: "X-OP2.webm", resolution: 720, nc: false }] },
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
