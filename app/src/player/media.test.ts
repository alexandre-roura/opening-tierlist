import { describe, expect, it } from "vitest";
import { largeCover, volumeAdjustable } from "./media";

describe("largeCover", () => {
  it("asks AniList for the large cover instead of the medium one", () => {
    expect(largeCover("https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx21711-EQN.png")).toBe(
      "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21711-EQN.png",
    );
  });
  it("leaves any other URL alone", () => {
    expect(largeCover("/c.jpg")).toBe("/c.jpg");
  });
});

describe("volumeAdjustable", () => {
  it("is true where a media element takes a volume", () => {
    expect(volumeAdjustable()).toBe(true);
  });
  it("is false where the volume is read-only (iOS)", () => {
    const fixed = () => {
      const a = document.createElement("audio");
      Object.defineProperty(a, "volume", { get: () => 1, set: () => {} });
      return a;
    };
    expect(volumeAdjustable(fixed)).toBe(false);
  });
});
