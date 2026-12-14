import { beforeEach, describe, expect, it } from "vitest";
import type { Theme } from "../catalog/types";
import { db } from "../db/db";
import {
  DEFAULT_OPTIONS,
  getBookmarks,
  quotaDay,
  readOptions,
  readQuota,
  sentTiers,
  spendQuota,
  toggleBookmark,
  videoFor,
  videosOf,
} from "./store";
import { parseVideoId } from "./useYtData";

const theme = { id: "a", video: { url: "u", youtube: "tv", youtubeFull: "full" } } as Theme;

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe("store", () => {
  it("options: defaults, bad values ignored", () => {
    expect(readOptions(undefined)).toEqual(DEFAULT_OPTIONS);
    expect(readOptions({ version: "x", perTier: 1, tiers: ["S", 3] })).toMatchObject({
      version: "tv",
      perTier: false,
      tiers: ["S"],
    });
  });

  it("sent tiers: the chosen ones in board order, else the top two", () => {
    expect(sentTiers(DEFAULT_OPTIONS, ["S", "A", "B"])).toEqual(["S", "A"]);
    expect(sentTiers({ ...DEFAULT_OPTIONS, tiers: ["B", "S", "gone"] }, ["S", "A", "B"])).toEqual(["S", "B"]);
    expect(sentTiers({ ...DEFAULT_OPTIONS, tiers: ["gone"] }, ["S", "A", "B"])).toEqual(["S", "A"]);
  });

  it("the video of a version, a pasted one first; both versions count as the same opening", () => {
    expect(videoFor(theme, undefined, "tv")).toBe("tv");
    expect(videoFor(theme, { version: "full" }, "tv")).toBe("full");
    expect(videoFor(theme, { custom: "mine" }, "tv")).toBe("mine");
    expect(videoFor({ ...theme, video: { url: "u", youtube: "tv" } }, undefined, "full")).toBe("tv");
    expect(videosOf(theme, { custom: "mine" })).toEqual(["tv", "full", "mine"]);
  });

  it("bookmarks toggle", async () => {
    expect(await toggleBookmark("a", 5)).toBe(true);
    expect(await getBookmarks()).toEqual({ a: 5 });
    expect(await toggleBookmark("a")).toBe(false);
    expect(await getBookmarks()).toEqual({});
  });

  it("quota counted per Pacific day", async () => {
    const day1 = new Date("2026-12-14T07:00:00Z");
    expect(quotaDay(day1)).toBe("2026-12-13");
    await spendQuota(50, day1);
    await spendQuota(1, day1);
    const row = (await db.settings.get("ytQuota"))?.value;
    expect(readQuota(row, day1)).toBe(51);
    expect(readQuota(row, new Date("2026-12-14T09:00:00Z"))).toBe(0);
  });

  it("parses YouTube links", () => {
    expect(parseVideoId("https://youtu.be/dQw4w9WgXcQ?t=3")).toBe("dQw4w9WgXcQ");
    expect(parseVideoId("https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=x")).toBe("dQw4w9WgXcQ");
    expect(parseVideoId("dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseVideoId("pas un lien")).toBeNull();
  });
});
