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

  it("kinds: image, image, image, video, image; popup media are images", () => {
    expect(CRITERIA.map((c) => c.media?.kind ?? null)).toEqual(["image", "image", "image", "video", "image"]);
    expect(all.filter((m) => m.kind === "image")).toHaveLength(6);
    expect(CRITERIA.map((c) => c.clip?.src ?? null)).toEqual([
      null,
      null,
      null,
      null,
      expect.stringMatching(/\.mp4$/),
    ]);
  });

  it("the criteria's media come with the app, the popup's from Tenor", () => {
    for (const m of CRITERIA.flatMap((c) => (c.media ? [c.media] : []))) {
      expect("src" in m && m.src).toMatch(/^\/.*\.(webp|webm)$/);
    }
    for (const m of [POPUP_MEDIA.never, POPUP_MEDIA.already]) {
      expect("src" in m && m.src).toMatch(/^https:\/\/media\.tenor\.com\//);
    }
  });

  it("exact sources and loops", () => {
    expect(POPUP_MEDIA.never).toMatchObject({
      src: "https://media.tenor.com/dGx7QjIRZ7wAAAAd/me-and-bro-celebrating.gif",
    });
    expect(POPUP_MEDIA.already).toMatchObject({
      src: "https://media.tenor.com/RjDeK3TpvXIAAAAd/squid-game-i%27ve-played-these-games-before.gif",
    });
    expect(CRITERIA[3]?.media).toMatchObject({ kind: "video", start: 0, end: 14.5 });
  });

  it("youtubeEmbedUrl: nocookie host, muted, 20 to 50, JS API, no playlist loop", () => {
    expect(youtubeEmbedUrl({ videoId: "XM6aRpeXh-M", start: 20, end: 50 })).toBe(
      "https://www.youtube-nocookie.com/embed/XM6aRpeXh-M?autoplay=1&mute=1&controls=0&start=20&end=50&playsinline=1&rel=0&enablejsapi=1",
    );
  });
});
