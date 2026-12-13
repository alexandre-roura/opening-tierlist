import { bestViews, searchQuery } from "./youtube.ts";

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
