import { bestViews, matchingHits, mergeHits, pickEmbeddable, searchQueries, searchQuery } from "./youtube.ts";

describe("bestViews", () => {
  it("keeps results whose title contains the song, ignores compilations", () => {
    const hits = [
      { title: "Top 100 Anime Openings of All Time (unravel inside)", views: 9e8 },
      { title: "Tokyo Ghoul - Opening | Unravel", views: 2e8 },
      { title: "TK from 凛として時雨 『unravel』 MV", views: 1e8 },
      { title: "Tokyo Ghoul ending", views: 5e8 },
    ];
    expect(bestViews(hits, "unravel")).toBe(2e8);
  });

  it("undefined when nothing matches", () => {
    expect(bestViews([{ title: "something", views: 1 }], "Gurenge")).toBeUndefined();
    expect(bestViews([], "")).toBeUndefined();
  });

  it("falls back to anime title + opening when the song title differs", () => {
    const hits = [{ title: "Neon Genesis Evangelion - Opening (A Cruel Angel's Thesis)", views: 9 }];
    expect(bestViews(hits, "Zankoku na Tenshi no Thesis", "Neon Genesis Evangelion")).toBe(9);
    expect(bestViews(hits, "Zankoku na Tenshi no Thesis")).toBeUndefined();
    const naruto = [{ title: "Naruto Opening 5 | Seishun Kyosokyoku", views: 5 }];
    expect(bestViews(naruto, "R★O★C★K★S", "Naruto", 1)).toBeUndefined();
    expect(bestViews(naruto, "x", "Naruto", 5)).toBe(5);
  });

  it("counts the numbered opening of the anime even when another hit names the song", () => {
    const hits = [
      { title: "Guren no Yumiya (piano)", views: 1e5 },
      { title: "Attack on Titan - Opening 1 | 紅蓮の弓矢", views: 9e7 },
      { title: "Attack on Titan Opening 2", views: 8e8 },
      { title: "Attack on Titan Opening 1-7", views: 7e8 },
      { title: "Attack on Titan Season 2 Opening 1", views: 6e8 },
      { title: "Attack on Titan all openings (1 - 9) opening 1", views: 5e8 },
    ];
    expect(bestViews(hits, "Guren no Yumiya", "Attack on Titan", 1)).toBe(9e7);
  });

  it("a short song title needs whole words and the anime or the artist next to it", () => {
    const hits = [
      { title: "aLIEz", views: 2e7 },
      { title: "Some Star - RED (Official Video)", views: 3e8 },
      { title: "BAND-MAID / RED (Kengan Ashura)", views: 5e6 },
    ];
    expect(bestViews(hits, "&Z", "Aldnoah.Zero Season 2")).toBeUndefined();
    expect(bestViews(hits, "RED", "Kengan Ashura", 2)).toBe(5e6);
    expect(matchingHits(hits, "RED", "Other", 2, ["BAND-MAID"]).map((h) => h.views)).toEqual([5e6]);
    expect(bestViews([{ title: "Lovers", views: 9 }], "Lovers", "Naruto")).toBe(9);
  });

  it("matches across accents and punctuation", () => {
    expect(bestViews([{ title: "KICK BACK — Kenshi Yonezu", views: 3 }], "KICK BACK")).toBe(3);
  });
});

describe("searchQuery", () => {
  it("joins anime, opening number, song and artist", () => {
    expect(searchQuery("Chainsaw Man", 1, "KICK BACK", "Kenshi Yonezu")).toBe(
      "Chainsaw Man opening 1 KICK BACK Kenshi Yonezu",
    );
  });
});

describe("matchingHits / pickEmbeddable", () => {
  const hits = [
    { id: "aaaaaaaaaaa", title: "unravel MV", views: 1 },
    { id: "bbbbbbbbbbb", title: "Tokyo Ghoul OP unravel", views: 9 },
    { id: "ccccccccccc", title: "unravel cover", views: 5 },
  ];

  it("sorts matching hits by views", () => {
    expect(matchingHits(hits, "unravel").map((h) => h.id)).toEqual([
      "bbbbbbbbbbb",
      "ccccccccccc",
      "aaaaaaaaaaa",
    ]);
  });

  it("takes the most viewed embeddable video, skips bad ids", async () => {
    const ok = new Set(["ccccccccccc", "aaaaaaaaaaa"]);
    const sorted = [{ id: "../x", title: "", views: 99 }, ...matchingHits(hits, "unravel")];
    expect(await pickEmbeddable(sorted, async (id) => ok.has(id))).toBe("ccccccccccc");
    expect(await pickEmbeddable(sorted, async () => false)).toBeUndefined();
  });
});

describe("searchQueries", () => {
  it("asks for the anime version and for the artist's own clip", () => {
    expect(searchQueries("Gintama", 13, "Sakura Mitsutsuki", "SPYAIR")).toEqual([
      "Gintama opening 13 Sakura Mitsutsuki SPYAIR",
      "SPYAIR Sakura Mitsutsuki",
    ]);
    expect(searchQueries("Gintama", 1, "Pray")).toEqual(["Gintama opening 1 Pray"]);
  });
});

describe("mergeHits", () => {
  it("keeps one entry per video id", () => {
    const out = mergeHits([
      [{ id: "a", title: "x", views: 1 }],
      [
        { id: "a", title: "x", views: 1 },
        { id: "b", title: "y", views: 2 },
      ],
    ]);
    expect(out.map((h) => h.id)).toEqual(["a", "b"]);
  });
});
