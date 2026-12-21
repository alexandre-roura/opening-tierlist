import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import { db } from "../db/db";
import { type PlaylistItem, type YouTubeClient, YouTubeError } from "./api";
import { getPlaylists, KEYS, setOptions } from "./store";
import { addToPlaylists, applyPlan, buildPlan, playlistsWith } from "./sync";

const theme = (id: string, youtube?: string, youtubeFull?: string) =>
  ({ id, video: { url: "u", youtube, youtubeFull } }) as Theme;
const themes = [theme("a", "va", "fa"), theme("b", "vb"), theme("c", "vc"), theme("d")];

function fakeClient(lists: Record<string, PlaylistItem[]> = {}) {
  let n = 0;
  return {
    myChannel: vi.fn(async () => ({ id: "UC1", title: "Alex" })),
    myPlaylists: vi.fn(async () => []),
    playlistExists: vi.fn(async (id: string) => id in lists),
    createPlaylist: vi.fn(async (title?: string) => `PL-${title}`),
    listItems: vi.fn(async (id: string) => lists[id] ?? []),
    itemsOf: vi.fn(async (id: string, videos: readonly string[]) =>
      (lists[id] ?? []).filter((i) => videos.includes(i.videoId)),
    ),
    addItem: vi.fn(async () => `item${++n}`),
    moveItem: vi.fn(async () => null),
    titles: vi.fn(async () => ({ titles: [], next: null })),
    removeItem: vi.fn(async () => null),
  } satisfies YouTubeClient;
}

async function rank(themeId: string, tier: string, order = "a0") {
  await db.placements.put({ themeId, tier, order, snapshot: { song: "s", anime: "a", thumb: "t" } });
}
const all = () => true;

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe("buildPlan + applyPlan", () => {
  it("creates « Openings S/A » the first time, adds S then A, lists what has no video", async () => {
    await rank("a", "S");
    await rank("b", "A");
    await rank("c", "B");
    await rank("d", "S", "a1");
    const yt = fakeClient();
    const plans = await buildPlan(yt, themes);
    expect(plans[0]).toMatchObject({ slot: "all", title: "Openings S/A", playlistId: null, missing: ["d"] });
    const r = await applyPlan(yt, plans, all);
    expect(r).toMatchObject({ added: 2, created: 1 });
    expect(yt.addItem.mock.calls).toEqual([
      ["PL-Openings S/A", "va", 0],
      ["PL-Openings S/A", "vb", 1],
    ]);
    expect(await getPlaylists()).toEqual({ all: "PL-Openings S/A" });
    expect((await db.settings.get(KEYS.history))?.value).toMatchObject([{ added: 2, created: true }]);
    expect((await db.settings.get(KEYS.synced))?.value).toEqual(["a", "b"]);
  });

  it("reads the v1 playlist, keeps it, skips unchecked operations", async () => {
    await db.settings.put({ key: KEYS.legacyPlaylist, value: "PLold" });
    await rank("a", "S");
    await rank("b", "S", "a1");
    const yt = fakeClient({ PLold: [{ itemId: "1", videoId: "vc", position: 0 }] });
    const plans = await buildPlan(yt, themes);
    expect(plans[0]?.ops.map((o) => o.kind)).toEqual(["remove", "add", "add"]);
    const r = await applyPlan(yt, plans, (_, op) => op.kind !== "remove");
    expect(r).toMatchObject({ added: 2, removed: 0, created: 0 });
    expect(yt.removeItem).not.toHaveBeenCalled();
  });

  it("one playlist per tier", async () => {
    await setOptions({ perTier: true });
    await rank("a", "S");
    await rank("b", "A");
    const yt = fakeClient();
    await applyPlan(yt, await buildPlan(yt, themes), all);
    expect(await getPlaylists()).toEqual({ S: "PL-Openings S", A: "PL-Openings A" });
  });

  it("skips a video gone from YouTube, stops on the quota, stops when asked", async () => {
    await rank("a", "S");
    await rank("b", "S", "a1");
    const yt = fakeClient();
    yt.addItem.mockRejectedValueOnce(new YouTubeError(404, "videoNotFound"));
    expect(await applyPlan(yt, await buildPlan(yt, themes), all)).toMatchObject({ added: 1, skipped: ["a"] });

    const yt2 = fakeClient();
    yt2.addItem.mockRejectedValue(new YouTubeError(403, "quotaExceeded"));
    await expect(applyPlan(yt2, await buildPlan(yt2, themes), all)).rejects.toThrow("quotaExceeded");

    const yt3 = fakeClient();
    const stop = new AbortController();
    stop.abort();
    expect(await applyPlan(yt3, await buildPlan(yt3, themes), all, undefined, stop.signal)).toMatchObject({
      added: 0,
    });
  });
});

describe("popup", () => {
  it("finds the playlists holding either version, never adds a duplicate", async () => {
    const yt = fakeClient({ P1: [{ itemId: "x", videoId: "fa", position: 0 }], P2: [] });
    const a = themes[0] as Theme;
    expect(await playlistsWith(yt, ["P1", "P2"], a)).toEqual(new Set(["P1"]));
    expect(await addToPlaylists(yt, a, "tv", ["P1", "P2"])).toEqual([{ playlistId: "P2", itemId: "item1" }]);
    expect(yt.addItem).toHaveBeenCalledWith("P2", "va");
    // Asked for: a second time in the one that has it.
    expect(await addToPlaylists(yt, a, "tv", ["P1"], ["P1"])).toMatchObject([{ playlistId: "P1" }]);
  });
});
