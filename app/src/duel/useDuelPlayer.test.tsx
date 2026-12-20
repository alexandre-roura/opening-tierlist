import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import type { Mode } from "../player/clip";
import { useDuelPlayer } from "./useDuelPlayer";

const theme = {
  id: "a",
  thumb: "a.webp",
  anime: { cover: "c" },
  video: { url: "https://v.animethemes.moe/a.webm" },
  highlight: { start: 30, source: "default" },
} as unknown as Theme;

afterEach(() => vi.restoreAllMocks());

/** A side of the duel, its 90 s video just loaded. */
function side(startMode: Mode) {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  const video = document.createElement("video");
  Object.defineProperty(video, "duration", { value: 90 });
  let at = 0;
  Object.defineProperty(video, "currentTime", {
    get: () => at,
    set: (t: number) => {
      at = t;
    },
  });
  renderHook(() =>
    useDuelPlayer({ current: video }, { current: null }, theme, {
      active: true,
      clipLen: 25,
      startMode,
      volume: 1,
    }),
  );
  video.dispatchEvent(new Event("loadedmetadata"));
  return video;
}

describe("useDuelPlayer", () => {
  it.each([
    ["intro", 0],
    ["clip", 30],
    ["full", 0],
  ] as const)("starts in the version of the settings: %s", (mode, at) => {
    expect(side(mode).currentTime).toBe(at);
  });

  it.each([
    ["clip", 30],
    ["full", 55.1],
  ] as const)("past the extract's end, in %s", (mode, after) => {
    const video = side(mode);
    for (const t of [54.9, 55.1]) {
      video.currentTime = t;
      video.dispatchEvent(new Event("timeupdate"));
    }
    expect(video.currentTime).toBe(after);
  });
});
