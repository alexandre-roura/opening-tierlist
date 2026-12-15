import { describe, expect, it } from "vitest";
import { pickFullSong, scoreHit } from "./full-song.ts";

const hit = (id: string, title: string, channel: string, duration: number, views = 1) => ({
  id,
  title,
  channel,
  duration,
  views,
});

describe("pickFullSong", () => {
  it("prefers the artist's Topic track, never the TV size, a cover or a live", () => {
    const hits = [
      hit("tv", "【推しの子】OP「アイドル」 YOASOBI ノンクレジット Idol", "Oshi no Ko", 90, 1e8),
      hit("cover", "Idol - YOASOBI (cover)", "Someone", 213, 1e7),
      hit("live", "YOASOBI - Idol (Live)", "YOASOBI", 230, 1e7),
      hit("mv", "YOASOBI「アイドル」 Official Music Video Idol", "Ayase / YOASOBI", 213, 5e8),
      hit("topic", "Idol", "YOASOBI - Topic", 213, 1e6),
    ];
    expect(pickFullSong(hits, "Idol", ["YOASOBI"])).toBe("topic");
    expect(pickFullSong(hits.slice(0, 4), "Idol", ["YOASOBI"])).toBe("mv");
  });

  it("nothing from another artist, nothing too short or too long", () => {
    expect(pickFullSong([hit("x", "Idol", "Random", 200)], "Idol", ["YOASOBI"])).toBeNull();
    expect(scoreHit(hit("x", "Idol", "YOASOBI", 60), "Idol", ["YOASOBI"])).toBeNull();
    expect(scoreHit(hit("x", "Idol", "YOASOBI", 900), "Idol", ["YOASOBI"])).toBeNull();
  });

  it("without a known artist, the anime must be named: never a namesake", () => {
    const namesake = hit("x", "*NSYNC - Bye Bye Bye (Official Video)", "*NSYNC", 239, 1e9);
    expect(pickFullSong([namesake], "sync", [], "Sousei no Onmyouji")).toBeNull();
    expect(pickFullSong([hit("x", "NF - HOPE", "NFrealmusic", 304)], "Hope", [], "One Piece")).toBeNull();
    const ok = hit("ok", "One Piece OP 20 - Hope FULL", "Fan", 240);
    expect(pickFullSong([namesake, ok], "Hope", [], "One Piece")).toBe("ok");
    expect(
      pickFullSong(
        [hit("n", "Naruto Shippuden Closer full", "Fan", 240)],
        "CLOSER",
        [],
        "Naruto: Shippuuden",
      ),
    ).toBe("n");
  });

  it("the song title is whole words, the artist in any order or spelling", () => {
    expect(scoreHit(hit("x", "LomuStories", "Lomu", 200), "Stories", ["Lomu"])).toBeNull();
    expect(scoreHit(hit("x", "Talk - ABC", "Someone", 200), "Talk", ["Taiiku Okazaki"])).toBeNull();
    expect(
      scoreHit(hit("x", "Knock Out MV", "okazakitaiiku", 200), "Knock Out", ["Taiiku Okazaki"]),
    ).not.toBeNull();
    expect(
      scoreHit(hit("x", "Sorairo Days", "Shoko Nakagawa", 200), "Sorairo Days", ["Shouko Nakagawa"]),
    ).not.toBeNull();
  });

  it("no short version, dance, concert or rearrangement, unless the song's own title says so", () => {
    for (const t of [
      "Song (short ver.）",
      "Song Dance Practice",
      "Song / THE FIRST TAKE",
      "Song ダンスVer",
      "Song カバー",
      "Song (English Version)",
      "Song -New Mix-",
      "Song acoustic",
      "Song MUSIC FES 2022",
    ])
      expect(scoreHit(hit("x", t, "Band", 240), "Song", ["Band"]), t).toBeNull();
    expect(scoreHit(hit("x", "Dance In The Game", "ZAQ", 211), "Dance In The Game", ["ZAQ"])).not.toBeNull();
  });
});
