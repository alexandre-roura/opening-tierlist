import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Theme } from "../catalog/types";
import { db } from "../db/db";
import { type YouTubeClient, YouTubeError } from "./api";
import { PLAYLIST_KEY, storedPlaylist, syncPlaylist } from "./sync";

const theme = (id: string, youtube?: string) => ({ id, video: { url: "u", youtube } }) as Theme;
const themes = [theme("a", "va"), theme("b", "vb"), theme("c", "vc"), theme("d")];

function fakeClient(items: { itemId: string; videoId: string }[] = [], exists = true) {
  return {
    playlistExists: vi.fn(async () => exists),
    createPlaylist: vi.fn(async () => "PLnew"),
    listItems: vi.fn(async () => items),
    addItem: vi.fn(async () => ({})),
    removeItem: vi.fn(async () => null),
  } satisfies YouTubeClient;
}

async function rank(themeId: string, tier: string) {
  await db.placements.put({ themeId, tier, order: "a0", snapshot: { song: "s", anime: "a", thumb: "t" } });
}

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe("syncPlaylist", () => {
  it("creates the playlist the first time and adds S and A", async () => {
    await rank("a", "S");
    await rank("b", "A");
    await rank("c", "B");
    await rank("d", "S");
    const yt = fakeClient();
    const r = await syncPlaylist(yt, themes);
    expect(r).toEqual({ playlistId: "PLnew", added: 2, removed: 0, missing: 1 });
    expect(yt.addItem.mock.calls).toEqual([
      ["PLnew", "va"],
      ["PLnew", "vb"],
    ]);
    expect(await storedPlaylist()).toBe("PLnew");
  });

  it("reuses the stored playlist and removes what left the top tiers", async () => {
    await db.settings.put({ key: PLAYLIST_KEY, value: "PLold" });
    await rank("a", "S");
    const yt = fakeClient([
      { itemId: "1", videoId: "va" },
      { itemId: "2", videoId: "vc" },
    ]);
    const r = await syncPlaylist(yt, themes);
    expect(yt.createPlaylist).not.toHaveBeenCalled();
    expect(yt.removeItem).toHaveBeenCalledWith("2");
    expect(r).toMatchObject({ playlistId: "PLold", added: 0, removed: 1 });
  });

  it("makes a new playlist when the stored one was deleted", async () => {
    await db.settings.put({ key: PLAYLIST_KEY, value: "PLgone" });
    const yt = fakeClient([], false);
    expect((await syncPlaylist(yt, themes)).playlistId).toBe("PLnew");
    expect(await storedPlaylist()).toBe("PLnew");
  });

  it("skips a clip gone from YouTube, stops on the quota", async () => {
    await rank("a", "S");
    await rank("b", "A");
    const yt = fakeClient();
    yt.addItem.mockRejectedValueOnce(new YouTubeError(404, "videoNotFound"));
    expect(await syncPlaylist(yt, themes)).toMatchObject({ added: 1 });

    yt.addItem.mockRejectedValue(new YouTubeError(403, "quotaExceeded"));
    await expect(syncPlaylist(yt, themes)).rejects.toThrow("quotaExceeded");
  });
});
