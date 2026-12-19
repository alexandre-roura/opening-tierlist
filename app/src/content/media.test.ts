import { describe, expect, it } from "vitest";
import { CRITERIA, type Media, POPUP_MEDIA, youtubeEmbedUrl } from "./media";

const all: Media[] = [
  POPUP_MEDIA.never,
  POPUP_MEDIA.already,
  ...CRITERIA.flatMap((c) => (c.media ? [c.media] : [])),
];

describe("media", () => {
  it("five criteria in order", () => {
    expect(CRITERIA.map((c) => c.title)).toEqual([
      "La musicalité",
      "Les émotions",
      "Le trigger, l'intro",
      "Le visuel",
      "La cohérence avec son anime",
    ]);
    expect(CRITERIA.map((c) => c.n)).toEqual([1, 2, 3, 4, 5]);
    expect(CRITERIA.map((c) => c.short)).toEqual([
      "Musicalité",
      "Émotions",
      "Trigger",
      "Visuel",
      "Cohérence",
    ]);
  });

  it("kinds: youtube, image, none, video, none; popup media are images", () => {
    expect(CRITERIA.map((c) => c.media?.kind ?? null)).toEqual(["youtube", "image", null, "video", null]);
    expect(all.filter((m) => m.kind === "image")).toHaveLength(3);
  });

  it("every url is https and remote", () => {
    for (const m of all) {
      const url = m.kind === "youtube" ? youtubeEmbedUrl(m) : m.src;
      expect(url.startsWith("https://")).toBe(true);
      expect(url).not.toContain("#");
    }
  });

  it("exact sources and loops", () => {
    expect(POPUP_MEDIA.never).toMatchObject({
      src: "https://media.tenor.com/dGx7QjIRZ7wAAAAd/me-and-bro-celebrating.gif",
    });
    expect(POPUP_MEDIA.already).toMatchObject({
      src: "https://media.tenor.com/RjDeK3TpvXIAAAAd/squid-game-i%27ve-played-these-games-before.gif",
    });
    expect(CRITERIA[0]?.media).toMatchObject({ kind: "youtube", videoId: "XM6aRpeXh-M", start: 20, end: 50 });
    expect(CRITERIA[1]?.media).toMatchObject({
      src: "https://media.tenor.com/cdkTE6EwKFAAAAAd/zidane-c%27est-les-%C3%A9motions.gif",
    });
    expect(CRITERIA[3]?.media).toMatchObject({
      kind: "video",
      src: "https://v.animethemes.moe/KusuriyaNoHitorigoto-OP1-NCBD1080.webm",
      start: 58,
      end: 72.5,
    });
  });

  it("youtubeEmbedUrl: nocookie host, muted, 20 to 50, JS API, no playlist loop", () => {
    expect(youtubeEmbedUrl({ videoId: "XM6aRpeXh-M", start: 20, end: 50 })).toBe(
      "https://www.youtube-nocookie.com/embed/XM6aRpeXh-M?autoplay=1&mute=1&controls=0&start=20&end=50&playsinline=1&rel=0&enablejsapi=1",
    );
  });
});
