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
});
